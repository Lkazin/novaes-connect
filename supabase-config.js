// Configuração pública do Supabase (Novaes Connect)
// Somente URL do projeto e chave publicável (anon/publishable) devem ficar no frontend.
// NUNCA coloque a service_role key ou senha do Postgres aqui.
window.NOVAES_SUPABASE_CONFIG = {
  url: 'https://dlwmieuyezqnwdqvajrb.supabase.co',
  anonKey: 'sb_publishable_Xn0Qw_MCQ6vt0CV7Q1UIfw_242EcdWu',
  vapidPublicKey: 'BBgHb7SMYsbUZk-VgxmrCdX5Rl7zTqgPoZyMl0oO0miL_Ch084V__5CaxRjzRRR_hBsrgAL2AwljPrBeHIeVieE'
}

const supabaseAdapter = (() => {
  const cfg = window.NOVAES_SUPABASE_CONFIG
  const sessionKey = 'novaes.sbSession'
  const isConfigured = () => Boolean(cfg && cfg.url && cfg.anonKey)
  const baseUrl = () => cfg.url.replace(/\/$/, '')

  function getAuthSession() {
    try {
      const fromLocal = localStorage.getItem(sessionKey)
      if (fromLocal) return JSON.parse(fromLocal) || null
      // Migra sessão antiga salva em sessionStorage para não deslogar ninguém
      const fromOld = sessionStorage.getItem(sessionKey)
      if (fromOld) {
        localStorage.setItem(sessionKey, fromOld)
        sessionStorage.removeItem(sessionKey)
        return JSON.parse(fromOld) || null
      }
      return null
    } catch { return null }
  }
  function setAuthSession(data) {
    try {
      sessionStorage.removeItem(sessionKey)
      if (data) {
        const copy = { ...data }
        if (!copy.expires_at && copy.expires_in) {
          copy.expires_at = Math.floor(Date.now() / 1000) + Number(copy.expires_in)
        }
        localStorage.setItem(sessionKey, JSON.stringify(copy))
      } else {
        localStorage.removeItem(sessionKey)
      }
    } catch {}
  }

  let refreshingPromise = null
  async function refreshSession() {
    if (refreshingPromise) return refreshingPromise
    const auth = getAuthSession()
    if (!auth?.refresh_token) return null
    refreshingPromise = (async () => {
      try {
        const res = await fetch(`${baseUrl()}/auth/v1/token?grant_type=refresh_token`, {
          method: 'POST',
          headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: auth.refresh_token })
        })
        if (!res.ok) {
          if (res.status === 400 || res.status === 401) setAuthSession(null)
          return null
        }
        const data = await res.json()
        if (data?.access_token) {
          setAuthSession(data)
          return data
        }
        return null
      } catch {
        return null
      } finally {
        refreshingPromise = null
      }
    })()
    return refreshingPromise
  }

  // Renova o token em segundo plano ao abrir a página se estiver vencido ou perto de vencer
  const _bootAuth = getAuthSession()
  if (_bootAuth?.refresh_token && (!_bootAuth.expires_at || _bootAuth.expires_at - Math.floor(Date.now() / 1000) < 180)) {
    refreshSession()
  }

  function publicRequestError(raw, status) {
    const text = String(raw || '').trim()
    const lower = text.toLowerCase()
    if (/invalid login|invalid credentials|invalid_grant|user not found|email not found|invalid email or password/.test(lower)) {
      return 'E-mail ou senha inválidos.'
    }
    if (/email not confirmed|not confirmed/.test(lower)) return 'Confirme seu e-mail antes de entrar.'
    if (/too many|rate limit|over_request/.test(lower) || status === 429) {
      return 'Muitas tentativas. Espere um pouco e tente de novo.'
    }
    if (/jwt|session expired|not authenticated|invalid claim|refresh token/.test(lower)) {
      return 'Sua sessão expirou. Entre de novo.'
    }
    if (/password/.test(lower) && /least|weak|short|characters/.test(lower)) {
      return 'Use pelo menos 8 caracteres, com letra e número.'
    }
    if (/already registered|already exists|user already/.test(lower)) {
      return 'Não foi possível criar a conta. Se você já tem cadastro, entre ou recupere a senha.'
    }
    if (!text || /supabase|user_roles|authentication|postgres|pgrst|relation |permission denied|invalid api key|apikey|jwt/i.test(text)) {
      return 'Não foi possível concluir agora. Tente de novo.'
    }
    return text
  }

  function buildHeaders(extra = {}, useUserToken = true) {
    const auth = useUserToken ? getAuthSession() : null
    const headers = {
      apikey: cfg.anonKey,
      'Content-Type': 'application/json',
      ...extra
    }
    if (auth?.access_token) headers.Authorization = `Bearer ${auth.access_token}`
    return headers
  }

  async function request(path, options = {}, _retried = false) {
    if (!isConfigured()) throw new Error('Serviço indisponível agora.')
    const useUserToken = options.useUserToken !== false
    if (useUserToken && !_retried) {
      const a = getAuthSession()
      if (a?.refresh_token && a.expires_at && a.expires_at - Math.floor(Date.now() / 1000) < 30) {
        await refreshSession()
      }
    }
    const res = await fetch(`${baseUrl()}${path}`, {
      ...options,
      headers: buildHeaders(options.headers || {}, useUserToken)
    })
    if (res.status === 401 && useUserToken && !_retried && getAuthSession()?.refresh_token) {
      const refreshed = await refreshSession()
      if (refreshed?.access_token) return request(path, options, true)
    }
    const text = await res.text()
    let data = null
    try { data = text ? JSON.parse(text) : null } catch { data = text }
    if (!res.ok) {
      const raw = String((data && (data.msg || data.message || data.error_description || data.error || data.hint)) || '')
      throw new Error(publicRequestError(raw, res.status))
    }
    return data
  }

  async function signIn(email, password) {
    const data = await request('/auth/v1/token?grant_type=password', {
      method: 'POST',
      useUserToken: false,
      body: JSON.stringify({ email, password })
    })
    setAuthSession(data)
    return data
  }

  async function signUp(email, password, metadata = {}) {
    const data = await request('/auth/v1/signup', {
      method: 'POST',
      useUserToken: false,
      body: JSON.stringify({ email, password, data: metadata })
    })
    if (data?.access_token) setAuthSession(data)
    return data
  }

  async function signOut(scope = 'global') {
    const auth = getAuthSession()
    if (auth?.access_token) {
      try {
        await request(`/auth/v1/logout?scope=${encodeURIComponent(scope)}`, { method: 'POST' })
      } catch {}
    }
    setAuthSession(null)
  }

  async function getUserRoles(userId) {
    if (!userId) return []
    const rows = await request(`/rest/v1/user_roles?select=role&user_id=eq.${encodeURIComponent(userId)}`)
    return Array.isArray(rows) ? rows.map(r => r.role) : []
  }

  async function insertLead(lead) {
    return request('/rest/v1/business_leads', {
      method: 'POST',
      useUserToken: false,
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        business_name: lead.businessName,
        category: lead.category,
        city: lead.city,
        neighborhood: lead.neighborhood,
        street: lead.street,
        number: lead.number,
        reference: lead.reference,
        owner_name: lead.ownerName,
        whatsapp: lead.whatsapp,
        email: lead.email || null,
        social: lead.social || null,
        benefit_idea: lead.benefitIdea || null,
        occasions: Array.isArray(lead.occasions) ? lead.occasions : [],
        notes: lead.notes || null,
        status: 'new'
      })
    })
  }

  async function insertFeedback(fb) {
    return request('/rest/v1/merchant_feedback', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        topic: fb.topic,
        rating: fb.rating,
        message: fb.message,
        status: 'new'
      })
    })
  }

  async function listLeads() {
    const auth = getAuthSession()
    if (!auth?.access_token) throw new Error('Faça login no Admin para listar leads.')
    const roles = await getUserRoles(auth.user?.id)
    if (!roles.includes('admin')) throw new Error('Acesso restrito ao Admin.')
    return request('/rest/v1/business_leads?select=*&order=created_at.desc')
  }

  async function listFeedbacks() {
    const auth = getAuthSession()
    if (!auth?.access_token) throw new Error('Faça login no Admin para listar feedbacks.')
    const roles = await getUserRoles(auth.user?.id)
    if (!roles.includes('admin')) throw new Error('Acesso restrito ao Admin.')
    return request('/rest/v1/merchant_feedback?select=*&order=created_at.desc')
  }

  async function getPublicBootstrap() {
    const [plans, settings] = await Promise.all([
      request('/rest/v1/plans?select=code,name,price_cents,interval,active', { useUserToken: false }),
      request('/rest/v1/platform_settings?select=*&id=eq.1', { useUserToken: false })
    ])
    return {
      plans: Array.isArray(plans) ? plans : [],
      settings: Array.isArray(settings) ? settings[0] : settings
    }
  }

  async function getPublicCatalog() {
    const [businesses, offersRows, citiesRows, categoriesRows] = await Promise.all([
      request('/rest/v1/businesses?select=id,name,neighborhood,address,description,photo_url,open_hour,close_hour,status,occasions,city_id,category_id&status=eq.active', { useUserToken: false }),
      request('/rest/v1/offers?select=id,business_id,discount,terms,products,rule,min_amount_cents,first_purchase,photo_url,active,expires_at,usage_limit,allowed_days,allowed_start,allowed_end,allow_group&active=eq.true', { useUserToken: false }),
      request('/rest/v1/cities?select=id,name,state,active&active=eq.true', { useUserToken: false }),
      request('/rest/v1/categories?select=id,name,active&active=eq.true', { useUserToken: false })
    ])
    return {
      businesses: Array.isArray(businesses) ? businesses : [],
      offers: Array.isArray(offersRows) ? offersRows : [],
      cities: Array.isArray(citiesRows) ? citiesRows : [],
      categories: Array.isArray(categoriesRows) ? categoriesRows : []
    }
  }

  async function listMyFavorites() {
    const uid = getAuthSession()?.user?.id
    if (!uid) return []
    const rows = await request(`/rest/v1/member_favorites?select=offer_id&user_id=eq.${encodeURIComponent(uid)}`)
    return Array.isArray(rows) ? rows.map(row => row.offer_id) : []
  }

  async function replaceMyFavorites(offerIds) {
    const uid = getAuthSession()?.user?.id
    if (!uid) return false
    await request(`/rest/v1/member_favorites?user_id=eq.${encodeURIComponent(uid)}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' }
    })
    const unique = [...new Set((offerIds || []).filter(Boolean))]
    if (!unique.length) return true
    await request('/rest/v1/member_favorites', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(unique.map(offer_id => ({ user_id: uid, offer_id })))
    })
    return true
  }

  async function saveMyUsage(usage) {
    const uid = getAuthSession()?.user?.id
    if (!uid) return false
    await request('/rest/v1/member_usage_stats', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        user_id: uid,
        searches: Number(usage?.searches) || 0,
        store_views: Number(usage?.storeViews) || 0,
        favorites: Number(usage?.favorites) || 0,
        qr_opens: Number(usage?.qrOpens) || 0,
        updated_at: new Date().toISOString()
      })
    })
    return true
  }

  async function updatePlanPrice(code, priceCents) {
    return request(`/rest/v1/plans?code=eq.${encodeURIComponent(code)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ price_cents: Math.round(priceCents) })
    })
  }

  async function updatePlatformSettings(patch) {
    return request('/rest/v1/platform_settings?id=eq.1', {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(patch)
    })
  }

  async function updateLeadStatus(id, status) {
    return request(`/rest/v1/business_leads?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status })
    })
  }

  async function deleteLead(id) {
    return request(`/rest/v1/business_leads?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' })
  }

  async function updateFeedback(id, patch) {
    return request(`/rest/v1/merchant_feedback?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(patch)
    })
  }

  async function deleteFeedback(id) {
    return request(`/rest/v1/merchant_feedback?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' })
  }

  async function grantBusinessAccess(email) {
    return request('/rest/v1/rpc/grant_business_access', {
      method: 'POST',
      body: JSON.stringify({ target_email: email })
    })
  }

  // Edge Function segura: admin-manage-merchant (usa service_role APENAS no servidor do Supabase)
  async function manageMerchant(payload) {
    return request('/functions/v1/admin-manage-merchant', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
  }

  const recoveryKey = 'novaes.recoveryToken'
  const recoveryTypeKey = 'novaes.recoveryType'
  function getRecoveryToken() {
    try { return sessionStorage.getItem(recoveryKey) || '' } catch { return '' }
  }
  function getRecoveryType() {
    try { return sessionStorage.getItem(recoveryTypeKey) || '' } catch { return '' }
  }
  function clearRecoveryToken() {
    try {
      sessionStorage.removeItem(recoveryKey)
      sessionStorage.removeItem(recoveryTypeKey)
    } catch {}
  }
  function captureRecoveryFromHash() {
    const hash = location.hash || ''
    if (!hash.includes('access_token=')) return false
    const clean = hash.replace(/^#/, '')
    const params = new URLSearchParams(clean)
    const token = params.get('access_token')
    const type = (params.get('type') || '').toLowerCase()
    if (token && ['recovery', 'invite', 'magiclink'].includes(type)) {
      try {
        sessionStorage.setItem(recoveryKey, token)
        sessionStorage.setItem(recoveryTypeKey, type)
      } catch {}
      history.replaceState(null, '', '#nova-senha')
      return true
    }
    return false
  }

  function signInWithGoogle(redirectTo) {
    if (!isConfigured()) throw new Error('Supabase não configurado.')
    // NUNCA colocar #hash no redirect_to: senão o Supabase devolve #perfil#access_token=... e quebra a leitura!
    const target = redirectTo || `${location.origin}/`
    const url = `${baseUrl()}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(target)}`
    location.href = url
  }

  function extractOAuthParams() {
    const rawHash = location.hash || ''
    const rawSearch = location.search || ''
    const out = new URLSearchParams()
    // Junta querystring e todos os segmentos separados por '#' (tolera #perfil#access_token=...)
    const sources = [rawSearch.replace(/^\?/, '')]
    rawHash.split('#').forEach(part => { if (part && part.includes('=')) sources.push(part) })
    for (const s of sources) {
      const p = new URLSearchParams(s)
      for (const [k, v] of p.entries()) {
        if (!out.has(k)) out.set(k, v)
      }
    }
    return out
  }

  async function captureOAuthFromHash() {
    const params = extractOAuthParams()
    const oauthErr = params.get('error_description') || params.get('error')
    if (oauthErr) {
      history.replaceState(null, '', '#login')
      return { error: decodeURIComponent(String(oauthErr).replace(/\+/g, ' ')) }
    }
    const access_token = params.get('access_token')
    const refresh_token = params.get('refresh_token') || ''
    const expires_in = Number(params.get('expires_in') || 3600)
    const type = (params.get('type') || '').toLowerCase()
    if (!access_token || ['recovery', 'invite', 'magiclink'].includes(type)) return false
    try {
      const res = await fetch(`${baseUrl()}/auth/v1/user`, {
        headers: { apikey: cfg.anonKey, Authorization: `Bearer ${access_token}` }
      })
      if (!res.ok) return { error: 'Não foi possível validar sua conta Google. Tente novamente.' }
      const user = await res.json()
      const expires_at = Math.floor(Date.now() / 1000) + expires_in
      setAuthSession({ access_token, refresh_token, expires_in, expires_at, user })
      history.replaceState(null, '', '#perfil')
      return { user }
    } catch {
      return { error: 'Falha de conexão ao finalizar login com Google.' }
    }
  }

  async function sendPasswordReset(email, redirectTo) {
    const target = redirectTo || `${location.origin}/#nova-senha`
    return request(`/auth/v1/recover?redirect_to=${encodeURIComponent(target)}`, {
      method: 'POST',
      useUserToken: false,
      body: JSON.stringify({ email })
    })
  }

  async function updateOwnPassword(password) {
    const token = getRecoveryToken() || getAuthSession()?.access_token
    if (!token) throw new Error('Link de recuperação expirado ou inválido. Solicite um novo e-mail.')
    const res = await request('/auth/v1/user', {
      method: 'PUT',
      useUserToken: false,
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ password })
    })
    // Encerra todas as sessões antigas após troca de senha
    try {
      await request('/auth/v1/logout?scope=global', {
        method: 'POST',
        useUserToken: false,
        headers: { Authorization: `Bearer ${token}` }
      })
    } catch {}
    clearRecoveryToken()
    setAuthSession(null)
    return res
  }

  async function acceptPartnerRules(userId, storeName, version = '1.0') {
    return request('/rest/v1/partner_rule_acceptances', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ user_id: userId, store_name: storeName, version })
    })
  }

  async function listRuleAcceptances() {
    return request('/rest/v1/partner_rule_acceptances?select=user_id,store_name,version,accepted_at')
  }

  async function hasAcceptedPartnerRules(userId, version = '1.0') {
    if (!userId) return false
    const rows = await request(`/rest/v1/partner_rule_acceptances?select=version&user_id=eq.${encodeURIComponent(userId)}&version=eq.${encodeURIComponent(version)}&limit=1`)
    return Array.isArray(rows) && rows.length > 0
  }

  async function getMyBusinessLink(userId) {
    if (!userId) return null
    const rows = await request(`/rest/v1/business_account_links?select=store_name,active&user_id=eq.${encodeURIComponent(userId)}&limit=1`)
    return Array.isArray(rows) ? rows[0] || null : null
  }

  function getDeviceId() {
    const key = 'novaes.deviceId'
    try {
      let id = localStorage.getItem(key)
      if (!id) {
        id = (crypto.randomUUID ? crypto.randomUUID() : 'dev-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10))
        localStorage.setItem(key, id)
      }
      return id
    } catch { return '' }
  }

  async function checkFreeCouponEligibility(phone) {
    return request('/rest/v1/rpc/check_free_coupon_eligibility', {
      method: 'POST',
      body: JSON.stringify({ target_phone: phone || '', target_device: getDeviceId() })
    })
  }

  // --- LGPD: prova de aceite, auditoria/acesso (6 meses) e solicitações (15 dias) ---
  async function recordTermsAcceptance(userId, docTypes = ['terms', 'privacy', 'age_18_plus'], version = '1.1') {
    if (!userId) return null
    const ua = (navigator.userAgent || '').slice(0, 240)
    const rows = docTypes.map(doc_type => ({ user_id: userId, doc_type, doc_version: version, user_agent: ua }))
    return request('/rest/v1/terms_acceptances', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify(rows)
    })
  }

  async function logAccessEvent(event, targetType = '', targetId = '', metadata = {}) {
    if (!getAuthSession()?.access_token) return null
    return request('/rest/v1/rpc/log_access_event', {
      method: 'POST',
      body: JSON.stringify({
        p_event: event,
        p_target_type: targetType,
        p_target_id: String(targetId || ''),
        p_metadata: metadata || {}
      })
    }).catch(() => null)
  }

  async function createPrivacyRequest({ userId, email, requestType, details }) {
    return request('/rest/v1/privacy_requests', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        user_id: userId,
        email,
        request_type: requestType,
        details: (details || '').trim()
      })
    })
  }

  async function listMyPrivacyRequests(userId) {
    if (!userId) return []
    return request(`/rest/v1/privacy_requests?select=id,protocol,request_type,status,due_at,admin_response,created_at&user_id=eq.${encodeURIComponent(userId)}&order=created_at.desc&limit=20`)
  }

  async function listAllPrivacyRequests() {
    return request('/rest/v1/privacy_requests?select=*&order=created_at.desc&limit=100')
  }

  async function fetchPushBroadcasts(limit = 20) {
    try {
      const rows = await request(`/rest/v1/push_broadcasts?select=id,title,body,target_url,kind,created_at&order=created_at.desc&limit=${limit}`)
      return Array.isArray(rows) ? rows : []
    } catch {
      return []
    }
  }

  async function verifyOwnPassword(email, password) {
    const cleanEmail = String(email || '').trim().toLowerCase()
    const pwd = String(password || '')
    if (!cleanEmail || !pwd) return false
    const res = await fetch(`${baseUrl()}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cleanEmail, password: pwd })
    })
    return res.ok
  }

  async function registerPushSubscription({ endpoint, p256dh, auth, userAgent, city = '', neighborhood = '' }) {
    return request('/rest/v1/rpc/register_push_subscription', {
      method: 'POST',
      body: JSON.stringify({
        p_endpoint: endpoint,
        p_p256dh: p256dh,
        p_auth: auth,
        p_user_agent: String(userAgent || '').slice(0, 240),
        p_city: String(city || '').slice(0, 100),
        p_neighborhood: String(neighborhood || '').slice(0, 80)
      })
    })
  }

  async function checkPushStatus() {
    const auth = getAuthSession()
    if (!isConfigured() || !auth?.access_token) return null
    const res = await fetch(`${baseUrl()}/functions/v1/send-push`, {
      method: 'POST',
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${auth.access_token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ action: 'status' })
    })
    const data = await res.json().catch(() => null)
    return res.ok ? data : null
  }

  async function sendAdminPush({ title, body, target_url = '#avisos', kind = 'offers', city = '', neighborhood = '', event_type = 'manual' }) {
    const auth = getAuthSession()
    if (!isConfigured() || !auth?.access_token) throw new Error('Faça login no Admin para enviar avisos.')
    const res = await fetch(`${baseUrl()}/functions/v1/send-push`, {
      method: 'POST',
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${auth.access_token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ title, body, target_url, kind, city, neighborhood, event_type })
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || 'Falha ao enviar aviso.')
    return data
  }

  // --- Sistema real de Indicação de Amigos ---
  async function getReferralSettings() {
    try {
      return await request('/rest/v1/rpc/get_referral_settings', { method: 'POST', body: '{}' })
    } catch { return null }
  }

  async function getMyReferralDashboard() {
    return request('/rest/v1/rpc/get_my_referral_dashboard', { method: 'POST', body: '{}' })
  }

  async function applyReferralCode(code) {
    return request('/rest/v1/rpc/apply_referral_code', {
      method: 'POST',
      body: JSON.stringify({ p_code: String(code || '').trim().toUpperCase() })
    })
  }

  async function getAdminReferralsOverview() {
    return request('/rest/v1/rpc/get_admin_referrals_overview', { method: 'POST', body: '{}' })
  }

  async function adminUpdateReferralSettings({ enabled, goal_count, reward_days, reward_label }) {
    return request('/rest/v1/rpc/admin_update_referral_settings', {
      method: 'POST',
      body: JSON.stringify({
        p_enabled: !!enabled,
        p_goal_count: Number(goal_count) || 8,
        p_reward_days: Number(reward_days) || 30,
        p_reward_label: String(reward_label || '1 mês grátis').trim()
      })
    })
  }

  async function adminUpdateReferralStatus(id, status) {
    return request('/rest/v1/rpc/admin_update_referral_status', {
      method: 'POST',
      body: JSON.stringify({ p_id: id, p_status: status })
    })
  }

  // --- Plano Empresarial (Benefício Corporativo / RH) ---
  async function getPublicCorporateCatalog() {
    try {
      return await request('/rest/v1/rpc/get_public_corporate_catalog', {
        method: 'POST',
        useUserToken: false,
        body: '{}'
      })
    } catch { return null }
  }

  async function getMyCorporateDashboard() {
    return request('/rest/v1/rpc/get_my_corporate_dashboard', { method: 'POST', body: '{}' })
  }

  async function rotateCompanyAccessCode(companyId = null) {
    return request('/rest/v1/rpc/rotate_company_access_code', {
      method: 'POST',
      body: JSON.stringify({ p_company_id: companyId || null })
    })
  }

  async function removeCompanyEmployee(memberId) {
    return request('/rest/v1/rpc/remove_company_employee', {
      method: 'POST',
      body: JSON.stringify({ p_member_id: memberId })
    })
  }

  async function joinCompanyWithCode(companyId, code) {
    return request('/rest/v1/rpc/join_company_with_code', {
      method: 'POST',
      body: JSON.stringify({
        p_company_id: companyId || null,
        p_code: String(code || '').trim().toUpperCase()
      })
    })
  }

  async function getMyCommercialOffer() {
    try {
      const auth = getAuthSession()
      return await request('/rest/v1/rpc/get_my_commercial_offer', {
        method: 'POST',
        useUserToken: !!auth?.access_token,
        body: '{}'
      })
    } catch { return null }
  }

  async function getOrCreateFamilyInvite() {
    return request('/rest/v1/rpc/get_or_create_family_invite', { method: 'POST', body: '{}' })
  }

  async function joinFamilyWithCode(code) {
    return request('/rest/v1/rpc/join_family_with_code', {
      method: 'POST',
      body: JSON.stringify({ p_code: String(code || '').trim().toUpperCase() })
    })
  }

  async function getAdminCorporateOverview() {
    return request('/rest/v1/rpc/get_admin_corporate_overview', { method: 'POST', body: '{}' })
  }

  async function adminUpdateCorporateSettings({ show_plans_on_site, allow_employee_signup }) {
    return request('/rest/v1/rpc/admin_update_corporate_settings', {
      method: 'POST',
      body: JSON.stringify({
        p_show_plans_on_site: !!show_plans_on_site,
        p_allow_employee_signup: !!allow_employee_signup
      })
    })
  }

  async function adminSaveCorporatePlan({ code, name, price_cents, max_seats, active, description }) {
    return request('/rest/v1/rpc/admin_save_corporate_plan', {
      method: 'POST',
      body: JSON.stringify({
        p_code: String(code || '').trim(),
        p_name: String(name || '').trim(),
        p_price_cents: Math.round(Number(price_cents) || 8990),
        p_max_seats: Math.round(Number(max_seats) || 10),
        p_active: active !== false,
        p_description: String(description || '').trim()
      })
    })
  }

  async function adminManageCorporateCompany({ company_id, action, company_name = null, max_seats = null, days = null, features = null }) {
    return request('/rest/v1/rpc/admin_manage_corporate_company', {
      method: 'POST',
      body: JSON.stringify({
        p_company_id: company_id,
        p_action: action,
        p_company_name: company_name,
        p_max_seats: max_seats !== null ? Number(max_seats) : null,
        p_days: days !== null ? Number(days) : null,
        p_features: features
      })
    })
  }

  async function corpAddEmployee(payload) {
    return manageMerchant({ action: 'corp_add_employee', ...payload })
  }

  async function corpBulkAddEmployees(payload) {
    return manageMerchant({ action: 'corp_bulk_add_employees', ...payload })
  }

  async function checkEmployeeInvite(cpf, inviteCode) {
    return request('/rest/v1/rpc/check_employee_invite', {
      method: 'POST',
      useUserToken: false,
      body: JSON.stringify({
        p_cpf: String(cpf || '').replace(/\D/g, ''),
        p_invite_code: String(inviteCode || '').trim().toUpperCase()
      })
    })
  }

  async function activateEmployeeBenefit(cpf, inviteCode) {
    return request('/rest/v1/rpc/activate_employee_benefit', {
      method: 'POST',
      body: JSON.stringify({
        p_cpf: String(cpf || '').replace(/\D/g, ''),
        p_invite_code: String(inviteCode || '').trim().toUpperCase()
      })
    })
  }

  async function rotateEmployeeInviteCode(memberId) {
    return request('/rest/v1/rpc/rotate_employee_invite_code', {
      method: 'POST',
      body: JSON.stringify({ p_member_id: memberId })
    })
  }

  async function updatePrivacyRequest(id, patch) {
    return request(`/rest/v1/privacy_requests?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(patch)
    })
  }

  async function listAuditLogs() {
    return request('/rest/v1/audit_logs?select=*&order=created_at.desc&limit=100')
  }

  // --- QR Code REAL, validação no servidor e Economia real ---
  async function getMyCouponAllowance() {
    return request('/rest/v1/rpc/get_my_coupon_allowance', {
      method: 'POST',
      body: JSON.stringify({})
    })
  }

  async function generateLiveQr({ storeName, offerSlug, offerTitle, discountPct, usageLimit }) {
    return request('/rest/v1/rpc/generate_live_qr', {
      method: 'POST',
      body: JSON.stringify({
        p_store_name: storeName,
        p_offer_slug: offerSlug,
        p_offer_title: offerTitle,
        p_discount_pct: Number(discountPct) || 10,
        p_usage_limit: usageLimit || 'monthly',
        p_device_id: getDeviceId()
      })
    })
  }

  async function getLiveQrStatus(tokenId) {
    return request('/rest/v1/rpc/get_live_qr_status', {
      method: 'POST',
      body: JSON.stringify({ p_token_id: tokenId })
    })
  }

  async function cancelLiveQr(tokenId) {
    return request('/rest/v1/rpc/cancel_live_qr', {
      method: 'POST',
      body: JSON.stringify({ p_token_id: tokenId })
    }).catch(() => false)
  }

  async function previewLiveQr(code) {
    return request('/rest/v1/rpc/preview_live_qr', {
      method: 'POST',
      body: JSON.stringify({ p_code: String(code || '').replace(/\D/g, '') })
    })
  }

  async function redeemLiveQr(code, originalCents) {
    return request('/rest/v1/rpc/redeem_live_qr', {
      method: 'POST',
      body: JSON.stringify({
        p_code: String(code || '').replace(/\D/g, ''),
        p_original_cents: Math.round(Number(originalCents) || 0)
      })
    })
  }

  async function getPublicLoyaltyCatalog() {
    return request('/rest/v1/rpc/get_public_loyalty_catalog', {
      method: 'POST',
      useUserToken: false,
      body: '{}'
    })
  }

  async function getStoreStampCounts() {
    return request('/rest/v1/rpc/get_store_stamp_counts', {
      method: 'POST',
      useUserToken: false,
      body: '{}'
    })
  }

  async function getMyClubPlay() {
    return request('/rest/v1/rpc/get_my_club_play', {
      method: 'POST',
      body: '{}'
    })
  }

  async function getMyStoreLoyalty() {
    return request('/rest/v1/rpc/get_my_store_loyalty', {
      method: 'POST',
      body: '{}'
    })
  }

  async function saveStoreLoyalty(payload) {
    return request('/rest/v1/rpc/save_store_loyalty', {
      method: 'POST',
      body: JSON.stringify({
        p_loyalty_enabled: false,
        p_visit_goal: 8,
        p_prize_label: '',
        p_loyalty_paused: true,
        p_roulette_enabled: false,
        p_prizes: []
      })
    })
  }

  async function getMyNotifications() {
    return request('/rest/v1/rpc/get_my_notifications', {
      method: 'POST',
      body: '{}'
    })
  }

  async function markMyNotificationsRead() {
    return request('/rest/v1/rpc/mark_my_notifications_read', {
      method: 'POST',
      body: '{}'
    })
  }

  async function getMyEconomySummary() {
    return request('/rest/v1/rpc/get_my_economy_summary', {
      method: 'POST',
      body: '{}'
    })
  }

  async function getPanelRedemptions(storeName = null) {
    return request('/rest/v1/rpc/get_panel_redemptions', {
      method: 'POST',
      body: JSON.stringify({ p_store_name: storeName || null })
    })
  }

  // --- Pagamentos e Assinaturas Reais (Asaas) ---
  async function createAsaasCheckout({ planCode, billingType, cpf, companyName }, _retried = false) {
    let auth = getAuthSession()
    if (auth?.refresh_token && auth.expires_at && auth.expires_at - Math.floor(Date.now() / 1000) < 30) {
      auth = await refreshSession() || auth
    }
    if (!auth?.access_token) throw new Error('Faça login para continuar.')
    const res = await fetch(`${baseUrl()}/functions/v1/create-asaas-checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: `Bearer ${auth.access_token}`
      },
      body: JSON.stringify({
        plan_code: planCode,
        billing_type: billingType,
        cpf: String(cpf || '').replace(/\D/g, ''),
        company_name: String(companyName || '').trim()
      })
    })
    if (res.status === 401 && !_retried && getAuthSession()?.refresh_token) {
      const refreshed = await refreshSession()
      if (refreshed?.access_token) return createAsaasCheckout({ planCode, billingType, cpf, companyName }, true)
    }
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data?.error) throw new Error(data?.error || 'Não foi possível gerar a cobrança.')
    return data
  }

  async function verifyAsaasPayment(_retried = false) {
    let auth = getAuthSession()
    if (auth?.refresh_token && auth.expires_at && auth.expires_at - Math.floor(Date.now() / 1000) < 30) {
      auth = await refreshSession() || auth
    }
    if (!auth?.access_token) return { ok: false }
    const res = await fetch(`${baseUrl()}/functions/v1/create-asaas-checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: `Bearer ${auth.access_token}`
      },
      body: JSON.stringify({ action: 'verify' })
    })
    if (res.status === 401 && !_retried && getAuthSession()?.refresh_token) {
      const refreshed = await refreshSession()
      if (refreshed?.access_token) return verifyAsaasPayment(true)
    }
    return res.json().catch(() => ({ ok: false }))
  }

  async function getMyBillingStatus() {
    return request('/rest/v1/rpc/get_my_billing_status', {
      method: 'POST',
      body: '{}'
    })
  }

  async function getAdminBillingOverview() {
    return request('/rest/v1/rpc/get_admin_billing_overview', {
      method: 'POST',
      body: '{}'
    })
  }

  async function getAdminMembers() {
    return request('/rest/v1/rpc/get_admin_members', {
      method: 'POST',
      body: '{}'
    })
  }

  async function cancelMySubscription(_retried = false) {
    let auth = getAuthSession()
    if (auth?.refresh_token && auth.expires_at && auth.expires_at - Math.floor(Date.now() / 1000) < 30) {
      auth = await refreshSession() || auth
    }
    if (!auth?.access_token) throw new Error('Faça login para continuar.')
    const res = await fetch(`${baseUrl()}/functions/v1/cancel-my-subscription`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: `Bearer ${auth.access_token}`
      },
      body: '{}'
    })
    if (res.status === 401 && !_retried && getAuthSession()?.refresh_token) {
      const refreshed = await refreshSession()
      if (refreshed?.access_token) return cancelMySubscription(true)
    }
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data?.error) throw new Error(data?.error || 'Não foi possível cancelar a assinatura.')
    return data
  }

  async function issueWalletPass(platform, _retried = false) {
    let auth = getAuthSession()
    if (auth?.refresh_token && auth.expires_at && auth.expires_at - Math.floor(Date.now() / 1000) < 30) {
      auth = await refreshSession() || auth
    }
    if (!auth?.access_token) throw new Error('Faça login para continuar.')
    const res = await fetch(`${baseUrl()}/functions/v1/issue-wallet-pass`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: `Bearer ${auth.access_token}`
      },
      body: JSON.stringify({ platform: platform === 'apple' ? 'apple' : 'google' })
    })
    if (res.status === 401 && !_retried && getAuthSession()?.refresh_token) {
      const refreshed = await refreshSession()
      if (refreshed?.access_token) return issueWalletPass(platform, true)
    }
    const data = await res.json().catch(() => ({}))
    if (res.status === 404) return { ok: false, configured: false, message: 'A emissão oficial do Wallet ainda não está publicada.' }
    if (!res.ok && data?.error) throw new Error(data.error)
    return data
  }

  async function manageSubscription(payload, _retried = false) {
    let auth = getAuthSession()
    if (auth?.refresh_token && auth.expires_at && auth.expires_at - Math.floor(Date.now() / 1000) < 30) {
      auth = await refreshSession() || auth
    }
    if (!auth?.access_token) throw new Error('Faça login no Admin para continuar.')
    const res = await fetch(`${baseUrl()}/functions/v1/admin-manage-subscription`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: `Bearer ${auth.access_token}`
      },
      body: JSON.stringify(payload)
    })
    if (res.status === 401 && !_retried && getAuthSession()?.refresh_token) {
      const refreshed = await refreshSession()
      if (refreshed?.access_token) return manageSubscription(payload, true)
    }
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data?.error) throw new Error(data?.error || 'Falha ao gerenciar assinatura.')
    return data
  }

  // v103: Acesso Empresarial SEM Código (Empresa + CPF + E-mail)
  async function listActiveCompanyNames() {
    try {
      const rows = await request('/rest/v1/rpc/list_active_company_names', { method: 'POST', body: '{}' })
      return Array.isArray(rows) ? rows : []
    } catch { return [] }
  }

  async function checkEmployeeByCompanyCpf(companyId, cpf) {
    return request('/rest/v1/rpc/check_employee_by_company_cpf', {
      method: 'POST',
      body: JSON.stringify({ p_company_id: companyId, p_cpf: String(cpf || '').replace(/\D/g, '') })
    })
  }

  async function activateEmployeeByCompanyCpf(companyId, cpf, email) {
    return request('/rest/v1/rpc/activate_employee_by_company_cpf', {
      method: 'POST',
      body: JSON.stringify({
        p_company_id: companyId,
        p_cpf: String(cpf || '').replace(/\D/g, ''),
        p_email: String(email || '').trim().toLowerCase()
      })
    })
  }

  async function checkMyCorporateStatus() {
    try {
      return await request('/rest/v1/rpc/check_my_corporate_status', { method: 'POST', body: '{}' })
    } catch { return { active: false } }
  }

  // =========================================================================
  // v93: Aprovações de Promoções + Clube VIP "Meus Clientes" + Editar Perfil
  // =========================================================================
  async function updateMyProfile({ full_name, phone, city, neighborhood }) {
    const auth = getAuthSession()
    if (!auth?.user?.id) throw new Error('Faça login para editar seu perfil.')
    const patch = {
      full_name: String(full_name || '').trim(),
      phone: String(phone || '').trim() || null
    }
    if (city !== undefined) patch.city = String(city || '').trim() || null
    if (neighborhood !== undefined) patch.neighborhood = String(neighborhood || '').trim() || null
    return request(`/rest/v1/profiles?id=eq.${encodeURIComponent(auth.user.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(patch)
    }).then(rows => Array.isArray(rows) ? rows[0] : rows)
  }

  async function submitOfferForApproval({ business_name, offer_id = null, action_type = 'new', payload = {}, previous_payload = null, submitted_by_email = '' }) {
    const auth = getAuthSession()
    return request('/rest/v1/offer_submissions', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        business_name,
        offer_id: offer_id || null,
        action_type,
        submitted_by_user_id: auth?.user?.id || null,
        submitted_by_email: submitted_by_email || auth?.user?.email || '',
        payload,
        previous_payload,
        status: 'pending',
        updated_at: new Date().toISOString()
      })
    }).then(rows => Array.isArray(rows) ? rows[0] : rows)
  }

  async function resubmitOfferForApproval(id, payload = {}) {
    return request(`/rest/v1/offer_submissions?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        payload,
        status: 'pending',
        updated_at: new Date().toISOString()
      })
    }).then(rows => Array.isArray(rows) ? rows[0] : rows)
  }

  async function listMyOfferSubmissions(businessName) {
    if (!businessName) return []
    const rows = await request(`/rest/v1/offer_submissions?business_name=ilike.${encodeURIComponent(businessName)}&order=updated_at.desc&limit=100`)
    return Array.isArray(rows) ? rows : []
  }

  async function listAdminOfferSubmissions(statusFilter = '') {
    const filter = statusFilter && statusFilter !== 'all' ? `&status=eq.${encodeURIComponent(statusFilter)}` : ''
    const rows = await request(`/rest/v1/offer_submissions?select=*${filter}&order=created_at.desc&limit=200`)
    return Array.isArray(rows) ? rows : []
  }

  async function reviewOfferSubmission(id, { status, admin_feedback = '', feedback_tags = [], reviewed_by_email = '' }) {
    const auth = getAuthSession()
    return request(`/rest/v1/offer_submissions?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        status,
        admin_feedback: String(admin_feedback || '').trim(),
        feedback_tags: Array.isArray(feedback_tags) ? feedback_tags : [],
        reviewed_by_email: reviewed_by_email || auth?.user?.email || '',
        reviewed_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
    }).then(rows => Array.isArray(rows) ? rows[0] : rows)
  }

  async function listApprovedOfferSubmissions() {
    try {
      const rows = await request('/rest/v1/rpc/list_approved_submissions', {
        method: 'POST',
        body: '{}'
      }, false)
      return Array.isArray(rows) ? rows : []
    } catch {
      return []
    }
  }

  async function listStoreApprovalSettings() {
    const rows = await request('/rest/v1/store_approval_settings?select=*')
    return Array.isArray(rows) ? rows : []
  }

  async function getStoreApprovalSetting(businessName) {
    if (!businessName) return null
    const rows = await request(`/rest/v1/store_approval_settings?business_name=ilike.${encodeURIComponent(businessName)}&limit=1`)
    return Array.isArray(rows) && rows[0] ? rows[0] : null
  }

  async function saveStoreApprovalSetting(patch) {
    const auth = getAuthSession()
    const payload = {
      business_name: String(patch.business_name || '').trim(),
      auto_approve: !!patch.auto_approve,
      client_club_enabled: !!patch.client_club_enabled,
      client_club_seats: Math.max(0, Math.min(5000, Number(patch.client_club_seats ?? 30) || 0)),
      client_club_plan_code: patch.client_club_plan_code || 'vip-30',
      client_club_notes: String(patch.client_club_notes || '').trim(),
      updated_by_email: auth?.user?.email || '',
      updated_at: new Date().toISOString()
    }
    return request('/rest/v1/store_approval_settings?on_conflict=business_name', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify(payload)
    }).then(rows => Array.isArray(rows) ? rows[0] : rows)
  }

  async function listPartnerClientPlans() {
    const rows = await request('/rest/v1/partner_client_plans?select=*&order=price_cents.asc')
    return Array.isArray(rows) ? rows : []
  }

  async function savePartnerClientPlan(plan) {
    const payload = {
      code: String(plan.code || 'vip-30').trim().toLowerCase(),
      name: String(plan.name || '').trim(),
      price_cents: Math.max(0, Math.round(Number(plan.price_cents) || 0)),
      included_seats: Math.max(1, Math.min(5000, Number(plan.included_seats) || 30)),
      description: String(plan.description || '').trim(),
      features: Array.isArray(plan.features) ? plan.features.map(f => String(f).trim()).filter(Boolean) : [],
      visible_to_merchants: plan.visible_to_merchants !== false,
      active: plan.active !== false,
      updated_at: new Date().toISOString()
    }
    return request('/rest/v1/partner_client_plans?on_conflict=code', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify(payload)
    }).then(rows => Array.isArray(rows) ? rows[0] : rows)
  }

  async function listPartnerVipClients(storeName) {
    if (!storeName) return []
    const rows = await request(`/rest/v1/partner_vip_clients?store_name=ilike.${encodeURIComponent(storeName)}&status=in.(pending,active)&order=created_at.desc`)
    return Array.isArray(rows) ? rows : []
  }

  async function addPartnerVipClient(payload) {
    return request('/rest/v1/rpc/add_partner_vip_client', {
      method: 'POST',
      body: JSON.stringify({
        p_store_name: payload.store_name,
        p_full_name: payload.full_name,
        p_cpf: payload.cpf,
        p_email: payload.email,
        p_phone: payload.phone || '',
        p_note: payload.note || ''
      })
    })
  }

  async function removePartnerVipClient(id) {
    return request('/rest/v1/rpc/remove_partner_vip_client', {
      method: 'POST',
      body: JSON.stringify({ p_id: id })
    })
  }

  // v96: Faturas mensais Asaas (Empresarial/RH + Meus Clientes VIP)
  async function createPartnerMonthlyInvoice(payload, _retried = false) {
    let auth = getAuthSession()
    if (auth?.refresh_token && auth.expires_at && auth.expires_at - Math.floor(Date.now() / 1000) < 30) {
      auth = await refreshSession() || auth
    }
    if (!auth?.access_token) throw new Error('Faça login para gerar a fatura.')
    const res = await fetch(`${baseUrl()}/functions/v1/partner-billing-checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: `Bearer ${auth.access_token}`
      },
      body: JSON.stringify({ action: 'create_invoice', ...payload })
    })
    if (res.status === 401 && !_retried && getAuthSession()?.refresh_token) {
      const refreshed = await refreshSession()
      if (refreshed?.access_token) return createPartnerMonthlyInvoice(payload, true)
    }
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data?.error) throw new Error(data?.error || 'Não foi possível gerar a fatura.')
    return data
  }

  async function verifyPartnerMonthlyInvoice(invoiceId, _retried = false) {
    let auth = getAuthSession()
    if (auth?.refresh_token && auth.expires_at && auth.expires_at - Math.floor(Date.now() / 1000) < 30) {
      auth = await refreshSession() || auth
    }
    if (!auth?.access_token) throw new Error('Faça login para verificar a fatura.')
    const res = await fetch(`${baseUrl()}/functions/v1/partner-billing-checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: `Bearer ${auth.access_token}`
      },
      body: JSON.stringify({ action: 'verify_invoice', invoice_id: invoiceId })
    })
    if (res.status === 401 && !_retried && getAuthSession()?.refresh_token) {
      const refreshed = await refreshSession()
      if (refreshed?.access_token) return verifyPartnerMonthlyInvoice(invoiceId, true)
    }
    const data = await res.json().catch(() => ({}))
    if (!res.ok || data?.error) throw new Error(data?.error || 'Não foi possível verificar a fatura.')
    return data
  }

  async function expirePartnerMonthlyInvoice(invoiceId) {
    const auth = getAuthSession()
    if (!auth?.access_token || !invoiceId) return { ok: false }
    const res = await fetch(`${baseUrl()}/functions/v1/partner-billing-checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: `Bearer ${auth.access_token}`
      },
      body: JSON.stringify({ action: 'expire_invoice', invoice_id: invoiceId })
    })
    return await res.json().catch(() => ({ ok: false }))
  }

  async function expireStalePendingPayments() {
    try {
      await request('/rest/v1/rpc/expire_stale_pending_payments', { method: 'POST', body: '{}' })
    } catch {}
  }

  async function listPartnerMonthlyInvoices({ invoice_type = '', company_id = '', store_name = '' } = {}) {
    await expireStalePendingPayments()
    const parts = ['select=*', 'status=neq.expired', 'order=created_at.desc', 'limit=150']
    if (invoice_type) parts.push(`invoice_type=eq.${encodeURIComponent(invoice_type)}`)
    if (company_id) parts.push(`company_id=eq.${encodeURIComponent(company_id)}`)
    if (store_name) parts.push(`store_name=ilike.${encodeURIComponent(store_name)}`)
    const rows = await request(`/rest/v1/partner_monthly_invoices?${parts.join('&')}`)
    return Array.isArray(rows) ? rows : []
  }

  return {
    updateMyProfile,
    listActiveCompanyNames,
    checkEmployeeByCompanyCpf,
    activateEmployeeByCompanyCpf,
    checkMyCorporateStatus,
    isConfigured,
    getAuthSession,
    refreshSession,
    getRecoveryToken,
    getRecoveryType,
    clearRecoveryToken,
    captureRecoveryFromHash,
    captureOAuthFromHash,
    signInWithGoogle,
    getDeviceId,
    checkFreeCouponEligibility,
    recordTermsAcceptance,
    logAccessEvent,
    createPrivacyRequest,
    listMyPrivacyRequests,
    listAllPrivacyRequests,
    updatePrivacyRequest,
    listAuditLogs,
    getMyCouponAllowance,
    generateLiveQr,
    getLiveQrStatus,
    cancelLiveQr,
    previewLiveQr,
    redeemLiveQr,
    getPublicLoyaltyCatalog,
    getStoreStampCounts,
    getMyClubPlay,
    getMyStoreLoyalty,
    saveStoreLoyalty,
    getMyNotifications,
    markMyNotificationsRead,
    getMyEconomySummary,
    getPanelRedemptions,
    createAsaasCheckout,
    verifyAsaasPayment,
    getMyBillingStatus,
    getAdminBillingOverview,
    getAdminMembers,
    cancelMySubscription,
    issueWalletPass,
    manageSubscription,
    fetchPushBroadcasts,
    registerPushSubscription,
    checkPushStatus,
    sendAdminPush,
    verifyOwnPassword,
    getReferralSettings,
    getMyReferralDashboard,
    applyReferralCode,
    getAdminReferralsOverview,
    adminUpdateReferralSettings,
    adminUpdateReferralStatus,
    getPublicCorporateCatalog,
    getMyCorporateDashboard,
    rotateCompanyAccessCode,
    removeCompanyEmployee,
    joinCompanyWithCode,
    getMyCommercialOffer,
    getOrCreateFamilyInvite,
    joinFamilyWithCode,
    getAdminCorporateOverview,
    adminUpdateCorporateSettings,
    adminSaveCorporatePlan,
    adminManageCorporateCompany,
    corpAddEmployee,
    corpBulkAddEmployees,
    checkEmployeeInvite,
    activateEmployeeBenefit,
    rotateEmployeeInviteCode,
    request,
    signIn,
    signUp,
    signOut,
    getUserRoles,
    getPublicBootstrap,
    getPublicCatalog,
    listMyFavorites,
    replaceMyFavorites,
    saveMyUsage,
    updatePlanPrice,
    updatePlatformSettings,
    insertLead,
    updateLeadStatus,
    deleteLead,
    insertFeedback,
    updateFeedback,
    deleteFeedback,
    listLeads,
    listFeedbacks,
    grantBusinessAccess,
    manageMerchant,
    sendPasswordReset,
    updateOwnPassword,
    acceptPartnerRules,
    listRuleAcceptances,
    hasAcceptedPartnerRules,
    getMyBusinessLink,
    submitOfferForApproval,
    resubmitOfferForApproval,
    listMyOfferSubmissions,
    listAdminOfferSubmissions,
    reviewOfferSubmission,
    listApprovedOfferSubmissions,
    listStoreApprovalSettings,
    getStoreApprovalSetting,
    saveStoreApprovalSetting,
    listPartnerClientPlans,
    savePartnerClientPlan,
    listPartnerVipClients,
    addPartnerVipClient,
    removePartnerVipClient,
    createPartnerMonthlyInvoice,
    verifyPartnerMonthlyInvoice,
    expirePartnerMonthlyInvoice,
    expireStalePendingPayments,
    listPartnerMonthlyInvoices
  }
})()
