// Edge Function segura: cancel-my-subscription
// Permite que o próprio consumidor cancele a renovação automática da SUA assinatura
// direto no Asaas (DELETE /subscriptions/{id}), mantendo o acesso até o fim do período pago.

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
    if (userErr || !userData?.user) return json({ error: 'Faça login para continuar.' }, 401)
    const user = userData.user

    const { data: sub } = await sb
      .from('subscriptions')
      .select('*')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (!sub || sub.status !== 'active') {
      return json({ error: 'Nenhuma assinatura ativa encontrada.' }, 404)
    }

    let asaasCancelled = false
    if (sub.asaas_subscription_id && asaasKey) {
      try {
        const res = await fetch(`${baseUrl}/subscriptions/${sub.asaas_subscription_id}`, {
          method: 'DELETE',
          headers: { 'access_token': asaasKey }
        })
        asaasCancelled = res.ok || res.status === 404
      } catch (e) {
        console.error('Asaas self-cancel error:', e)
      }
    }

    const nowIso = new Date().toISOString()
    const { error: uErr } = await sb
      .from('subscriptions')
      .update({ cancel_at_period_end: true, updated_at: nowIso })
      .eq('id', sub.id)
    if (uErr) throw new Error('Falha ao atualizar assinatura: ' + uErr.message)

    await sb.from('audit_logs').insert({
      actor_id: user.id,
      actor_email: user.email || '',
      actor_role: 'consumer',
      event: 'consumer_cancelled_subscription',
      target_type: 'subscription',
      target_id: sub.id,
      metadata: { asaas_cancelled: asaasCancelled, current_period_end: sub.current_period_end }
    })

    return json({ ok: true, asaas_cancelled: asaasCancelled, current_period_end: sub.current_period_end })
  } catch (err: any) {
    return json({ error: err?.message || 'Erro ao cancelar assinatura.' }, 500)
  }
})
