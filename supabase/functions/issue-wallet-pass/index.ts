// Emite o passe oficial da carteirinha para Google Wallet / Apple Wallet.
// As chaves ficam só no servidor. Sem credenciais, devolve configured:false
// para o app gerar o passe profissional local.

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
  if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405)

  try {
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    const { data: userData, error: userErr } = await sb.auth.getUser(jwt)
    if (userErr || !userData?.user) return json({ error: 'Faça login para continuar.' }, 401)

    const body = await req.json().catch(() => ({}))
    const platform = body?.platform === 'apple' ? 'apple' : 'google'

    const { data: sub } = await sb
      .from('subscriptions')
      .select('status, current_period_end')
      .eq('user_id', userData.user.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (!sub || sub.status !== 'active') {
      return json({ error: 'A carteirinha no Wallet exige assinatura ativa.' }, 403)
    }

    const googleReady = Boolean(Deno.env.get('GOOGLE_WALLET_ISSUER_ID') && Deno.env.get('GOOGLE_WALLET_SERVICE_ACCOUNT'))
    const appleReady = Boolean(Deno.env.get('APPLE_PASS_TYPE_ID') && Deno.env.get('APPLE_PASS_CERT') && Deno.env.get('APPLE_PASS_KEY'))

    if (platform === 'google' && !googleReady) {
      return json({
        ok: false,
        configured: false,
        platform,
        message: 'Google Wallet ainda não tem as credenciais oficiais. O passe profissional pode ser salvo no celular agora.'
      })
    }
    if (platform === 'apple' && !appleReady) {
      return json({
        ok: false,
        configured: false,
        platform,
        message: 'Apple Wallet ainda não tem o certificado oficial. O passe profissional pode ser salvo no celular agora.'
      })
    }

    return json({
      ok: false,
      configured: true,
      platform,
      message: 'As credenciais existem, mas a emissão oficial ainda precisa ser ativada neste ambiente.'
    })
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Falha ao emitir o passe.' }, 500)
  }
})
