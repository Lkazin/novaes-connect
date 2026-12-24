// Edge Function segura: asaas-webhook
// Recebe notificações oficiais do Asaas e ativa/bloqueia assinaturas automaticamente.
// Protegida por token secreto ASAAS_WEBHOOK_TOKEN no cabeçalho `asaas-access-token`.
// A ativação só ocorre se já existir cobrança/assinatura local criada no checkout.
// O campo externalReference do payload NÃO é usado para identificar o usuário.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function fetchAsaasPayment(paymentId: string) {
  const asaasKey = Deno.env.get('ASAAS_API_KEY') || ''
  if (!asaasKey || !paymentId) return null
  const isSandbox = (Deno.env.get('ASAAS_ENV') || '').toLowerCase() === 'sandbox' || asaasKey.includes('_hmlg_')
  const baseUrl = isSandbox ? 'https://sandbox.asaas.com/api/v3' : 'https://api.asaas.com/v3'
  const res = await fetch(`${baseUrl}/payments/${encodeURIComponent(paymentId)}`, {
    headers: { access_token: asaasKey }
  })
  if (!res.ok) return null
  return await res.json().catch(() => null)
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 })

  const expectedToken = (Deno.env.get('ASAAS_WEBHOOK_TOKEN') || '').trim()
  const receivedToken = (req.headers.get('asaas-access-token') || '').trim()
  if (!expectedToken || !safeEqual(receivedToken, expectedToken)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' }
    })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const sb = createClient(supabaseUrl, serviceRoleKey)

    const payload = await req.json()
    const event = String(payload?.event || '')
    const pay = payload?.payment || {}
    const sub = payload?.subscription || {}
    const asaasPayId = pay?.id || ''
    const asaasSubId = pay?.subscription || sub?.id || ''

    let payRow: any = null
    if (asaasPayId) {
      const { data } = await sb.from('payments').select('*').eq('asaas_payment_id', asaasPayId).maybeSingle()
      payRow = data
    }
    // v96: Hook aditivo para faturas mensais de Empresas (RH) e Lojistas (Meus Clientes VIP)
    if (asaasPayId && !payRow) {
      const { data: partnerInv } = await sb.from('partner_monthly_invoices').select('*').eq('asaas_payment_id', asaasPayId).maybeSingle()
      if (partnerInv) {
        if (event === 'PAYMENT_RECEIVED' || event === 'PAYMENT_CONFIRMED') {
          const remote = await fetchAsaasPayment(asaasPayId)
          const rStatus = String(remote?.status || '')
          if (remote && !['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(rStatus)) {
            return new Response(JSON.stringify({ received: true, event, ignored: 'asaas_status_' + rStatus }), {
              status: 200, headers: { 'Content-Type': 'application/json' }
            })
          }
          const paidAt = new Date().toISOString()
          const nextEnd = new Date(Date.now() + 31 * 86400000).toISOString()
          await sb.from('partner_monthly_invoices').update({ status: 'paid', paid_at: paidAt, updated_at: paidAt }).eq('id', partnerInv.id)
          if (partnerInv.invoice_type === 'store_vip' && partnerInv.store_name) {
            await sb.from('store_approval_settings').update({ vip_paid_until: nextEnd, vip_billing_status: 'paid', updated_at: paidAt }).ilike('business_name', partnerInv.store_name)
          } else if (partnerInv.invoice_type === 'corporate' && partnerInv.company_id) {
            await sb.from('corporate_accounts').update({ current_period_end: nextEnd, billing_status: 'paid', status: 'active', updated_at: paidAt }).eq('id', partnerInv.company_id)
          }
          return new Response(JSON.stringify({ received: true, event, partner_invoice_paid: partnerInv.id }), {
            status: 200, headers: { 'Content-Type': 'application/json' }
          })
        }
        if (event === 'PAYMENT_OVERDUE') {
          await sb.from('partner_monthly_invoices').update({ status: 'overdue', updated_at: new Date().toISOString() }).eq('id', partnerInv.id)
        }
        return new Response(JSON.stringify({ received: true, event, partner_invoice: partnerInv.id }), {
          status: 200, headers: { 'Content-Type': 'application/json' }
        })
      }
    }
    let subRow: any = null
    if (asaasSubId) {
      const { data } = await sb.from('subscriptions').select('*').eq('asaas_subscription_id', asaasSubId).maybeSingle()
      subRow = data
    }

    const userId = payRow?.user_id || subRow?.user_id || null
    const introTrial = payRow?.plan_code === 'trial_15'
    const planCode = introTrial
      ? (subRow?.plan_code && subRow.plan_code !== 'trial_15' ? subRow.plan_code : 'individual_monthly')
      : (payRow?.plan_code || subRow?.plan_code || 'individual_monthly')
    const periodDays = introTrial ? 15 : planCode === 'individual_annual' ? 365 : 31
    const { data: planRow } = await sb.from('plans').select('id, is_corporate, max_seats').eq('code', planCode).maybeSingle()
    const planId = planRow?.id || subRow?.plan_id || null

    if (event === 'PAYMENT_RECEIVED' || event === 'PAYMENT_CONFIRMED') {
      if (!userId || (!payRow && !subRow)) {
        return new Response(JSON.stringify({ received: true, event, ignored: 'missing_local_checkout' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        })
      }

      if (asaasPayId) {
        const remote = await fetchAsaasPayment(asaasPayId)
        const remoteStatus = String(remote?.status || '')
        if (remote && !['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(remoteStatus)) {
          return new Response(JSON.stringify({ received: true, event, ignored: 'asaas_status_' + remoteStatus }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          })
        }
      }

      const paidAt = new Date().toISOString()
      const periodEnd = new Date(Date.now() + periodDays * 86400000).toISOString()

      if (payRow) {
        const { error: pErr } = await sb.from('payments').update({ status: 'confirmed', paid_at: paidAt, updated_at: paidAt }).eq('id', payRow.id)
        if (pErr) console.error('payments update error:', pErr)
      }

      if (!subRow) {
        const { data: existingByUser } = await sb.from('subscriptions').select('id, plan_id').eq('user_id', userId).order('updated_at', { ascending: false }).limit(1).maybeSingle()
        subRow = existingByUser
      }
      const subPayload: Record<string, any> = {
        ...(subRow?.id ? { id: subRow.id } : {}),
        user_id: userId,
        plan_id: planId || subRow?.plan_id,
        plan_code: planCode,
        asaas_subscription_id: asaasSubId || subRow?.asaas_subscription_id || null,
        asaas_customer_id: pay?.customer || subRow?.asaas_customer_id || null,
        status: 'active',
        current_period_end: periodEnd,
        cancel_at_period_end: false,
        updated_at: paidAt
      }
      const { error: sErr } = await sb.from('subscriptions').upsert(subPayload)
      if (sErr) {
        console.error('subscriptions upsert error:', sErr)
        throw new Error('subscriptions upsert failed: ' + sErr.message)
      }

      if (planRow?.is_corporate) {
        await sb.from('corporate_accounts').update({
          status: 'active',
          plan_code: planCode,
          max_seats: planRow.max_seats || 10,
          asaas_customer_id: pay?.customer || null,
          asaas_subscription_id: asaasSubId || null,
          current_period_end: periodEnd,
          updated_at: paidAt
        }).eq('owner_user_id', userId)
      }

      await sb.from('audit_logs').insert({
        actor_id: userId,
        actor_email: 'asaas-webhook',
        actor_role: 'system',
        event: 'payment_confirmed',
        target_type: 'subscription',
        target_id: asaasPayId || asaasSubId,
        metadata: { event, plan_code: planCode, value: pay?.value }
      })
    } else if (event === 'PAYMENT_OVERDUE') {
      if (payRow) {
        await sb.from('payments').update({ status: 'overdue', updated_at: new Date().toISOString() }).eq('id', payRow.id)
      }
      if (subRow) {
        await sb.from('subscriptions').update({ status: 'expired', updated_at: new Date().toISOString() }).eq('id', subRow.id)
      }
    } else if (event === 'PAYMENT_REFUNDED' || event === 'PAYMENT_CHARGEBACK_REQUESTED' || event === 'PAYMENT_DELETED') {
      const nextPayStatus = event === 'PAYMENT_DELETED' ? 'canceled' : 'refunded'
      if (payRow) {
        await sb.from('payments').update({ status: nextPayStatus, updated_at: new Date().toISOString() }).eq('id', payRow.id)
      }
      if (subRow) {
        await sb.from('subscriptions').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', subRow.id)
      }
      if (userId) {
        await sb.from('audit_logs').insert({
          actor_id: userId,
          actor_email: 'asaas-webhook',
          actor_role: 'system',
          event: 'payment_' + nextPayStatus,
          target_type: 'payment',
          target_id: asaasPayId || asaasSubId,
          metadata: { event }
        })
      }
    } else if (event === 'SUBSCRIPTION_DELETED' || event === 'SUBSCRIPTION_INACTIVATED') {
      if (subRow) {
        await sb.from('subscriptions').update({
          cancel_at_period_end: true,
          updated_at: new Date().toISOString()
        }).eq('id', subRow.id)
      }
    }

    return new Response(JSON.stringify({ received: true, event }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    })
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err?.message || 'Webhook error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    })
  }
})
