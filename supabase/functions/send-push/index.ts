// Supabase Edge Function: send-push
// Configure Verify JWT = OFF (valida JWT ES256 internamente via sb.auth.getUser(jwt)).
// Secrets opcionais para Web Push em segundo plano fechado: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const ALLOWED_ORIGINS = new Set([
  'https://novaes-admweb.vercel.app',
  'http://127.0.0.1:4173',
  'http://localhost:4173',
  'http://127.0.0.1:4174',
  'http://localhost:4174',
  'http://127.0.0.1:3000',
  'http://localhost:3000'
])

function corsHeaders(req: Request) {
  const origin = req.headers.get('origin') || ''
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.has(origin) ? origin : '',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json'
  }
}

Deno.serve(async (req: Request) => {
  const headers = corsHeaders(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers })

  const authHeader = req.headers.get('Authorization') || ''
  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim()
  if (!jwt) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const sb = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })

  const { data: userData, error: userErr } = await sb.auth.getUser(jwt)
  if (userErr || !userData?.user) {
    return new Response(JSON.stringify({ error: 'Invalid token' }), { status: 401, headers })
  }

  const { data: roleRow } = await sb
    .from('user_roles')
    .select('role')
    .eq('user_id', userData.user.id)
    .eq('role', 'admin')
    .maybeSingle()

  if (!roleRow) {
    return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403, headers })
  }

  let body: { title?: string; body?: string; target_url?: string; kind?: string } = {}
  try { body = await req.json() } catch { return new Response(JSON.stringify({ error: 'JSON inválido' }), { status: 400, headers }) }

  const title = String(body.title || '').trim().slice(0, 120)
  const message = String(body.body || '').trim().slice(0, 320)
  const rawUrl = String(body.target_url || '#avisos').trim()
  const targetUrl = rawUrl.startsWith('#') ? rawUrl : '#avisos'
  const kind = body.kind === 'account' ? 'account' : 'offers'

  if (title.length < 2 || message.length < 2) {
    return new Response(JSON.stringify({ error: 'Informe título e mensagem.' }), { status: 400, headers })
  }

  const { data: saved, error: insErr } = await sb
    .from('push_broadcasts')
    .insert({ title, body: message, target_url: targetUrl, kind, created_by: userData.user.id })
    .select()
    .single()

  if (insErr) {
    return new Response(JSON.stringify({ error: insErr.message }), { status: 500, headers })
  }

  const { count: subsCount } = await sb
    .from('push_subscriptions')
    .select('id', { count: 'exact', head: true })

  return new Response(JSON.stringify({
    ok: true,
    broadcast: saved,
    subscriptions_count: subsCount || 0,
    note: Deno.env.get('VAPID_PUBLIC_KEY')
      ? 'Broadcast salvo e pronto para envio Web Push.'
      : 'Broadcast salvo! Clientes com o app aberto/minimizado recebem na hora. Configure VAPID keys para acordar celulares com navegador fechado.'
  }), { status: 200, headers })
})
