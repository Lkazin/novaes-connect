// Edge Function segura: create-asaas-checkout
// Cria cliente e assinatura recorrente (Mensal ou Anual) no Asaas.
// NUNCA expõe ASAAS_API_KEY ao navegador e NUNCA confia no preço enviado pelo frontend.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const allowedOrigins = [
  'https://novaes-connect.vercel.app',
  'http://127.0.0.1:4173',
  'http://localhost:4173'
]

let activeCors: Record<string, string> = {
  'Access-Control-Allow-Origin': allowedOrigins[0],
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin'
}

function buildCors(req: Request) {
  const origin = req.headers.get('Origin') || ''
  return {
    'Access-Control-Allow-Origin': allowedOrigins.includes(origin) ? origin : allowedOrigins[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin'
  }
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...activeCors, 'Content-Type': 'application/json' }
  })
}

function isValidCpf(raw: string): boolean {
  const cpf = raw.replace(/\D/g, '')
  if (cpf.length !== 11 || /^(\d)\1+$/.test(cpf)) return false
  let sum = 0
  for (let i = 0; i < 9; i++) sum += Number(cpf[i]) * (10 - i)
  let r = (sum * 10) % 11
  if (r === 10) r = 0
  if (r !== Number(cpf[9])) return false
  sum = 0
  for (let i = 0; i < 10; i++) sum += Number(cpf[i]) * (11 - i)
  r = (sum * 10) % 11
  if (r === 10) r = 0
  return r === Number(cpf[10])
}

