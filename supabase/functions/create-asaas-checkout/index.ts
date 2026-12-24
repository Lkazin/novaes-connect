// Edge Function segura: create-asaas-checkout
// Cria cliente e assinatura recorrente (Mensal ou Anual) no Asaas.
// NUNCA expõe ASAAS_API_KEY ao navegador e NUNCA confia no preço enviado pelo frontend.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const allowedOrigins = [
  'https://novaes-connect.vercel.app',
  'http://127.0.0.1:4173',
  'http://localhost:4173',
  'http://127.0.0.1:4174',
  'http://localhost:4174',
  'http://127.0.0.1:3000',
  'http://localhost:3000'
]

let activeCors: Record<string, string> = {
  'Access-Control-Allow-Origin': '',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin'
}

function buildCors(req: Request) {
  const origin = req.headers.get('Origin') || ''
  return {
    'Access-Control-Allow-Origin': allowedOrigins.includes(origin) ? origin : '',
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

function isValidCnpj(raw: string): boolean {
  const c = raw.replace(/\D/g, '')
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false
  const calc = (len: number) => {
    let sum = 0, pos = len - 7
    for (let i = len; i >= 1; i--) {
      sum += Number(c[len - i]) * pos--
      if (pos < 2) pos = 9
    }
    const rem = sum % 11
    return rem < 2 ? 0 : 11 - rem
  }
  return calc(12) === Number(c[12]) && calc(13) === Number(c[13])
}

function isValidCpfOrCnpj(raw: string): boolean {
  const d = raw.replace(/\D/g, '')
  return d.length === 11 ? isValidCpf(d) : d.length === 14 ? isValidCnpj(d) : false
}

function periodDaysFor(planCode: string): number {
  if (planCode === 'trial_15') return 15
  if (planCode === 'individual_annual') return 365
  return 31
}

function addDaysIso(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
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
            const { data: exSub } = await sb.from('subscriptions').select('id, plan_id, plan_code').eq('user_id', user.id).order('updated_at', { ascending: false }).limit(1).maybeSingle()
            const introTrial = p.plan_code === 'trial_15'
            const activePlanCode = introTrial
              ? (exSub?.plan_code && exSub.plan_code !== 'trial_15' ? exSub.plan_code : 'individual_monthly')
              : p.plan_code
            const periodEnd = new Date(Date.now() + periodDaysFor(introTrial ? 'trial_15' : activePlanCode) * 86400000).toISOString()
            const { data: planRow } = await sb.from('plans').select('id, is_corporate, max_seats').eq('code', activePlanCode).maybeSingle()
            await sb.from('payments').update({ status: 'confirmed', paid_at: paidAt, updated_at: paidAt }).eq('id', p.id)
            const { error: subErr } = await sb.from('subscriptions').upsert({
              ...(exSub?.id ? { id: exSub.id } : {}),
              user_id: user.id,
              plan_id: planRow?.id || exSub?.plan_id,
              plan_code: activePlanCode,
              asaas_customer_id: p.asaas_customer_id || ap?.customer || null,
              asaas_subscription_id: p.asaas_subscription_id || ap?.subscription || null,
              status: 'active',
              current_period_end: periodEnd,
              cancel_at_period_end: false,
              updated_at: paidAt
            })
            if (subErr) throw new Error('Falha ao ativar assinatura: ' + subErr.message)
            if (planRow?.is_corporate) {
              await sb.from('corporate_accounts').update({
                status: 'active',
                plan_code: p.plan_code,
                max_seats: planRow.max_seats || 10,
                current_period_end: periodEnd,
                updated_at: paidAt
              }).eq('owner_user_id', user.id)
            }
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

    const rawPlanCode = String(body.plan_code || 'individual_monthly').trim()
    const billingType = ['PIX', 'CREDIT_CARD', 'UNDEFINED'].includes(body.billing_type)
      ? body.billing_type
      : 'PIX'
    const cpf = String(body.cpf || '').replace(/\D/g, '')
    const companyName = String(body.company_name || '').trim()

    if (!isValidCpfOrCnpj(cpf)) {
      return json({ error: 'Informe um CPF ou CNPJ válido (exigência do Asaas/Banco Central para emitir a cobrança).' }, 400)
    }

    const { data: memberRow } = await sb
      .from('corporate_members')
      .select('company_id')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle()
    let employeeDiscount = false
    if (memberRow?.company_id) {
      const { data: companyRow } = await sb
        .from('corporate_accounts')
        .select('billing_mode, status, current_period_end')
        .eq('id', memberRow.company_id)
        .maybeSingle()
      employeeDiscount = companyRow?.billing_mode === 'employee_discount'
        && companyRow?.status === 'active'
        && (!companyRow.current_period_end || new Date(companyRow.current_period_end).getTime() > Date.now())
    }

    const { data: familyRow } = await sb
      .from('family_members')
      .select('sponsor_user_id')
      .eq('member_user_id', user.id)
      .eq('status', 'active')
      .maybeSingle()
    let familyEmployee = false
    if (familyRow?.sponsor_user_id) {
      const { data: sponsorMember } = await sb
        .from('corporate_members')
        .select('company_id')
        .eq('user_id', familyRow.sponsor_user_id)
        .eq('status', 'active')
        .maybeSingle()
      if (sponsorMember?.company_id) {
        const { data: sponsorCompany } = await sb
          .from('corporate_accounts')
          .select('billing_mode, status')
          .eq('id', sponsorMember.company_id)
          .maybeSingle()
        familyEmployee = sponsorCompany?.billing_mode === 'employee_discount' && sponsorCompany?.status === 'active'
      }
    }

    let resolvedPlanCode = rawPlanCode
    if (rawPlanCode === 'individual_monthly' && employeeDiscount) resolvedPlanCode = 'employee_monthly'
    if (rawPlanCode === 'individual_monthly' && familyRow && !employeeDiscount) {
      resolvedPlanCode = familyEmployee ? 'family_employee_monthly' : 'family_monthly'
    }
    if (rawPlanCode === 'employee_monthly' && !employeeDiscount) {
      return json({ error: 'O preço de funcionário exige o código de uma empresa conveniada.' }, 403)
    }
    if ((rawPlanCode === 'family_monthly' || rawPlanCode === 'family_employee_monthly') && !familyRow) {
      return json({ error: 'O combo família exige o código enviado pelo titular da assinatura.' }, 403)
    }
    if (rawPlanCode === 'trial_15') {
      const { data: trialUsed } = await sb
        .from('payments')
        .select('id')
        .eq('user_id', user.id)
        .eq('plan_code', 'trial_15')
        .eq('status', 'confirmed')
        .limit(1)
        .maybeSingle()
      const { data: anyPaid } = await sb
        .from('payments')
        .select('id')
        .eq('user_id', user.id)
        .eq('status', 'confirmed')
        .limit(1)
        .maybeSingle()
      if (trialUsed || anyPaid) {
        return json({ error: 'A oferta de 15 dias por R$ 4,90 vale só na primeira assinatura.' }, 409)
      }
    }

    // Busca preço OFICIAL do banco (nunca confia em valor enviado pelo cliente)
    const { data: plan, error: planErr } = await sb
      .from('plans')
      .select('id, code, name, price_cents, interval, active, is_corporate, max_seats')
      .eq('code', resolvedPlanCode)
      .eq('active', true)
      .single()

    if (planErr || !plan) return json({ error: 'Plano indisponível no momento.' }, 404)
    if (plan.is_corporate && companyName.length < 2) {
      return json({ error: 'Informe o nome da sua empresa para contratar o plano empresarial.' }, 400)
    }

    const followPlanCode = employeeDiscount
      ? 'employee_monthly'
      : familyRow
        ? (familyEmployee ? 'family_employee_monthly' : 'family_monthly')
        : 'individual_monthly'
    const { data: followPlan } = plan.code === 'trial_15'
      ? await sb.from('plans').select('id, code, name, price_cents, interval').eq('code', followPlanCode).eq('active', true).maybeSingle()
      : { data: plan }

    const { data: profile } = await sb
      .from('profiles')
      .select('full_name, email, phone')
      .eq('id', user.id)
      .single()

    const { data: existingSub } = await sb
      .from('subscriptions')
      .select('id, asaas_customer_id, asaas_subscription_id, status, current_period_end, plan_code')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (existingSub?.status === 'active' && (!existingSub.current_period_end || new Date(existingSub.current_period_end).getTime() > Date.now())) {
      return json({ error: 'Você já possui uma assinatura ativa.' }, 409)
    }

    if (existingSub?.status === 'pending' && existingSub.asaas_subscription_id && (existingSub.plan_code === plan.code || (plan.code === 'trial_15' && existingSub.plan_code === followPlanCode))) {
      const { data: pendingPay } = await sb
        .from('payments')
        .select('id, asaas_payment_id, invoice_url, pix_qr_code, pix_payload, due_date, billing_type, amount_cents')
        .eq('user_id', user.id)
        .eq('asaas_subscription_id', existingSub.asaas_subscription_id)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (pendingPay?.asaas_payment_id) {
        return json({
          ok: true,
          reused: true,
          sandbox: isSandbox,
          payment_id: pendingPay.id,
          asaas_payment_id: pendingPay.asaas_payment_id,
          plan_name: plan.name,
          amount_cents: pendingPay.amount_cents || plan.price_cents,
          billing_type: pendingPay.billing_type || billingType,
          invoice_url: pendingPay.invoice_url || null,
          pix_qr_code: pendingPay.pix_qr_code || null,
          pix_payload: pendingPay.pix_payload || null,
          due_date: pendingPay.due_date || null
        })
      }
    }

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

    // 2. Cria cobrança no Asaas. A oferta de 15 dias é um Pix/cartão avulso;
    // a mensalidade seguinte começa 15 dias depois, no preço vigente.
    const today = new Date().toISOString().slice(0, 10)
    const isTrial = plan.code === 'trial_15'
    const chargePlan = isTrial ? (followPlan || plan) : plan
    const value = Number(((isTrial ? plan.price_cents : chargePlan.price_cents) / 100).toFixed(2))
    const cycle = chargePlan.interval === 'year' ? 'YEARLY' : 'MONTHLY'

    let subscription: any = null
    let firstPay: any = null
    if (isTrial) {
      firstPay = await asaasFetch('/payments', {
        method: 'POST',
        body: JSON.stringify({
          customer: customerId,
          billingType,
          value,
          dueDate: today,
          description: 'Novaes Connect — 15 dias por R$ 4,90',
          externalReference: user.id
        })
      })
      subscription = await asaasFetch('/subscriptions', {
        method: 'POST',
        body: JSON.stringify({
          customer: customerId,
          billingType,
          value: Number((chargePlan.price_cents / 100).toFixed(2)),
          nextDueDate: addDaysIso(15),
          cycle: 'MONTHLY',
          description: `Novaes Connect — ${chargePlan.name}`,
          externalReference: user.id
        })
      })
    } else {
      subscription = await asaasFetch('/subscriptions', {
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
      const payList = await asaasFetch(`/subscriptions/${subscription.id}/payments`)
      firstPay = Array.isArray(payList?.data) ? payList.data[0] : null
    }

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
      plan_id: (isTrial ? followPlan?.id : plan.id) || plan.id,
      plan_code: isTrial ? followPlanCode : plan.code,
      asaas_customer_id: customerId,
      asaas_subscription_id: subscription.id,
      status: 'pending',
      cancel_at_period_end: false,
      updated_at: new Date().toISOString()
    })
    if (subErr) console.error('subscriptions upsert error:', subErr)

    if (plan.is_corporate) {
      const { data: exCorp } = await sb.from('corporate_accounts').select('id, access_code, status').eq('owner_user_id', user.id).maybeSingle()
      let accessCode = exCorp?.access_code || ''
      if (!accessCode) {
        const { data: genCode } = await sb.rpc('generate_unique_company_code')
        accessCode = genCode || ('EMP-' + crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase())
      }
      await sb.from('corporate_accounts').upsert({
        ...(exCorp?.id ? { id: exCorp.id } : {}),
        company_name: companyName || 'Empresa Parceira',
        owner_user_id: user.id,
        plan_code: plan.code,
        max_seats: plan.max_seats || 10,
        access_code: accessCode,
        status: exCorp?.status === 'active' ? 'active' : 'pending',
        asaas_customer_id: customerId,
        asaas_subscription_id: subscription.id,
        updated_at: new Date().toISOString()
      }, { onConflict: 'owner_user_id' })
    }

    const expiresAtIso = new Date(Date.now() + 5 * 60 * 1000).toISOString()
    const { data: savedPayment } = await sb.from('payments').insert({
      user_id: user.id,
      plan_code: plan.code,
      asaas_customer_id: customerId,
      asaas_subscription_id: subscription.id,
      asaas_payment_id: firstPay?.id || null,
      billing_type: billingType,
      amount_cents: isTrial ? plan.price_cents : chargePlan.price_cents,
      status: 'pending',
      invoice_url: firstPay?.invoiceUrl || null,
      pix_qr_code: pixQrCode || null,
      pix_payload: pixPayload || null,
      due_date: firstPay?.dueDate || today,
      expires_at: expiresAtIso
    }).select().single()

    await sb.from('audit_logs').insert({
      actor_id: user.id,
      actor_email: user.email || '',
      actor_role: 'consumer',
      event: 'checkout_created',
      target_type: 'payment',
      target_id: savedPayment?.id || subscription.id,
      metadata: { plan_code: plan.code, follow_plan: isTrial ? followPlanCode : plan.code, billing_type: billingType, amount_cents: isTrial ? plan.price_cents : chargePlan.price_cents, env: isSandbox ? 'sandbox' : 'production' }
    })

    return json({
      ok: true,
      sandbox: isSandbox,
      payment_id: savedPayment?.id || null,
      asaas_payment_id: firstPay?.id || null,
      plan_name: plan.name,
      amount_cents: isTrial ? plan.price_cents : chargePlan.price_cents,
      billing_type: billingType,
      invoice_url: firstPay?.invoiceUrl || null,
      pix_qr_code: pixQrCode || null,
      pix_payload: pixPayload || null,
      due_date: firstPay?.dueDate || today,
      expires_at: expiresAtIso
    })
  } catch (err: any) {
    return json({ error: err?.message || 'Erro ao criar cobrança no Asaas.' }, 400)
  }
})
