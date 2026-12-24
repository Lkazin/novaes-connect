// Edge Function segura: partner-billing-checkout
// Gera e verifica faturas mensais (PIX / Cartão via Asaas) para planos por limite de vagas:
// 1) Empresarial/RH (corporate)
// 2) Meus Clientes VIP do Lojista (store_vip)
// NUNCA confia no valor enviado pelo frontend — calcula tudo no servidor!
// Deploy com Verify JWT with legacy secret = OFF (usa ES256 via sb.auth.getUser).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const allowedOrigins = [
  'https://novaes-parceiros.vercel.app',
  'https://novaes-admweb.vercel.app',
  'https://novaes-connect.vercel.app',
  'http://127.0.0.1:4173',
  'http://localhost:4173',
  'http://127.0.0.1:4174',
  'http://localhost:4174',
  'http://127.0.0.1:3000',
  'http://localhost:3000'
]

function buildCors(req: Request) {
  const origin = req.headers.get('Origin') || ''
  return {
    'Access-Control-Allow-Origin': allowedOrigins.includes(origin) ? origin : 'https://novaes-parceiros.vercel.app',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin'
  }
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

function currentMonthKey(): string {
  return new Date().toISOString().slice(0, 7)
}

function addDaysDate(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

Deno.serve(async (req) => {
  const cors = buildCors(req)
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const asaasKey = Deno.env.get('ASAAS_API_KEY') || ''
    const asaasEnv = (Deno.env.get('ASAAS_ENV') || '').toLowerCase()
    if (!asaasKey) return json({ error: 'Asaas não configurado neste servidor.' }, 503)

    const isSandbox = asaasEnv === 'sandbox' || asaasKey.includes('_hmlg_')
    const baseUrl = isSandbox ? 'https://sandbox.asaas.com/api/v3' : 'https://api.asaas.com/v3'

    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    const sb = createClient(supabaseUrl, serviceKey)
    const { data: userData, error: userErr } = await sb.auth.getUser(jwt)
    if (userErr || !userData?.user) return json({ error: 'Faça login para continuar.' }, 401)
    const user = userData.user

    const { data: roles } = await sb.from('user_roles').select('role').eq('user_id', user.id)
    const isAdmin = (roles || []).some((r: any) => r.role === 'admin')

    const body = await req.json()
    const action = String(body?.action || 'create_invoice')

    const asaasFetch = async (path: string, init: RequestInit = {}) => {
      const res = await fetch(`${baseUrl}${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          access_token: asaasKey,
          ...(init.headers || {})
        }
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const msg = data?.errors?.[0]?.description || data?.message || 'Erro no Asaas.'
        throw new Error(msg)
      }
      return data
    }

    // ------------------------------------------------------------------
    // AÇÃO 1: Verificar pagamento de uma fatura mensal
    // ------------------------------------------------------------------
    if (action === 'verify_invoice') {
      const invoiceId = String(body?.invoice_id || '')
      if (!invoiceId) return json({ error: 'invoice_id obrigatório.' }, 400)
      const { data: inv } = await sb.from('partner_monthly_invoices').select('*').eq('id', invoiceId).maybeSingle()
      if (!inv) return json({ error: 'Fatura não encontrada.' }, 404)
      if (!isAdmin && inv.user_id !== user.id) {
        // Checa se pertence à loja/empresa
        if (inv.invoice_type === 'store_vip') {
          const { data: lnk } = await sb.from('business_account_links').select('store_name').eq('user_id', user.id).eq('active', true).maybeSingle()
          if (!lnk || lnk.store_name.toLowerCase().trim() !== String(inv.store_name || '').toLowerCase().trim()) {
            return json({ error: 'Sem permissão para esta fatura.' }, 403)
          }
        } else if (inv.invoice_type === 'corporate' && inv.company_id) {
          const { data: comp } = await sb.from('corporate_accounts').select('owner_user_id').eq('id', inv.company_id).maybeSingle()
          if (!comp || comp.owner_user_id !== user.id) return json({ error: 'Sem permissão para esta fatura.' }, 403)
        }
      }
      if (inv.status === 'paid') return json({ ok: true, status: 'paid', invoice: inv })
      if (!inv.asaas_payment_id) return json({ ok: true, status: inv.status, invoice: inv })

      const remote = await asaasFetch(`/payments/${encodeURIComponent(inv.asaas_payment_id)}`)
      const rStatus = String(remote?.status || '')
      if (['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(rStatus)) {
        const paidAt = new Date().toISOString()
        const nextEnd = new Date(Date.now() + 31 * 86400000).toISOString()
        await sb.from('partner_monthly_invoices').update({ status: 'paid', paid_at: paidAt, updated_at: paidAt }).eq('id', inv.id)
        if (inv.invoice_type === 'store_vip' && inv.store_name) {
          await sb.from('store_approval_settings').update({ vip_paid_until: nextEnd, vip_billing_status: 'paid', updated_at: paidAt }).ilike('business_name', inv.store_name)
        } else if (inv.invoice_type === 'corporate' && inv.company_id) {
          await sb.from('corporate_accounts').update({ current_period_end: nextEnd, billing_status: 'paid', status: 'active', updated_at: paidAt }).eq('id', inv.company_id)
        }
        return json({ ok: true, status: 'paid', paid_until: nextEnd })
      }
      return json({ ok: true, status: 'pending', asaas_status: rStatus })
    }

    // ------------------------------------------------------------------
    // AÇÃO 1B: Expirar fatura pendente após 5 min (somente se ainda PENDING no Asaas!)
    // ------------------------------------------------------------------
    if (action === 'expire_invoice') {
      const invoiceId = String(body?.invoice_id || '')
      if (!invoiceId) return json({ error: 'invoice_id obrigatório.' }, 400)
      const { data: inv } = await sb.from('partner_monthly_invoices').select('*').eq('id', invoiceId).maybeSingle()
      if (!inv) return json({ ok: true, status: 'missing' })
      if (inv.status === 'paid') return json({ ok: true, status: 'paid' })
      if (inv.asaas_payment_id) {
        const remote = await asaasFetch(`/payments/${encodeURIComponent(inv.asaas_payment_id)}`).catch(() => null)
        const rStatus = String(remote?.status || '')
        if (['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(rStatus)) {
          const paidAt = new Date().toISOString()
          const nextEnd = new Date(Date.now() + 31 * 86400000).toISOString()
          await sb.from('partner_monthly_invoices').update({ status: 'paid', paid_at: paidAt, updated_at: paidAt }).eq('id', inv.id)
          if (inv.invoice_type === 'store_vip' && inv.store_name) {
            await sb.from('store_approval_settings').update({ vip_paid_until: nextEnd, vip_billing_status: 'paid', updated_at: paidAt }).ilike('business_name', inv.store_name)
          } else if (inv.invoice_type === 'corporate' && inv.company_id) {
            await sb.from('corporate_accounts').update({ current_period_end: nextEnd, billing_status: 'paid', status: 'active', updated_at: paidAt }).eq('id', inv.company_id)
          }
          return json({ ok: true, status: 'paid', paid_until: nextEnd })
        }
        // Cancela no Asaas apenas se ainda estiver pendente
        if (rStatus === 'PENDING') {
          await asaasFetch(`/payments/${encodeURIComponent(inv.asaas_payment_id)}`, { method: 'DELETE' }).catch(() => null)
        }
      }
      await sb.from('partner_monthly_invoices').update({ status: 'expired', updated_at: new Date().toISOString() }).eq('id', inv.id)
      return json({ ok: true, status: 'expired' })
    }

    // ------------------------------------------------------------------
    // AÇÃO 2: Gerar fatura mensal (PIX ou Cartão) — preço calculado no servidor!
    // ------------------------------------------------------------------
    const invoiceType = String(body?.invoice_type || '')
    const billingType = String(body?.billing_type || 'PIX').toUpperCase() === 'CREDIT_CARD' ? 'CREDIT_CARD' : 'PIX'
    const cpfCnpj = String(body?.cpf_cnpj || '').replace(/\D/g, '')
    if (!['corporate', 'store_vip'].includes(invoiceType)) return json({ error: 'Tipo de fatura inválido.' }, 400)
    if (!(cpfCnpj.length === 11 ? isValidCpf(cpfCnpj) : cpfCnpj.length === 14 ? isValidCnpj(cpfCnpj) : false)) {
      return json({ error: 'Informe um CPF ou CNPJ válido para emitir a fatura.' }, 400)
    }

    let seatsCount = 0
    let unitPriceCents = 0
    let amountCents = 0
    let companyId: string | null = null
    let storeName = ''
    let description = ''
    let payerName = String(body?.name || user.email || 'Cliente Novaes Connect').trim()
    let payerEmail = String(body?.email || user.email || '').trim()

    if (invoiceType === 'store_vip') {
      storeName = String(body?.store_name || '').trim()
      if (!storeName) return json({ error: 'store_name obrigatório.' }, 400)
      if (!isAdmin) {
        const { data: lnk } = await sb.from('business_account_links').select('store_name').eq('user_id', user.id).eq('active', true).maybeSingle()
        if (!lnk || lnk.store_name.toLowerCase().trim() !== storeName.toLowerCase()) {
          return json({ error: 'Sem permissão para gerar fatura desta loja.' }, 403)
        }
      }
      const { data: cfg } = await sb.from('store_approval_settings').select('*').ilike('business_name', storeName).limit(1).maybeSingle()
      if (!cfg?.client_club_enabled) return json({ error: 'O módulo Meus Clientes VIP ainda não está liberado para esta loja.' }, 400)
      const { data: plan } = await sb.from('partner_client_plans').select('*').eq('code', cfg.client_club_plan_code || 'vip-30').maybeSingle()
      const baseSeats = Math.max(1, Number(plan?.included_seats) || 30)
      unitPriceCents = Math.max(100, Math.round((Number(plan?.price_cents) || 7990) / baseSeats))
      seatsCount = Math.max(1, Number(cfg.client_club_seats) || 30)
      amountCents = seatsCount * unitPriceCents
      payerName = String(body?.name || storeName).trim()
      description = `Novaes Connect · Meus Clientes VIP (${storeName}) · ${seatsCount} vagas · ${currentMonthKey()}`
    } else {
      companyId = String(body?.company_id || '').trim() || null
      if (!companyId) return json({ error: 'company_id obrigatório.' }, 400)
      const { data: comp } = await sb.from('corporate_accounts').select('*').eq('id', companyId).maybeSingle()
      if (!comp) return json({ error: 'Empresa não encontrada.' }, 404)
      if (!isAdmin && comp.owner_user_id !== user.id) return json({ error: 'Sem permissão para gerar fatura desta empresa.' }, 403)
      seatsCount = Math.max(1, Number(comp.max_seats) || 10)
      const monthlyBase = Number(comp.monthly_price_cents) || 0
      if (monthlyBase > 0) {
        amountCents = monthlyBase
        unitPriceCents = Math.round(monthlyBase / seatsCount)
      } else {
        const { data: plan } = comp.plan_id
          ? await sb.from('corporate_plans').select('*').eq('id', comp.plan_id).maybeSingle()
          : await sb.from('corporate_plans').select('*').order('price_cents', { ascending: true }).limit(1).maybeSingle()
        const pSeats = Math.max(1, Number(plan?.seat_limit) || seatsCount)
        unitPriceCents = Number(comp.price_per_seat_cents) || (plan?.price_cents ? Math.round(Number(plan.price_cents) / pSeats) : 990)
        amountCents = seatsCount * unitPriceCents
      }
      payerName = String(body?.name || comp.company_name || 'Empresa').trim()
      description = `Novaes Connect Empresarial (${comp.company_name}) · ${seatsCount} funcionários · ${currentMonthKey()}`
    }

    const valueReais = Number((amountCents / 100).toFixed(2))
    if (valueReais < 5) return json({ error: 'Valor mínimo do Asaas é R$ 5,00. Revise o plano no Admin.' }, 400)

    // Localiza ou cria cliente no Asaas
    let customerId = ''
    const existingCust = await asaasFetch(`/customers?cpfCnpj=${encodeURIComponent(cpfCnpj)}`).catch(() => ({ data: [] }))
    if (Array.isArray(existingCust?.data) && existingCust.data[0]?.id) {
      customerId = existingCust.data[0].id
    } else {
      const created = await asaasFetch('/customers', {
        method: 'POST',
        body: JSON.stringify({
          name: payerName,
          email: payerEmail || undefined,
          cpfCnpj
        })
      })
      customerId = created.id
    }

    const dueDate = addDaysDate(3)
    const payment = await asaasFetch('/payments', {
      method: 'POST',
      body: JSON.stringify({
        customer: customerId,
        billingType,
        value: valueReais,
        dueDate,
        description,
        externalReference: `partner:${invoiceType}:${currentMonthKey()}`
      })
    })

    let pixPayload = ''
    let pixQrImage = ''
    if (billingType === 'PIX' && payment?.id) {
      const pix = await asaasFetch(`/payments/${encodeURIComponent(payment.id)}/pixQrCode`).catch(() => null)
      pixPayload = pix?.payload || ''
      pixQrImage = pix?.encodedImage || ''
    }

    const expiresAtIso = new Date(Date.now() + 5 * 60 * 1000).toISOString()
    const { data: invRow, error: insErr } = await sb.from('partner_monthly_invoices').insert({
      invoice_type: invoiceType,
      company_id: companyId,
      store_name: storeName,
      user_id: user.id,
      billing_month: currentMonthKey(),
      seats_count: seatsCount,
      unit_price_cents: unitPriceCents,
      amount_cents: amountCents,
      billing_type: billingType,
      status: 'pending',
      asaas_payment_id: payment.id,
      asaas_customer_id: customerId,
      asaas_invoice_url: payment.invoiceUrl || payment.bankSlipUrl || '',
      pix_payload: pixPayload,
      pix_qr_image: pixQrImage,
      due_date: dueDate,
      expires_at: expiresAtIso
    }).select('*').single()

    if (insErr) throw new Error(insErr.message)

    return json({
      ok: true,
      invoice: invRow,
      invoice_url: payment.invoiceUrl || '',
      pix_payload: pixPayload,
      pix_qr_image: pixQrImage,
      expires_at: expiresAtIso
    })
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Erro interno.' }, 500)
  }
})
