// Edge Function segura: admin-manage-subscription
// Permite que SOMENTE usuários com papel 'admin' em public.user_roles:
// 1. Cancelem a assinatura de um cliente (no Asaas + no Supabase)
// 2. Concedam dias de cortesia/premiação (ex.: Indique e Ganhe)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const allowedOrigins = [
  'https://novaes-admweb.vercel.app',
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

Deno.serve(async (req) => {
  activeCors = buildCors(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: activeCors })

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const asaasKey = Deno.env.get('ASAAS_API_KEY') || ''
    const asaasEnv = (Deno.env.get('ASAAS_ENV') || '').toLowerCase()
    const isSandbox = asaasEnv === 'sandbox' || asaasKey.includes('_hmlg_')
    const baseUrl = isSandbox ? 'https://sandbox.asaas.com/api/v3' : 'https://api.asaas.com/v3'

    const authHeader = req.headers.get('Authorization') || ''
    const jwt = authHeader.replace(/^Bearer\s+/i, '')
    const sb = createClient(supabaseUrl, serviceRoleKey)
    const { data: userData, error: userErr } = await sb.auth.getUser(jwt)
    if (userErr || !userData?.user) return json({ error: 'Não autenticado.' }, 401)

    const { data: roles } = await sb
      .from('user_roles')
      .select('role')
      .eq('user_id', userData.user.id)
      .eq('role', 'admin')
    if (!roles || roles.length === 0) {
      return json({ error: 'Apenas administradores podem gerenciar assinaturas.' }, 403)
    }

    const body = await req.json()
    const action = String(body.action || '')
    const targetUserId = String(body.user_id || '')
    if (!targetUserId) return json({ error: 'Usuário não informado.' }, 400)

    const { data: exSub } = await sb
      .from('subscriptions')
      .select('*')
      .eq('user_id', targetUserId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (action === 'cancel') {
      const mode = body.mode === 'immediate' ? 'immediate' : 'end_of_period'
      let asaasCancelled = false
      if (exSub?.asaas_subscription_id && asaasKey) {
        try {
          const res = await fetch(`${baseUrl}/subscriptions/${exSub.asaas_subscription_id}`, {
            method: 'DELETE',
            headers: { 'access_token': asaasKey }
          })
          asaasCancelled = res.ok || res.status === 404
        } catch (e) {
          console.error('Asaas cancel error:', e)
        }
      }

      if (exSub) {
        const nowIso = new Date().toISOString()
        const patch = mode === 'immediate'
          ? { status: 'cancelled', cancel_at_period_end: true, current_period_end: nowIso, updated_at: nowIso }
          : { cancel_at_period_end: true, updated_at: nowIso }
        const { error: uErr } = await sb.from('subscriptions').update(patch).eq('id', exSub.id)
        if (uErr) throw new Error('Falha ao atualizar assinatura: ' + uErr.message)
      }

      await sb.from('audit_logs').insert({
        actor_id: userData.user.id,
        actor_email: userData.user.email || '',
        actor_role: 'admin',
        event: 'admin_subscription_cancelled',
        target_type: 'subscription',
        target_id: exSub?.id || targetUserId,
        metadata: { mode, asaas_cancelled: asaasCancelled, target_user_id: targetUserId }
      })

      return json({ ok: true, mode, asaas_cancelled: asaasCancelled })
    }

    if (action === 'grant_days') {
      const days = Math.max(1, Math.min(365, Math.round(Number(body.days) || 30)))
      const planCode = body.plan_code === 'individual_annual' ? 'individual_annual' : 'individual_monthly'
      const { data: planRow } = await sb.from('plans').select('id').eq('code', planCode).single()
      if (!planRow) return json({ error: 'Plano não encontrado.' }, 404)

      const baseMs = exSub?.status === 'active' && exSub?.current_period_end && new Date(exSub.current_period_end).getTime() > Date.now()
        ? new Date(exSub.current_period_end).getTime()
        : Date.now()
      const newEnd = new Date(baseMs + days * 86400000).toISOString()
      const nowIso = new Date().toISOString()

      const { error: gErr } = await sb.from('subscriptions').upsert({
        ...(exSub?.id ? { id: exSub.id } : {}),
        user_id: targetUserId,
        plan_id: planRow.id,
        plan_code: planCode,
        status: 'active',
        current_period_end: newEnd,
        cancel_at_period_end: false,
        updated_at: nowIso
      })
      if (gErr) throw new Error('Falha ao conceder dias: ' + gErr.message)

      await sb.from('audit_logs').insert({
        actor_id: userData.user.id,
        actor_email: userData.user.email || '',
        actor_role: 'admin',
        event: 'admin_granted_days',
        target_type: 'subscription',
        target_id: targetUserId,
        metadata: { days, new_end: newEnd }
      })

      return json({ ok: true, days, current_period_end: newEnd })
    }

    return json({ error: 'Ação desconhecida.' }, 400)
  } catch (err: any) {
    return json({ error: err?.message || 'Erro interno.' }, 500)
  }
})
