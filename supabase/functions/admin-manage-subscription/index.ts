// Edge Function segura: admin-manage-subscription (v2 — Controle total Admin)
// Ações: cancel | grant_days | make_permanent | edit_profile | delete_user
// Exclusiva para usuários com papel 'admin' em public.user_roles.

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
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const asaasKey = Deno.env.get('ASAAS_API_KEY') || ''
    const isSandbox = (Deno.env.get('ASAAS_ENV') || '').toLowerCase() === 'sandbox' || asaasKey.includes('_hmlg_')
    const baseUrl = isSandbox ? 'https://sandbox.asaas.com/api/v3' : 'https://api.asaas.com/v3'

    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    const { data: userData, error: userErr } = await sb.auth.getUser(jwt)
    if (userErr || !userData?.user) return json({ error: 'Não autenticado.' }, 401)

    const { data: roles } = await sb
      .from('user_roles')
      .select('role')
      .eq('user_id', userData.user.id)
      .eq('role', 'admin')
    if (!roles || roles.length === 0) {
      return json({ error: 'Apenas administradores podem gerenciar associados.' }, 403)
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

    const cancelAsaasIfNeeded = async () => {
      if (!exSub?.asaas_subscription_id || !asaasKey) return false
      try {
        const res = await fetch(`${baseUrl}/subscriptions/${exSub.asaas_subscription_id}`, {
          method: 'DELETE',
          headers: { 'access_token': asaasKey }
        })
        return res.ok || res.status === 404
      } catch { return false }
    }

    if (action === 'cancel') {
      const mode = body.mode === 'immediate' ? 'immediate' : 'end_of_period'
      const asaasCancelled = await cancelAsaasIfNeeded()
      if (exSub) {
        const nowIso = new Date().toISOString()
        const patch = mode === 'immediate'
          ? { status: 'cancelled', cancel_at_period_end: true, current_period_end: nowIso, updated_at: nowIso }
          : { cancel_at_period_end: true, updated_at: nowIso }
        const { error: uErr } = await sb.from('subscriptions').update(patch).eq('id', exSub.id)
        if (uErr) throw new Error('Falha ao atualizar assinatura: ' + uErr.message)
      }
      await sb.from('audit_logs').insert({
        actor_id: userData.user.id, actor_email: userData.user.email || '', actor_role: 'admin',
        event: 'admin_subscription_cancelled', target_type: 'subscription', target_id: exSub?.id || targetUserId,
        metadata: { mode, asaas_cancelled: asaasCancelled, target_user_id: targetUserId }
      })
      return json({ ok: true, mode, asaas_cancelled: asaasCancelled })
    }

    if (action === 'grant_days' || action === 'make_permanent') {
      const isPerm = action === 'make_permanent'
      const days = isPerm ? 365 * 50 : Math.max(1, Math.min(365, Math.round(Number(body.days) || 30)))
      const planCode = body.plan_code === 'individual_annual' ? 'individual_annual' : 'individual_monthly'
      const { data: planRow } = await sb.from('plans').select('id').eq('code', planCode).single()
      if (!planRow) return json({ error: 'Plano não encontrado.' }, 404)

      const baseMs = !isPerm && exSub?.status === 'active' && exSub?.current_period_end && new Date(exSub.current_period_end).getTime() > Date.now()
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
      if (gErr) throw new Error('Falha ao atualizar acesso: ' + gErr.message)

      await sb.from('audit_logs').insert({
        actor_id: userData.user.id, actor_email: userData.user.email || '', actor_role: 'admin',
        event: isPerm ? 'admin_made_permanent' : 'admin_granted_days',
        target_type: 'subscription', target_id: targetUserId,
        metadata: { days, new_end: newEnd }
      })
      return json({ ok: true, permanent: isPerm, days, current_period_end: newEnd })
    }

    if (action === 'edit_profile') {
      const full_name = String(body.full_name || '').trim()
      const phone = String(body.phone || '').trim()
      const city = String(body.city || '').trim()
      const neighborhood = String(body.neighborhood || '').trim()
      const { error: pErr } = await sb.from('profiles').update({
        ...(full_name ? { full_name } : {}),
        phone: phone || null,
        city: city || null,
        neighborhood: neighborhood || null
      }).eq('id', targetUserId)
      if (pErr) throw new Error('Falha ao editar perfil: ' + pErr.message)

      await sb.from('audit_logs').insert({
        actor_id: userData.user.id, actor_email: userData.user.email || '', actor_role: 'admin',
        event: 'admin_edited_member', target_type: 'profile', target_id: targetUserId,
        metadata: { full_name, city }
      })
      return json({ ok: true, full_name, phone, city, neighborhood })
    }

    if (action === 'delete_user') {
      if (targetUserId === userData.user.id) {
        return json({ error: 'Você não pode excluir sua própria conta de Admin por aqui.' }, 400)
      }
      await cancelAsaasIfNeeded()
      const { error: delErr } = await sb.auth.admin.deleteUser(targetUserId)
      if (delErr) throw new Error('Falha ao excluir conta: ' + delErr.message)

      await sb.from('audit_logs').insert({
        actor_id: userData.user.id, actor_email: userData.user.email || '', actor_role: 'admin',
        event: 'admin_deleted_member', target_type: 'auth_user', target_id: targetUserId,
        metadata: {}
      })
      return json({ ok: true })
    }

    return json({ error: 'Ação desconhecida.' }, 400)
  } catch (err: any) {
    return json({ error: err?.message || 'Erro interno.' }, 500)
  }
})
