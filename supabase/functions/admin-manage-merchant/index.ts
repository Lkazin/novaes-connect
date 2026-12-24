// Edge Function segura do Supabase: admin-manage-merchant (v2 — Lojistas Parceiros + Contas Empresariais RH)
// Permite:
// 1. Admin ('admin' em public.user_roles): listar, criar acesso Lojista OU Empresarial (com limite de funcionários
//    e funções ativáveis do menu!), redefinir senha e remover acessos de https://novaes-parceiros.vercel.app/.
// 2. Empresa Contratante ('business' dona de public.corporate_accounts): adicionar funcionário (action: 'corp_add_employee')
//    respeitando rigorosamente o limite de vagas (max_seats) contratado!

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const allowedOrigins = [
  'https://novaes-admweb.vercel.app',
  'https://novaes-parceiros.vercel.app',
  'http://127.0.0.1:4173',
  'http://localhost:4173',
  'http://127.0.0.1:4174',
  'http://localhost:4174',
  'http://127.0.0.1:3000',
  'http://localhost:3000'
]

function buildCors(req: Request) {
  const origin = req.headers.get('Origin') || ''
  const allowOrigin = allowedOrigins.includes(origin) ? origin : ''
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin'
  }
}

let activeCors: Record<string, string> = {
  'Access-Control-Allow-Origin': '',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
}

async function findAuthUserByEmail(sb: ReturnType<typeof createClient>, email: string) {
  const target = email.toLowerCase()
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw error
    const users = data?.users || []
    const hit = users.find((u: any) => (u.email || '').toLowerCase() === target)
    if (hit) return hit
    if (users.length < 200) return null
  }
  return null
}

