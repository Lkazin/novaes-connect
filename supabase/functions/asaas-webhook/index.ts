// Edge Function segura: asaas-webhook
// Recebe notificações oficiais do Asaas e ativa/bloqueia assinaturas automaticamente.
// Protegida por token secreto ASAAS_WEBHOOK_TOKEN no cabeçalho `asaas-access-token`.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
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

    // Encontra o registro interno de pagamento/assinatura
    let payRow: any = null
    if (asaasPayId) {
      const { data } = await sb.from('payments').select('*').eq('asaas_payment_id', asaasPayId).maybeSingle()
      payRow = data
    }
    let subRow: any = null
    if (asaasSubId) {
      const { data } = await sb.from('subscriptions').select('*').eq('asaas_subscription_id', asaasSubId).maybeSingle()
      subRow = data
    }

    const userId = payRow?.user_id || subRow?.user_id || pay?.externalReference || sub?.externalReference || null
    const planCode = payRow?.plan_code || subRow?.plan_code || 'individual_monthly'
    const isAnnual = planCode === 'individual_annual'
    const { data: planRow } = await sb.from('plans').select('id, is_corporate, max_seats').eq('code', planCode).maybeSingle()
    const planId = planRow?.id || subRow?.plan_id || null

    if (event === 'PAYMENT_RECEIVED' || event === 'PAYMENT_CONFIRMED') {
      const paidAt = new Date().toISOString()
      const periodEnd = new Date(Date.now() + (isAnnual ? 365 : 31) * 86400000).toISOString()

      if (payRow) {
        const { error: pErr } = await sb.from('payments').update({ status: 'confirmed', paid_at: paidAt, updated_at: paidAt }).eq('id', payRow.id)
        if (pErr) console.error('payments update error:', pErr)
      } else if (userId && asaasPayId) {
        const { error: pErr } = await sb.from('payments').upsert({
          user_id: userId,
          plan_code: planCode,
          asaas_subscription_id: asaasSubId || null,
          asaas_payment_id: asaasPayId,
          billing_type: ['PIX', 'CREDIT_CARD', 'BOLETO'].includes(pay.billingType) ? pay.billingType : 'UNDEFINED',
          amount_cents: Math.round((Number(pay.value) || 12) * 100),
          status: 'confirmed',
          paid_at: paidAt,
          due_date: pay.dueDate || paidAt.slice(0, 10)
        }, { onConflict: 'asaas_payment_id' })
        if (pErr) console.error('payments upsert error:', pErr)
      }

      if (userId) {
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
      }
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