Deno.serve(async (req) => {
  activeCors = buildCors(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: activeCors })

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const asaasKey = Deno.env.get('ASAAS_API_KEY') || ''
    const asaasEnv = (Deno.env.get('ASAAS_ENV') || '').toLowerCase()

    if (!asaasKey) {
      return json({
        error: 'Pagamento Asaas ainda não ativado: configure o secret ASAAS_API_KEY nas Edge Functions do Supabase.'
      }, 503)
    }

    const isSandbox = asaasEnv === 'sandbox' || asaasKey.includes('_hmlg_')
    const baseUrl = isSandbox ? 'https://sandbox.asaas.com/api/v3' : 'https://api.asaas.com/v3'

    const authHeader = req.headers.get('Authorization') || ''
    const jwt = authHeader.replace(/^Bearer\s+/i, '')
    const sb = createClient(supabaseUrl, serviceRoleKey)
    const { data: userData, error: userErr } = await sb.auth.getUser(jwt)
    if (userErr || !userData?.user) return json({ error: 'Faça login para assinar.' }, 401)

    const user = userData.user
    const body = await req.json()

    const asaasFetch = async (path: string, init: RequestInit = {}) => {
      const res = await fetch(`${baseUrl}${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          'access_token': asaasKey,
          ...(init.headers || {})
        }
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const msg = data?.errors?.[0]?.description || data?.message || 'Falha ao comunicar com o Asaas.'
        throw new Error(msg)
      }
      return data
    }

    // Ação de verificação direta no Asaas (resolve na hora se o webhook atrasar!)
    if (body.action === 'verify') {
      const { data: pendingPays } = await sb
        .from('payments')
        .select('*')
        .eq('user_id', user.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(5)

      let activated = false
      let lastAsaasStatus = ''
      for (const p of (pendingPays || [])) {
        let payId = p.asaas_payment_id
        if (!payId && p.asaas_subscription_id) {
          try {
            const list = await asaasFetch(`/subscriptions/${p.asaas_subscription_id}/payments`)
            payId = list?.data?.[0]?.id || ''
            if (payId) await sb.from('payments').update({ asaas_payment_id: payId }).eq('id', p.id)
          } catch {}
        }
        if (!payId) continue
        try {
          const ap = await asaasFetch(`/payments/${payId}`)
          lastAsaasStatus = ap?.status || ''
          if (ap?.status === 'RECEIVED' || ap?.status === 'CONFIRMED' || ap?.status === 'RECEIVED_IN_CASH') {
            const paidAt = new Date().toISOString()
            const isAnnual = p.plan_code === 'individual_annual'
            const periodEnd = new Date(Date.now() + (isAnnual ? 365 : 31) * 86400000).toISOString()
            const { data: planRow } = await sb.from('plans').select('id').eq('code', p.plan_code).maybeSingle()
            await sb.from('payments').update({ status: 'confirmed', paid_at: paidAt, updated_at: paidAt }).eq('id', p.id)
            const { data: exSub } = await sb.from('subscriptions').select('id, plan_id').eq('user_id', user.id).order('updated_at', { ascending: false }).limit(1).maybeSingle()
            const { error: subErr } = await sb.from('subscriptions').upsert({
              ...(exSub?.id ? { id: exSub.id } : {}),
              user_id: user.id,
              plan_id: planRow?.id || exSub?.plan_id,
              plan_code: p.plan_code,
              asaas_customer_id: p.asaas_customer_id || ap?.customer || null,
              asaas_subscription_id: p.asaas_subscription_id || ap?.subscription || null,
              status: 'active',
              current_period_end: periodEnd,
              cancel_at_period_end: false,
              updated_at: paidAt
            })
            if (subErr) throw new Error('Falha ao ativar assinatura: ' + subErr.message)
            await sb.from('audit_logs').insert({
              actor_id: user.id,
              actor_email: user.email || '',
              actor_role: 'consumer',
              event: 'payment_confirmed_direct',
              target_type: 'payment',
              target_id: payId,
              metadata: { asaas_status: ap.status, plan_code: p.plan_code }
            })
            activated = true
            break
          }
        } catch (e) {
          console.error('verify payment error:', e)
        }
      }
      return json({ ok: true, activated, asaas_status: lastAsaasStatus })
    }

    const allowedPlans = ['individual_monthly', 'individual_annual', 'test_pix_5']
    const planCode = allowedPlans.includes(body.plan_code) ? body.plan_code : 'individual_monthly'
    const billingType = ['PIX', 'CREDIT_CARD', 'UNDEFINED'].includes(body.billing_type)
      ? body.billing_type
      : 'PIX'
    const cpf = String(body.cpf || '').replace(/\D/g, '')

    if (!isValidCpf(cpf)) {
      return json({ error: 'Informe um CPF válido (exigência do Asaas/Banco Central para emitir a cobrança).' }, 400)
    }

    // Busca preço OFICIAL do banco (nunca confia em valor enviado pelo cliente)
    const { data: plan, error: planErr } = await sb
      .from('plans')
      .select('id, code, name, price_cents, interval, active')
      .eq('code', planCode)
      .eq('active', true)
      .single()

    if (planErr || !plan) return json({ error: 'Plano indisponível no momento.' }, 404)

    const { data: profile } = await sb
      .from('profiles')
      .select('full_name, email, phone')
      .eq('id', user.id)
      .single()

    const { data: existingSub } = await sb
      .from('subscriptions')
      .select('id, asaas_customer_id')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    // 1. Cria ou reutiliza cliente no Asaas (não gravamos o CPF bruto no nosso banco!)
    let customerId = existingSub?.asaas_customer_id || ''
    if (!customerId) {
      const found = await asaasFetch(`/customers?cpfCnpj=${encodeURIComponent(cpf)}`)
      if (Array.isArray(found?.data) && found.data[0]?.id) {
        customerId = found.data[0].id
      } else {
        const created = await asaasFetch('/customers', {
          method: 'POST',
          body: JSON.stringify({
            name: profile?.full_name || user.email?.split('@')[0] || 'Associado Novaes Connect',
            email: profile?.email || user.email,
            cpfCnpj: cpf,
            mobilePhone: (profile?.phone || '').replace(/\D/g, '') || undefined,
            externalReference: user.id,
            notificationDisabled: false
          })
        })
        customerId = created.id
      }
    }

    // 2. Cria assinatura recorrente no Asaas
    const today = new Date().toISOString().slice(0, 10)
    const value = Number((plan.price_cents / 100).toFixed(2))
    const cycle = plan.interval === 'year' ? 'YEARLY' : 'MONTHLY'

    const subscription = await asaasFetch('/subscriptions', {
      method: 'POST',
      body: JSON.stringify({
        customer: customerId,
        billingType,
        value,
        nextDueDate: today,
        cycle,
        description: `Novaes Connect — ${plan.name}`,
        externalReference: user.id
      })
    })

    // 3. Busca a 1ª cobrança gerada para devolver QR Code Pix / link de pagamento
    const payList = await asaasFetch(`/subscriptions/${subscription.id}/payments`)
    const firstPay = Array.isArray(payList?.data) ? payList.data[0] : null

    let pixQrCode = ''
    let pixPayload = ''
    if (firstPay?.id && (billingType === 'PIX' || firstPay.billingType === 'PIX')) {
      try {
        const pix = await asaasFetch(`/payments/${firstPay.id}/pixQrCode`)
        pixQrCode = pix.encodedImage || ''
        pixPayload = pix.payload || ''
      } catch {}
    }

    // 4. Registra assinatura pendente (incluindo plan_id obrigatório!) e cobrança no Supabase
    const { error: subErr } = await sb.from('subscriptions').upsert({
      ...(existingSub?.id ? { id: existingSub.id } : {}),
      user_id: user.id,
      plan_id: plan.id,
      plan_code: plan.code,
      asaas_customer_id: customerId,
      asaas_subscription_id: subscription.id,
      status: 'pending',
      cancel_at_period_end: false,
      updated_at: new Date().toISOString()
    })
    if (subErr) console.error('subscriptions upsert error:', subErr)

    const { data: savedPayment } = await sb.from('payments').insert({
      user_id: user.id,
      plan_code: plan.code,
      asaas_customer_id: customerId,
      asaas_subscription_id: subscription.id,
      asaas_payment_id: firstPay?.id || null,
      billing_type: billingType,
      amount_cents: plan.price_cents,
      status: 'pending',
      invoice_url: firstPay?.invoiceUrl || null,
      pix_qr_code: pixQrCode || null,
      pix_payload: pixPayload || null,
      due_date: firstPay?.dueDate || today
    }).select().single()

    await sb.from('audit_logs').insert({
      actor_id: user.id,
      actor_email: user.email || '',
      actor_role: 'consumer',
      event: 'checkout_created',
      target_type: 'payment',
      target_id: savedPayment?.id || subscription.id,
      metadata: { plan_code: plan.code, billing_type: billingType, amount_cents: plan.price_cents, env: isSandbox ? 'sandbox' : 'production' }
    })

    return json({
      ok: true,
      sandbox: isSandbox,
      payment_id: savedPayment?.id || null,
      asaas_payment_id: firstPay?.id || null,
      plan_name: plan.name,
      amount_cents: plan.price_cents,
      billing_type: billingType,
      invoice_url: firstPay?.invoiceUrl || null,
      pix_qr_code: pixQrCode || null,
      pix_payload: pixPayload || null,
      due_date: firstPay?.dueDate || today
    })
  } catch (err: any) {
    return json({ error: err?.message || 'Erro ao criar cobrança no Asaas.' }, 400)
  }
})
