// Edge Function segura do Supabase: admin-manage-merchant
// Permite que SOMENTE usuários com papel 'admin' em public.user_roles
// criem logins Business, listem, alterem senha ou removam acessos.
// A SUPABASE_SERVICE_ROLE_KEY fica APENAS no servidor do Supabase (nunca no frontend).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const allowedOrigins = [
  'https://novaes-connect.vercel.app',
  'http://127.0.0.1:4173',
  'http://localhost:4173'
]

function buildCors(req: Request) {
  const origin = req.headers.get('Origin') || ''
  return {
    'Access-Control-Allow-Origin': allowedOrigins.includes(origin) ? origin : allowedOrigins[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin'
  }
}

let activeCors: Record<string, string> = {
  'Access-Control-Allow-Origin': allowedOrigins[0],
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
}

Deno.serve(async (req) => {
  activeCors = buildCors(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: activeCors })

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const authHeader = req.headers.get('Authorization') || ''

    // Cliente com token do chamador para checar identidade + role admin
    const adminCheck = createClient(supabaseUrl, serviceRoleKey)
    const jwt = authHeader.replace(/^Bearer\s+/i, '')
    const { data: userData, error: userErr } = await adminCheck.auth.getUser(jwt)
    if (userErr || !userData?.user) {
      return json({ error: 'Não autenticado.' }, 401)
    }

    const { data: roles } = await adminCheck
      .from('user_roles')
      .select('role')
      .eq('user_id', userData.user.id)
      .eq('role', 'admin')

    if (!roles || roles.length === 0) {
      return json({ error: 'Apenas administradores podem gerenciar acessos Business.' }, 403)
    }

    const body = await req.json()
    const action = body.action

    if (action === 'list') {
      const { data: bizRoles, error } = await adminCheck
        .from('user_roles')
        .select('user_id, profiles(id, full_name, email, created_at)')
        .eq('role', 'business')
      if (error) return json({ error: error.message }, 400)

      const { data: meta } = await adminCheck
        .from('business_account_links')
        .select('user_id, store_name, active')

      const metaMap = new Map((meta || []).map((m: any) => [m.user_id, m]))
      const list = (bizRoles || []).map((r: any) => ({
        user_id: r.user_id,
        full_name: r.profiles?.full_name || '',
        email: r.profiles?.email || '',
        store_name: metaMap.get(r.user_id)?.store_name || '',
        active: metaMap.get(r.user_id)?.active ?? true,
        created_at: r.profiles?.created_at || null
      }))
      return json({ accounts: list })
    }

    if (action === 'create') {
      const email = String(body.email || '').trim().toLowerCase()
      const password = String(body.password || '')
      const sendInvite = Boolean(body.send_invite)
      const redirectTo = String(body.redirect_to || '') || undefined
      const fullName = String(body.full_name || '').trim() || email.split('@')[0]
      const storeName = String(body.store_name || '').trim()
      if (!email) return json({ error: 'Informe um e-mail válido.' }, 400)
      if (!sendInvite && password.length < 6) {
        return json({ error: 'Defina uma senha com no mínimo 6 caracteres ou marque para enviar convite por e-mail.' }, 400)
      }

      let uid = ''
      if (sendInvite) {
        const { data: invited, error: invErr } = await adminCheck.auth.admin.inviteUserByEmail(email, {
          redirectTo,
          data: { full_name: fullName, store_name: storeName }
        })
        if (invErr) return json({ error: invErr.message }, 400)
        uid = invited.user.id
      } else {
        const { data: created, error: createErr } = await adminCheck.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: fullName, store_name: storeName }
        })
        if (createErr) return json({ error: createErr.message }, 400)
        uid = created.user.id
      }

      await adminCheck.from('profiles').upsert({ id: uid, full_name: fullName, email })
      await adminCheck.from('user_roles').upsert({ user_id: uid, role: 'business' })
      await adminCheck.from('business_account_links').upsert({
        user_id: uid,
        store_name: storeName,
        active: true
      })
      return json({ ok: true, user_id: uid, email, store_name: storeName, invited: sendInvite })
    }

    if (action === 'send_reset') {
      const email = String(body.email || '').trim().toLowerCase()
      const redirectTo = String(body.redirect_to || '') || undefined
      if (!email) return json({ error: 'Informe o e-mail do lojista.' }, 400)
      const { error } = await adminCheck.auth.resetPasswordForEmail(email, { redirectTo })
      if (error) return json({ error: error.message }, 400)
      return json({ ok: true, email })
    }

    if (action === 'update_password') {
      const userId = String(body.user_id || '')
      const password = String(body.password || '')
      if (!userId || password.length < 6) {
        return json({ error: 'ID inválido ou senha com menos de 6 caracteres.' }, 400)
      }
      const { error } = await adminCheck.auth.admin.updateUserById(userId, { password })
      if (error) return json({ error: error.message }, 400)
      return json({ ok: true })
    }

    if (action === 'delete') {
      const userId = String(body.user_id || '')
      if (!userId) return json({ error: 'ID inválido.' }, 400)
      await adminCheck.from('user_roles').delete().eq('user_id', userId).eq('role', 'business')
      await adminCheck.from('business_account_links').delete().eq('user_id', userId)
      const { error } = await adminCheck.auth.admin.deleteUser(userId)
      if (error) return json({ error: error.message }, 400)
      return json({ ok: true })
    }

    return json({ error: 'Ação desconhecida.' }, 400)
  } catch (err: any) {
    return json({ error: err?.message || 'Erro interno.' }, 500)
  }
})

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...activeCors, 'Content-Type': 'application/json' }
  })
}