async function isBusinessTarget(sb: ReturnType<typeof createClient>, userId: string) {
  const { data: roles } = await sb.from('user_roles').select('role').eq('user_id', userId)
  if ((roles || []).some((r: any) => r.role === 'business')) return true
  const { data: corp } = await sb.from('corporate_accounts').select('id').eq('owner_user_id', userId).maybeSingle()
  if (corp?.id) return true
  const { data: link } = await sb.from('business_account_links').select('user_id').eq('user_id', userId).maybeSingle()
  return Boolean(link?.user_id)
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
    const authHeader = req.headers.get('Authorization') || ''

    const sb = createClient(supabaseUrl, serviceRoleKey)
    const jwt = authHeader.replace(/^Bearer\s+/i, '')
    const { data: userData, error: userErr } = await sb.auth.getUser(jwt)
    if (userErr || !userData?.user) {
      return json({ error: 'Não autenticado.' }, 401)
    }

    const caller = userData.user
    const { data: roles } = await sb
      .from('user_roles')
      .select('role')
      .eq('user_id', caller.id)

    const isAdmin = Array.isArray(roles) && roles.some((r: any) => r.role === 'admin')
    const body = await req.json()
    const action = String(body.action || '')

    // --- Ação permitida à própria Empresa Contratante (no portal novaes-parceiros) OU ao Admin:
    // Cadastrar / vincular funcionário diretamente com trava rígida de max_seats!
    if (action === 'corp_add_employee') {
      const targetCompanyId = body.company_id ? String(body.company_id) : ''
      let compQuery = sb.from('corporate_accounts').select('*')
      compQuery = isAdmin && targetCompanyId
        ? compQuery.eq('id', targetCompanyId)
        : compQuery.eq('owner_user_id', caller.id)

      const { data: comp } = await compQuery.maybeSingle()
      if (!comp) return json({ error: 'Conta empresarial não encontrada.' }, 404)

      if (!isAdmin && comp.owner_user_id !== caller.id) {
        return json({ error: 'Sem permissão para gerenciar esta empresa.' }, 403)
      }
      if (comp.status !== 'active' || (comp.current_period_end && new Date(comp.current_period_end).getTime() <= Date.now())) {
        return json({ error: 'O plano desta empresa está pausado ou vencido.' }, 400)
      }
      const feats = comp.features || {}
      if (!isAdmin && feats.can_manage_employees === false) {
        return json({ error: 'A adição manual de funcionários está desativada para esta conta.' }, 403)
      }

      const { count: usedSeats } = await sb
        .from('corporate_members')
        .select('id', { count: 'exact', head: true })
        .eq('company_id', comp.id)
        .eq('status', 'active')

      const currentUsed = usedSeats || 0
      if (currentUsed >= comp.max_seats) {
        return json({
          error: `Limite máximo de ${comp.max_seats} funcionários atingido (${currentUsed}/${comp.max_seats}). Solicite à NovaesWeb o aumento de vagas do seu plano.`
        }, 400)
      }

      const empEmail = String(body.email || '').trim().toLowerCase()
      const empName = String(body.full_name || '').trim() || empEmail.split('@')[0]
      const empPass = String(body.password || '')
      if (!empEmail || !empEmail.includes('@')) {
        return json({ error: 'Informe um e-mail válido do funcionário.' }, 400)
      }

      // Localiza ou cria a conta do funcionário no site de clientes
      let empUid = ''
      let createdNewUser = false
      const { data: exProf } = await sb.from('profiles').select('id').ilike('email', empEmail).limit(1).maybeSingle()
      if (exProf?.id) {
        empUid = exProf.id
      } else {
        const hit = await findAuthUserByEmail(sb, empEmail)
        if (hit?.id) {
          empUid = hit.id
        } else {
          if (empPass.length < 6) {
            return json({ error: 'Este funcionário ainda não tem conta no app. Defina uma senha inicial (mínimo 6 caracteres) para já criar o acesso dele.' }, 400)
          }
          const { data: created, error: crErr } = await sb.auth.admin.createUser({
            email: empEmail,
            password: empPass,
            email_confirm: true,
            user_metadata: { full_name: empName }
          })
          if (crErr) return json({ error: crErr.message }, 400)
          empUid = created.user.id
          createdNewUser = true
        }
        await sb.from('profiles').upsert({ id: empUid, full_name: empName, email: empEmail })
      }

      if (empUid === comp.owner_user_id) {
        return json({ error: 'Este e-mail já é o responsável titular da conta empresarial.' }, 400)
      }

      const { data: alreadyActive } = await sb
        .from('corporate_members')
        .select('id, company_id')
        .eq('user_id', empUid)
        .eq('status', 'active')
        .maybeSingle()

      if (alreadyActive) {
        return json({ error: 'Este funcionário já está ativo em um plano empresarial.' }, 400)
      }

      // Reconfere o limite de vagas imediatamente antes de inserir
      const { count: recheckUsed } = await sb
        .from('corporate_members')
        .select('id', { count: 'exact', head: true })
        .eq('company_id', comp.id)
        .eq('status', 'active')

      if ((recheckUsed || 0) >= comp.max_seats) {
        return json({ error: `Limite de ${comp.max_seats} funcionários atingido.` }, 400)
      }

      const { error: insErr } = await sb.from('corporate_members').insert({
        company_id: comp.id,
        user_id: empUid,
        joined_code: comp.access_code,
        status: 'active'
      })
      if (insErr) {
        const msg = String(insErr.message || '')
        if (/limite de vagas/i.test(msg)) return json({ error: `Limite de ${comp.max_seats} funcionários atingido.` }, 400)
        return json({ error: 'Não foi possível vincular funcionário: ' + insErr.message }, 400)
      }

      return json({
        ok: true,
        created_new_user: createdNewUser,
        seats_used: (recheckUsed || 0) + 1,
        max_seats: comp.max_seats,
        employee: { user_id: empUid, full_name: empName, email: empEmail }
      })
    }

    // --- Daqui em diante: exclusivo para ADMIN ---
    if (!isAdmin) {
      return json({ error: 'Apenas administradores podem gerenciar acessos.' }, 403)
    }

    if (action === 'list') {
      // Garante que qualquer empresa existente em corporate_accounts também tenha role = 'business'
      const { data: preCorps } = await sb.from('corporate_accounts').select('owner_user_id')
      if (Array.isArray(preCorps) && preCorps.length) {
        for (const row of preCorps) {
          if (row?.owner_user_id) {
            await sb.from('user_roles').upsert({ user_id: row.owner_user_id, role: 'business' }, { onConflict: 'user_id,role' })
          }
        }
      }

      const { data: bizRoles, error } = await sb
        .from('user_roles')
        .select('user_id, profiles(id, full_name, email, created_at)')
        .eq('role', 'business')
      if (error) return json({ error: 'Falha ao listar acessos: ' + error.message }, 400)

      const [{ data: meta }, { data: corps }, { data: corpMembers }] = await Promise.all([
        sb.from('business_account_links').select('user_id, store_name, active'),
        sb.from('corporate_accounts').select('*'),
        sb.from('corporate_members').select('company_id').eq('status', 'active')
      ])

      const metaMap = new Map((meta || []).map((m: any) => [m.user_id, m]))
      const corpMap = new Map((corps || []).map((c: any) => [c.owner_user_id, c]))
      const countByComp = new Map<string, number>()
      for (const cm of (corpMembers || [])) {
        countByComp.set(cm.company_id, (countByComp.get(cm.company_id) || 0) + 1)
      }

      const list = (bizRoles || []).map((r: any) => {
        const link = metaMap.get(r.user_id)
        const corp = corpMap.get(r.user_id)
        const isCorporate = !!corp && !link?.store_name
        return {
          user_id: r.user_id,
          full_name: r.profiles?.full_name || '',
          email: r.profiles?.email || '',
          account_type: isCorporate ? 'corporate' : (corp && link?.store_name ? 'both' : 'merchant'),
          store_name: link?.store_name || '',
          active: isCorporate ? corp.status === 'active' : (link?.active ?? true),
          company_id: corp?.id || null,
          company_name: corp?.company_name || '',
          max_seats: corp?.max_seats || 0,
          seats_used: corp ? (countByComp.get(corp.id) || 0) : 0,
          access_code: corp?.access_code || '',
          corp_status: corp?.status || '',
          current_period_end: corp?.current_period_end || null,
          features: corp?.features || null,
          created_at: r.profiles?.created_at || null
        }
      })
      return json({ accounts: list })
    }

    if (action === 'create') {
      const accountType = body.account_type === 'corporate' ? 'corporate' : 'merchant'
      const email = String(body.email || '').trim().toLowerCase()
      const password = String(body.password || '')
      const sendInvite = Boolean(body.send_invite)
      const redirectTo = String(body.redirect_to || '') || 'https://novaes-parceiros.vercel.app/#nova-senha'
      const fullName = String(body.full_name || '').trim() || email.split('@')[0]
      const storeName = String(body.store_name || '').trim()
      const companyName = String(body.company_name || '').trim()
      const maxSeats = Math.max(1, Math.min(5000, Math.round(Number(body.max_seats) || 30)))
      const days = body.days !== undefined ? Math.round(Number(body.days)) : 30
      const features = body.features && typeof body.features === 'object'
        ? body.features
        : { can_manage_employees: true, can_rotate_code: true, can_view_plan: true }

      if (!email) return json({ error: 'Informe um e-mail válido.' }, 400)
      if (accountType === 'corporate' && companyName.length < 2) {
        return json({ error: 'Informe o nome da empresa contratante.' }, 400)
      }

      // Verifica se já existe conta com este e-mail (em profiles OU auth.users)
      let uid = ''
      const { data: exProf } = await sb.from('profiles').select('id').ilike('email', email).limit(1).maybeSingle()
      const authHit = exProf?.id ? null : await findAuthUserByEmail(sb, email)
      if (exProf?.id || authHit?.id) {
        uid = exProf?.id || authHit.id
        if (!sendInvite && password.length >= 6) {
          const { error: upErr } = await sb.auth.admin.updateUserById(uid, { password, email_confirm: true })
          if (upErr) return json({ error: upErr.message }, 400)
        } else if (sendInvite) {
          await sb.auth.resetPasswordForEmail(email, { redirectTo }).catch(() => {})
        }
      } else {
        if (!sendInvite && password.length < 6) {
          return json({ error: 'Defina uma senha com no mínimo 6 caracteres ou marque para enviar convite por e-mail.' }, 400)
        }
        if (sendInvite) {
          const { data: invited, error: invErr } = await sb.auth.admin.inviteUserByEmail(email, {
            redirectTo,
            data: { full_name: fullName, account_type: accountType, store_name: accountType === 'merchant' ? storeName : '' }
          })
          if (invErr) return json({ error: invErr.message }, 400)
          uid = invited.user.id
        } else {
          const { data: created, error: createErr } = await sb.auth.admin.createUser({
            email,
            password,
            email_confirm: true,
            user_metadata: { full_name: fullName, account_type: accountType, store_name: accountType === 'merchant' ? storeName : '' }
          })
          if (createErr) return json({ error: createErr.message }, 400)
          uid = created.user.id
        }
      }

      const { error: profErr } = await sb.from('profiles').upsert({ id: uid, full_name: fullName, email }, { onConflict: 'id' })
      if (profErr) return json({ error: 'Não foi possível salvar o perfil: ' + profErr.message }, 400)

      const { error: roleErr } = await sb.from('user_roles').upsert({ user_id: uid, role: 'business' }, { onConflict: 'user_id,role' })
      if (roleErr) return json({ error: 'Não foi possível atribuir acesso ao portal: ' + roleErr.message }, 400)

      if (accountType === 'corporate') {
        // Garante que NÃO tenha vínculo de loja se for criado apenas como Empresarial
        await sb.from('business_account_links').delete().eq('user_id', uid)

        const { data: exCorp } = await sb.from('corporate_accounts').select('id, access_code').eq('owner_user_id', uid).maybeSingle()
        let accessCode = exCorp?.access_code || ''
        if (!accessCode) {
          const { data: genCode } = await sb.rpc('generate_unique_company_code')
          accessCode = genCode || ('EMP-' + crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase())
        }
        const periodEnd = days <= 0
          ? new Date(Date.now() + 365 * 50 * 86400000).toISOString()
          : new Date(Date.now() + days * 86400000).toISOString()

        const desiredPlan = maxSeats <= 10 ? 'corporate_10' : maxSeats <= 30 ? 'corporate_30' : 'corporate_100'
        const { data: planRow } = await sb.from('plans').select('code').eq('code', desiredPlan).maybeSingle()

        const { data: savedCorp, error: corpErr } = await sb.from('corporate_accounts').upsert({
          ...(exCorp?.id ? { id: exCorp.id } : {}),
          company_name: companyName,
          owner_user_id: uid,
          plan_code: planRow?.code || null,
          max_seats: maxSeats,
          access_code: accessCode,
          status: 'active',
          current_period_end: periodEnd,
          features,
          updated_at: new Date().toISOString()
        }, { onConflict: 'owner_user_id' }).select().single()

        if (corpErr) return json({ error: 'Falha ao criar conta empresarial: ' + corpErr.message }, 400)

        return json({
          ok: true,
          account_type: 'corporate',
          user_id: uid,
          email,
          company: savedCorp,
          invited: sendInvite
        })
      }

      await sb.from('business_account_links').upsert({
        user_id: uid,
        store_name: storeName,
        active: true
      })
      return json({ ok: true, account_type: 'merchant', user_id: uid, email, store_name: storeName, invited: sendInvite })
    }

    if (action === 'send_reset') {
      const email = String(body.email || '').trim().toLowerCase()
      const redirectTo = String(body.redirect_to || '') || 'https://novaes-parceiros.vercel.app/#nova-senha'
      if (!email) return json({ error: 'Informe o e-mail.' }, 400)
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo })
      if (error) return json({ error: error.message }, 400)
      return json({ ok: true, email })
    }

    if (action === 'update_password') {
      const userId = String(body.user_id || '')
      const password = String(body.password || '')
      if (!userId || password.length < 6) {
        return json({ error: 'ID inválido ou senha com menos de 6 caracteres.' }, 400)
      }
      if (!(await isBusinessTarget(sb, userId))) {
        return json({ error: 'Este usuário não é lojista nem responsável empresarial.' }, 400)
      }
      const { error } = await sb.auth.admin.updateUserById(userId, { password })
      if (error) return json({ error: error.message }, 400)
      return json({ ok: true })
    }

    if (action === 'delete') {
      const userId = String(body.user_id || '')
      if (!userId) return json({ error: 'ID inválido.' }, 400)
      if (!(await isBusinessTarget(sb, userId))) {
        return json({ error: 'Este usuário não é lojista nem responsável empresarial.' }, 400)
      }
      await sb.from('corporate_accounts').delete().eq('owner_user_id', userId)
      await sb.from('user_roles').delete().eq('user_id', userId).eq('role', 'business')
      await sb.from('business_account_links').delete().eq('user_id', userId)
      const { error } = await sb.auth.admin.deleteUser(userId)
      if (error) return json({ error: error.message }, 400)
      return json({ ok: true })
    }

    return json({ error: 'Ação desconhecida.' }, 400)
  } catch (err: any) {
    return json({ error: err?.message || 'Erro interno.' }, 500)
  }
})
