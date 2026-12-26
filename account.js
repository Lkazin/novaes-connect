// Área do consumidor. Metas e preferências de aniversário são locais.
let useBenefit, accountStatus
const accountScreens = (() => {
  // Configuração lida dinamicamente do Admin (platformConfig) quando disponível
  const fallbackConfig = { monthlyCents: 1390, annualCents: 15290, firstMonthPromoCents: 490, introTrialDays: 15, freeCouponsLimit: 1, monthlyCouponCap: 6, storeMonthlyLimit: 1 }
  const planConfig = new Proxy(fallbackConfig, {
    get(target, prop) {
      if (typeof platformConfig !== 'undefined' && prop in platformConfig.state) return platformConfig.state[prop]
      return target[prop]
    },
    set(target, prop, value) {
      if (typeof platformConfig !== 'undefined' && prop === 'freeCouponsLimit') {
        platformConfig.updatePlans({ freeCouponsLimit: value })
        return true
      }
      target[prop] = value
      return true
    }
  })
  let signed = false, plan = '', paymentStatus = 'none', freeCouponsUsed = 0
  let selected = '', expires = 0, confirmed = null, activeToken = null, qrStoreQuery = '', qrPickerOpen = false
  let ledger = [], timer, pollTimer, billPollTimer, perkTimer, perkIdx = 0, economyLoaded = false, economyLoading = false
  let selectedPlanCode = '', activeCheckout = null, mySubEnd = '', myPayments = [], billingLoaded = false, cancelAtEnd = false
  let myRefData = null, refLoaded = false
  let corpBenefit = null, corpDiscount = null, ownsCorporate = false, myCorpOwned = null, corpOwnedLoaded = false
  let commercialOffer = null, commercialLoaded = false, familyInviteCode = ''
  let couponAllowance = null, couponAllowanceLoaded = false
  let publicCorp = { show_plans_on_site: false, allow_employee_signup: false, plans: [], companies: [] }, publicCorpLoaded = false
  let member = '', memberEmail = '', memberCity = '', memberNeighborhood = '', memberPhone = '', memberAvatar = '', memberUid = ''
  // Captura automaticamente ?ref=NC-XXXXXX ou ?emp=NV-XXXXXX quando o usuário abre um link compartilhado
  try {
    const qs = new URLSearchParams(location.search)
    const urlRef = qs.get('ref')
    if (urlRef && /^NC-[A-Z0-9]{4,12}$/i.test(urlRef.trim())) {
      localStorage.setItem('novaes.pendingRef', urlRef.trim().toUpperCase())
    }
    const urlEmp = qs.get('emp')
    if (urlEmp && /^NV-[A-Z0-9]{4,12}$/i.test(urlEmp.trim())) {
      localStorage.setItem('novaes.pendingEmpCode', urlEmp.trim().toUpperCase())
      if (!location.hash || location.hash === '#inicio') {
        history.replaceState(null, '', location.pathname + '#ativar-empresa')
      }
    }
  } catch {}
  const getPendingRef = () => { try { return localStorage.getItem('novaes.pendingRef') || '' } catch { return '' } }
  const setPendingRef = val => { try { if (val) localStorage.setItem('novaes.pendingRef', val.trim().toUpperCase()); else localStorage.removeItem('novaes.pendingRef') } catch {} }
  const getPendingEmpCode = () => { try { return localStorage.getItem('novaes.pendingEmpCode') || '' } catch { return '' } }
  const setPendingEmpCode = val => { try { if (val) localStorage.setItem('novaes.pendingEmpCode', val.trim().toUpperCase()); else localStorage.removeItem('novaes.pendingEmpCode') } catch {} }
  let empAuthHasAccount = false

  function formatCpfConsumer(val) {
    const d = String(val || '').replace(/\D/g, '').slice(0, 11)
    if (d.length <= 3) return d
    if (d.length <= 6) return `${d.slice(0,3)}.${d.slice(3)}`
    if (d.length <= 9) return `${d.slice(0,3)}.${d.slice(3,6)}.${d.slice(6)}`
    return `${d.slice(0,3)}.${d.slice(3,6)}.${d.slice(6,9)}-${d.slice(9)}`
  }

  function isValidCpfConsumer(raw) {
    const d = String(raw || '').replace(/\D/g, '')
    if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false
    let sum = 0
    for (let i = 0; i < 9; i++) sum += Number(d[i]) * (10 - i)
    let rem = (sum * 10) % 11
    if (rem === 10) rem = 0
    if (rem !== Number(d[9])) return false
    sum = 0
    for (let i = 0; i < 10; i++) sum += Number(d[i]) * (11 - i)
    rem = (sum * 10) % 11
    if (rem === 10) rem = 0
    return rem === Number(d[10])
  }
  const GIFT_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/></svg>'
  async function syncRealReferrals(force = false) {
    if (!signed || (refLoaded && !force)) return
    if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getAuthSession?.()?.access_token) return
    try {
      const owner=memberUid
      const res = await supabaseAdapter.getMyReferralDashboard()
      if(!signed || owner!==memberUid) return
      if (res?.ok) {
        myRefData = res
        refLoaded = true
        if (main.matches('.carteira,.economia,.perfil,.indicacoes')) render()
      }
    } catch {}
  }
  const activeRefInfo = () => {

    if (signed && refLoaded && myRefData?.ok) {
      return {
        code: myRefData.code,
        count: Number(myRefData.qualified_count) || 0,
        pending: Number(myRefData.pending_count) || 0,
        goal: Math.max(1, Number(myRefData.goal_count) || 8),
        rewardLabel: myRefData.reward_label || '1 mês grátis',
        enabled: myRefData.enabled !== false,
        applied: myRefData.applied_code || null,
        isLive: true
      }
    }
    return {
      code: "",
      count: 0,
      pending: 0,
      goal: 8,
      rewardLabel: '1 mês grátis',
      enabled: true,
      applied: null,
      isLive: false
    }
  }
  let deletionScheduledFor = ''
  const avatarKey = () => memberUid ? `novaes.avatar.${memberUid}` : 'novaes.avatar.guest'
  function loadLocalAvatar() {
    try { return localStorage.getItem(avatarKey()) || '' } catch { return '' }
  }
  function saveAvatar(dataUrl) {
    memberAvatar = dataUrl || ''
    try {
      if (dataUrl) localStorage.setItem(avatarKey(), dataUrl)
      else localStorage.removeItem(avatarKey())
    } catch {}
    if (signed && memberUid && typeof supabaseAdapter !== 'undefined' && supabaseAdapter.getAuthSession?.()?.access_token) {
      supabaseAdapter.request(`/rest/v1/profiles?id=eq.${encodeURIComponent(memberUid)}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ avatar_url: dataUrl || null })
      }).catch(() => {})
    }
  }
  async function syncProfileAvatar() {
    if (!signed || !memberUid || typeof supabaseAdapter === 'undefined') return
    try {
      const rows = await supabaseAdapter.request(`/rest/v1/profiles?select=avatar_url&id=eq.${encodeURIComponent(memberUid)}&limit=1`)
      const remote = Array.isArray(rows) ? rows[0]?.avatar_url || '' : ''
      if (remote && remote !== memberAvatar) {
        memberAvatar = remote
        try { localStorage.setItem(avatarKey(), remote) } catch {}
        if (main.matches('.perfil,.carteira')) render()
      }
    } catch {}
  }
  function compressAvatarFile(file, cb) {
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const size = 220
        const canvas = document.createElement('canvas')
        canvas.width = size; canvas.height = size
        const ctx = canvas.getContext('2d')
        const side = Math.min(img.width, img.height)
        const sx = (img.width - side) / 2
        const sy = (img.height - side) / 2
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size)
        cb(canvas.toDataURL('image/jpeg', 0.82))
      }
      img.onerror = () => notice('Imagem inválida', '<p>Escolha uma foto JPG, PNG ou WebP válida.</p>')
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  }
  const memberCodeOf = () => 'NC-' + (memberUid ? memberUid.replace(/-/g, '').slice(0, 6).toUpperCase() : '000042')
  try { deletionScheduledFor = localStorage.getItem('novaes.deletionScheduledFor') || '' } catch {}
  const saveDeletionDate = iso => {
    deletionScheduledFor = iso || ''
    try {
      if (iso) localStorage.setItem('novaes.deletionScheduledFor', iso)
      else localStorage.removeItem('novaes.deletionScheduledFor')
    } catch {}
  }
  const planEndDate = () => new Date(Date.now() + (plan === 'Anual' ? 365 : 30) * 86400000)
  const initialsOf = name => name.trim().split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase() || 'NC'
  // Restaura sessão real do Supabase Auth ao recarregar a página
  function syncAuthFromStorage() {
    if (typeof supabaseAdapter === 'undefined') return
    const auth = supabaseAdapter.getAuthSession?.()
    if (auth?.user) {
      signed = true
      memberUid = auth.user.id || ''
      memberEmail = auth.user.email || ''
      member = auth.user.user_metadata?.full_name || auth.user.user_metadata?.name || memberEmail.split('@')[0] || 'Associado'
      memberCity = auth.user.user_metadata?.city || ''
      memberNeighborhood = auth.user.user_metadata?.neighborhood || ''
      memberPhone = auth.user.user_metadata?.phone || ''
      memberAvatar = loadLocalAvatar() || auth.user.user_metadata?.avatar_url || auth.user.user_metadata?.picture || ''
    }
  }
  syncAuthFromStorage()
  document.addEventListener('novaes-auth', () => {
    syncAuthFromStorage()
    if (signed) { syncRealBilling(true); syncRealEconomy(true); syncMyCorporate(true) }
  })
  const go = page => {
    history.pushState({}, '', '#'+page)
    render()
  }
  const link = (to,label,primary=false) => `<a class="${primary?'acMain':'acLink'}" href="#${to}">${label}</a>`
  const action = (key,label,primary=false) => `<button type="button" class="${primary?'acMain':'acLink'}" data-account="${key}">${label}</button>`
  const wrap = (title,content) => {
    clearInterval(timer)
    clearInterval(pollTimer)
    clearInterval(billPollTimer)
    clearInterval(perkTimer)
    return `<div class="accountPage"><div class="acHead"><h1>${title}</h1></div>${content}</div>`
  }
  async function syncPublicCorporate(force = false) {
    if (publicCorpLoaded && !force) return
    if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getPublicCorporateCatalog) return
    try {
      const res = await supabaseAdapter.getPublicCorporateCatalog()
      if (res?.ok) {
        publicCorp = {
          show_plans_on_site: !!res.show_plans_on_site,
          allow_employee_signup: !!res.allow_employee_signup,
          plans: Array.isArray(res.plans) ? res.plans : [],
          companies: Array.isArray(res.companies) ? res.companies : []
        }
        publicCorpLoaded = true
        if (main.matches('.carteira,.cadastro') && (publicCorp.show_plans_on_site || publicCorp.allow_employee_signup)) render()
      }
    } catch {}
  }
  async function syncCommercialOffer(force = false) {
    if (commercialLoaded && !force) return
    if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getMyCommercialOffer) return
    try {
      const res = await supabaseAdapter.getMyCommercialOffer()
      if (res?.ok) {
        commercialOffer = res
        commercialLoaded = true
        if (res.annual_cents && typeof platformConfig !== 'undefined') platformConfig.state.annualCents = res.annual_cents
        if (main.matches('.carteira,.perfil')) render()
      }
    } catch {}
  }
  async function syncMyCorporate(force = false) {
    if (!signed || (corpOwnedLoaded && !force)) return
    if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getAuthSession?.()?.access_token || !supabaseAdapter.getMyCorporateDashboard) return
    const owner = memberUid
    try {
      const res = await supabaseAdapter.getMyCorporateDashboard()
      if (!signed || owner !== memberUid) return
      if (res?.ok) {
        myCorpOwned = res.owned_company || null
        ownsCorporate = !!myCorpOwned
        if (res.employee_benefit?.active) {
          corpBenefit = res.employee_benefit
          corpDiscount = null
          if (paymentStatus !== 'active') {
            paymentStatus = 'active'
            plan = 'Empresarial'
            mySubEnd = corpBenefit.current_period_end || ''
          }
        } else {
          corpBenefit = null
          corpDiscount = res.employee_benefit?.discount ? res.employee_benefit : null
        }
        corpOwnedLoaded = true
        if (main.matches('.perfil,.carteira')) render()
      }
    } catch {}
  }
  async function syncRealBilling(force = false) {
    if (!signed || (billingLoaded && !force)) return
    if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getAuthSession?.()?.access_token) return
    try {
      const res = await supabaseAdapter.getMyBillingStatus()
      if (res?.ok) {
        myPayments = Array.isArray(res.payments) ? res.payments : []
        ownsCorporate = !!res.owns_corporate || !!myCorpOwned
        corpBenefit = res.corporate_benefit?.active ? res.corporate_benefit : null
        corpDiscount = res.corporate_benefit?.discount ? res.corporate_benefit : corpDiscount
        const sub = res.subscription
        if (sub?.status === 'active' && (!sub.current_period_end || new Date(sub.current_period_end).getTime() > Date.now())) {
          paymentStatus = 'active'
          plan = sub.plan_code === 'individual_annual' ? 'Anual' : sub.plan_code?.startsWith('corporate_') ? 'Empresarial' : 'Mensal'
          mySubEnd = sub.current_period_end || ''
          cancelAtEnd = !!sub.cancel_at_period_end
          activeCheckout = null
          clearInterval(billPollTimer)
        } else if (corpBenefit?.active) {
          paymentStatus = 'active'
          plan = 'Empresarial'
          mySubEnd = corpBenefit.current_period_end || ''
          cancelAtEnd = false
          activeCheckout = null
          clearInterval(billPollTimer)
        } else if (sub?.status === 'pending') {
          const isStillFresh = p => {
            if (!p || p.status !== 'pending') return false
            const exp = p.expires_at ? new Date(p.expires_at).getTime() : (p.created_at ? new Date(p.created_at).getTime() + 5 * 60000 : Date.now() + 5 * 60000)
            return exp > Date.now()
          }
          const pendingPay = myPayments.find(isStillFresh)
          if (pendingPay) {
            paymentStatus = 'pending'
            plan = sub.plan_code === 'individual_annual' ? 'Anual' : sub.plan_code?.startsWith('corporate_') ? 'Empresarial' : 'Mensal'
            if (!activeCheckout) activeCheckout = pendingPay
          } else {
            paymentStatus = 'none'
            activeCheckout = null
            if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.expireStalePendingPayments) {
              supabaseAdapter.expireStalePendingPayments()
            }
          }
        } else if (sub?.status === 'past_due' || sub?.status === 'canceled' || sub?.status === 'cancelled' || sub?.status === 'expired') {
          paymentStatus = 'none'
          plan = ''
        }
        billingLoaded = true
        if (main.matches('.carteira,.qr,.perfil')) render()
      }
    } catch {}
  }
  async function checkPaymentNow(manual = false) {
    if (!signed || paymentStatus === 'active') return
    if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.verifyAsaasPayment) return
    if (manual && typeof pageLoader !== 'undefined') pageLoader.show('Confirmando pagamento no Asaas…')
    try {
      const v = await supabaseAdapter.verifyAsaasPayment()
      await syncRealBilling(true)
      if (manual && typeof pageLoader !== 'undefined') pageLoader.hide()
      if (v?.activated || paymentStatus === 'active') {
        if (typeof novaesCelebrate !== 'undefined') {
          novaesCelebrate.fire({
            eyebrow: 'ASSINATURA ATIVA',
            title: 'Bem-vindo ao Clube VIP!',
            subtitle: 'Todos os cupons já estão liberados para você economizar.'
          })
        }
        if (typeof novaesNotify !== 'undefined') {
          novaesNotify.push({
            id: 'pay-ok-' + (mySubEnd || 'active'),
            title: 'Pagamento confirmado! 🎉',
            body: 'Sua assinatura já está ativa e seus cupons foram liberados.',
            url: '#carteira',
            kind: 'account'
          })
        }
        notice('Pagamento confirmado! 🎉', '<p>Sua assinatura já está <strong>ativa</strong> e seus cupons foram liberados!</p>')
      } else if (manual) {
        notice('Ainda aguardando', `<p>Status atual no Asaas: <strong>${escapeHTML(v?.asaas_status || 'PENDING')}</strong>. Se você acabou de pagar, aguarde alguns segundos e toque novamente.</p>`)
      }
    } catch {
      if (manual && typeof pageLoader !== 'undefined') pageLoader.hide()
    }
  }
  let billTimerInterval = null
  function getCheckoutExpiresMs(ck) {
    if (!ck) return 0
    if (ck.expires_at) return new Date(ck.expires_at).getTime()
    if (ck.created_at) return new Date(ck.created_at).getTime() + 5 * 60000
    return Date.now() + 5 * 60000
  }
  function fmtCountdown(ms) {
    const s = Math.max(0, Math.floor(ms / 1000))
    const m = Math.floor(s / 60)
    const r = s % 60
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
  }
  function startBillingPoll() {
    clearInterval(billPollTimer)
    clearInterval(billTimerInterval)
    if (!signed || paymentStatus === 'active' || !activeCheckout) return
    const expMs = getCheckoutExpiresMs(activeCheckout)
    const updateTimerUi = () => {
      const box = document.querySelector('#acPayPendingBox')
      if (!box) { clearInterval(billTimerInterval); return }
      const rem = expMs - Date.now()
      const el = box.querySelector('#ckCountdownTxt')
      const bar = box.querySelector('#ckCountdownBar i')
      if (el) el.textContent = fmtCountdown(rem)
      if (bar) bar.style.width = `${Math.max(0, Math.min(100, (rem / 300000) * 100))}%`
      if (rem <= 0) {
        clearInterval(billTimerInterval)
        clearInterval(billPollTimer)
        activeCheckout = null
        paymentStatus = 'none'
        if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.expireStalePendingPayments) {
          supabaseAdapter.expireStalePendingPayments()
        }
        notice('Tempo esgotado (5 minutos)', '<p>Este pagamento expirou e foi removido dos pendentes para manter tudo organizado. Basta gerar um novo pagamento quando quiser!</p>')
        render()
      }
    }
    updateTimerUi()
    billTimerInterval = setInterval(updateTimerUi, 1000)
    billPollTimer = setInterval(() => {
      if (!document.querySelector('#acPayPendingBox')) { clearInterval(billPollTimer); return }
      if (expMs - Date.now() <= 0) { clearInterval(billPollTimer); return }
      checkPaymentNow(false)
    }, 4000)
  }
  async function syncRealEconomy(force = false) {
    if (!signed || economyLoading || (economyLoaded && !force)) return
    if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getAuthSession?.()?.access_token) return
    economyLoading = true
    try {
      const owner=memberUid
      const res = await supabaseAdapter.getMyEconomySummary()
      if(!signed || owner!==memberUid){economyLoading=false;return}
      if (res?.ok) {
        ledger = (res.items || []).map(r => ({
          id: r.id,
          name: r.store_name,
          offer: r.offer_title,
          discountPct: r.discount_pct,
          originalCents: r.original_cents,
          saving: Number(r.discount_cents),
          finalCents: r.final_cents,
          usedFree: r.used_free_coupon,
          at: new Date(r.created_at)
        }))
        freeCouponsUsed = res.free_coupon_used ? Math.max(1, freeCouponsUsed) : 0
        if (res.has_active_subscription) { paymentStatus = 'active'; if (!plan) plan = 'Mensal' }
        economyLoaded = true
        if (main.matches('.economia,.qr,.carteira,.perfil')) render()
      }
    } catch {}
    economyLoading = false
  }
  async function syncCouponAllowance(force = false) {
    if (!signed || (couponAllowanceLoaded && !force)) return
    if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getAuthSession?.()?.access_token || !supabaseAdapter.getMyCouponAllowance) return
    try {
      const owner = memberUid
      const res = await supabaseAdapter.getMyCouponAllowance()
      if (!signed || owner !== memberUid) return
      if (res?.ok) {
        couponAllowance = res
        couponAllowanceLoaded = true
        if (main.matches('.qr,.carteira,.perfil')) render()
      }
    } catch {}
  }
  const couponMonthNote = () => {
    if (!hasActivePaidPlan()) return ''
    const cap = couponAllowance?.cap || planConfig.monthlyCouponCap || 6
    const remaining = Number.isFinite(couponAllowance?.remaining) ? couponAllowance.remaining : cap
    return `<p class="acFreeTag"><span>${remaining} de ${cap} cupons neste mês</span><span>1 cupom por loja · o saldo volta no dia 1</span></p>`
  }
  const storeUsedThisMonth = name => Array.isArray(couponAllowance?.used_stores) && couponAllowance.used_stores.includes(name)
  setTimeout(() => syncPublicCorporate(false), 180)
  if (signed) setTimeout(() => { syncProfileAvatar(); syncRealEconomy(false); syncCouponAllowance(false); syncMyCorporate(false); syncRealBilling(false).then(() => { if (paymentStatus === 'pending') checkPaymentNow(false) }) }, 120)
  const hasActivePaidPlan = () => signed && ((plan && paymentStatus === 'active') || !!corpBenefit?.active)
  const canUseFreeCoupon = () => signed && !hasActivePaidPlan() && freeCouponsUsed < planConfig.freeCouponsLimit
  const canGenerateQr = () => hasActivePaidPlan() || canUseFreeCoupon()
  const statusLabel = () => {
    if (!signed) return 'Explore sem cadastro'
    if (corpBenefit?.active && plan === 'Empresarial') return `Ativo · Empresarial (${corpBenefit.company_name})`
    if (paymentStatus === 'active') return cancelAtEnd ? `Ativo · ${plan} (não renova)` : `Ativo · ${plan}`
    if (paymentStatus === 'pending') return `Pagamento pendente · ${plan}`
    const left = Math.max(0, planConfig.freeCouponsLimit - freeCouponsUsed)
    return left ? `Conta gratuita · ${left} cupom grátis disponível` : 'Conta gratuita · Assinatura necessária'
  }
  const avatarVisual = (extraClass = '') => {
    const inner = memberAvatar
      ? `<img src="${escapeHTML(memberAvatar)}" alt="Foto de perfil">`
      : (signed ? escapeHTML(initialsOf(member)) : icon('user'))
    if (!signed) return `<div class="acAvatar ${extraClass}">${inner}</div>`
    return `<label class="acAvatar acAvatarBtn ${extraClass}" title="Trocar foto de perfil">
      ${inner}
      <span class="acCamBadge" aria-hidden="true">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
      </span>
      <input type="file" accept="image/*" id="acAvatarFile" hidden aria-label="Escolher foto de perfil">
    </label>`
  }
  const identity = () => `<section class="acPanel acIdentity${hasActivePaidPlan()?' isVip':''}">
    ${avatarVisual()}
    <div class="acIdBody">
      <div class="acIdNameRow">
        <strong>${signed?escapeHTML(member):'Visitante'}</strong>
        ${hasActivePaidPlan()?`<span class="acVipTag"><i></i>ATIVO</span>`:''}
      </div>
      <p>${statusLabel()}</p>
      ${signed?`<div class="acPhotoActions">
        <label class="acPhotoLink" for="acAvatarFile">${memberAvatar?'Trocar foto':'Adicionar foto'}</label>
        ${memberAvatar?`<button type="button" class="acPhotoLink isMuted" data-account="removeAvatar">Remover</button>`:''}
      </div>`:''}
    </div>
  </section>`
  const row = (key,label,symbol='user') => {
    const attr = key.startsWith('#') ? 'href="'+key+'"' : 'data-account="'+key+'"'
    const tag = key.startsWith('#') ? 'a':'button'
    return `<${tag} ${attr}>${icon(symbol)}<span>${label}</span>${icon('right')}</${tag}>`
  }
  function profile() {
    const ref = activeRefInfo()
    const isCorpOnly = !!corpBenefit?.active && plan === 'Empresarial'
    return wrap('Meu perfil',`
      ${identity()}
      ${signed && deletionScheduledFor?`<section class="acPanel acWarn">
        <strong>Exclusão de conta agendada</strong>
        <p>Sua conta continuará funcionando até o fim do plano em <strong>${new Date(deletionScheduledFor).toLocaleDateString('pt-BR')}</strong> e será excluída automaticamente após essa data.</p>
        ${action('cancelDelete','Cancelar exclusão')}
      </section>`:''}
      ${!signed?link('login','Entrar',true)+link('cadastro','Criar conta'):''}
      <h2 class="acGroup">Conta</h2>
      <div class="acPanel acList">
        ${signed?row('editProfile','Editar meu perfil','users'):''}
        <button data-action="city">${icon('pin')}<span>${typeof locReady!=='undefined'&&!locReady?'Ativar localização':`Onde estou: ${escapeHTML(city===nationwide?'Todos os lugares':city)}`} ${district?' · '+escapeHTML(districtLabel()):''}</span>${icon('right')}</button>
        ${row('#avisos','Notificações','bell')}
        ${row('lgpd','Meus dados (LGPD · 15 dias)','shield')}
        ${signed?row('logout','Sair da conta','back'):''}
        ${signed && !deletionScheduledFor?row('delete','Excluir minha conta','tag'):''}
      </div>
      <h2 class="acGroup">Clube</h2>
      <div class="acPanel acList">
        ${row('#carteira','Assinatura e carteirinha','gift')}
        ${row('#qr','Meu QR Code','grid')}
        ${row('#economia','Minha economia','tag')}
        ${row('#simulador','Vale a pena assinar?', 'wallet')}
        ${row('#indicacoes',ref.isLive?`Indicações confirmadas (${ref.count})`:'Indique e ganhe','users')}
        ${hasActivePaidPlan() && !cancelAtEnd && !isCorpOnly ? row('cancelMySub','Cancelar minha assinatura','tag') : ''}
      </div>
      ${typeof novaesMember!=='undefined'?novaesMember.usagePanel():''}
      ${signed && hasActivePaidPlan() ? familyBoxHtml() : ''}
      <h2 class="acGroup">Parceiros</h2>
      <div class="acPanel acPartnerCta">
        <div>
          <strong>Duas portas para empresas</strong>
          <p>A loja entra de graça para oferecer desconto. A empresa pode pagar as vagas da equipe ou só liberar 20% na mensalidade do funcionário.</p>
        </div>
        <a class="acMain" href="#seja-parceiro">Sou loja · entrar grátis</a>
        <a class="acLink" href="#beneficio-empresa">Sou empresa · benefício para funcionários</a>
        <a class="acLink" href="https://novaes-parceiros.vercel.app/" target="_blank" rel="noopener noreferrer">Já sou parceiro · Acessar portal</a>
        ${ownsCorporate ? '<a class="acLink" href="https://novaes-parceiros.vercel.app/" target="_blank" rel="noopener noreferrer">Abrir painel RH da empresa</a>' : ''}
      </div>
      <h2 class="acGroup">Legal</h2>
      <div class="acPanel acList">
        ${row('#ajuda','Central de ajuda','bell')}
        ${row('#termos','Termos de Uso','grid')}
        ${row('#privacidade','Política de Privacidade','shield')}
      </div>`)
  }
  const info = {
    editProfile:['Editar meu perfil', () => {
      if (!signed) return '<p>Entre na sua conta para editar seu perfil.</p>'
      return `<p>Atualize seus dados cadastrais e sua foto de perfil.</p>
        <form class="acForm" id="editProfileForm" style="margin-top:12px">
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px">
            ${avatarVisual('acAvatarSm')}
            <div>
              <strong style="display:block;font-size:14px">Foto de perfil</strong>
              <small style="color:#6c5c85">Toque na foto ao lado para trocar a imagem.</small>
            </div>
          </div>
          <label>Nome completo
            <input type="text" name="fullName" required minlength="2" maxlength="90" value="${escapeHTML(member)}">
          </label>
          <label>E-mail da conta
            <input type="email" value="${escapeHTML(memberEmail)}" disabled style="opacity:.7">
          </label>
          <label>WhatsApp / Telefone
            <input type="tel" name="phone" maxlength="20" placeholder="(51) 99999-9999" value="${escapeHTML(memberPhone)}">
          </label>
          <label>Cidade
            <input type="text" name="city" maxlength="80" placeholder="Ex.: Nova Santa Rita, RS" value="${escapeHTML(memberCity || (city===nationwide?'':city))}">
          </label>
          <label>Bairro
            <input type="text" name="neighborhood" maxlength="60" placeholder="Ex.: Centro" value="${escapeHTML(memberNeighborhood || district)}">
          </label>
          <button type="submit" class="acMain">Salvar alterações do perfil</button>
        </form>`
    }],
    data:['Dados pessoais',() => escapeHTML(member)+' · '+escapeHTML(memberEmail)],
    privacy:['Privacidade', () => typeof legalDocs!=='undefined' ? legalDocs.privacyHtml : 'Seus dados são protegidos com criptografia.'],
    security:['Segurança','A entrada na conta usa sessão protegida. Ninguém da equipe pede sua senha por mensagem.'],
    support:['Ajuda e suporte', () => typeof legalDocs!=='undefined' ? legalDocs.helpHtml : 'Escolha uma oferta, gere seu QR Code e apresente no caixa do estabelecimento parceiro.'],
    terms:['Termos de Uso', () => typeof legalDocs!=='undefined' ? legalDocs.termsHtml : 'Ao criar uma conta, você concorda com os Termos de Uso.'],
    lgpd:['Meus dados (LGPD)', () => {
      if (!signed) return '<p>Entre na sua conta para abrir uma solicitação LGPD com número de protocolo e resposta em até <strong>15 dias</strong>.</p><p><a class="acMain" href="#login">Entrar na conta</a></p>'
      return `<p>Exerça seus direitos da LGPD (acesso, correção, exportação, oposição ou exclusão). Geramos um <strong>protocolo</strong> e respondemos em até <strong>15 dias corridos</strong>.</p>
        <form class="acForm" id="lgpdReqForm" style="margin-top:10px">
          <label>Tipo de solicitação
            <select name="requestType">
              <option value="acesso">Acesso aos meus dados</option>
              <option value="correcao">Correção de dados</option>
              <option value="exportacao">Exportação / portabilidade</option>
              <option value="exclusao">Exclusão de dados</option>
              <option value="oposicao">Revogar consentimento / oposição</option>
              <option value="duvida">Dúvida sobre privacidade</option>
            </select>
          </label>
          <label>Detalhes<textarea name="details" rows="3" required minlength="6" placeholder="Explique o que você precisa…"></textarea></label>
          <button type="submit" class="acMain">Enviar solicitação LGPD</button>
        </form>
        <div id="lgpdReqHistory" style="margin-top:14px"><small>Carregando protocolos anteriores…</small></div>`
    }],
    delete:['Excluir minha conta', () => {
      if (hasActivePaidPlan()) {
        const end = planEndDate().toLocaleDateString('pt-BR')
        return `<p>Você possui o plano <strong>Individual ${escapeHTML(plan)}</strong> ativo até <strong>${end}</strong>.</p>
          <p>Para você não perder o período já pago, sua conta <strong>não será apagada agora</strong>: ela será <strong>excluída automaticamente assim que o plano terminar</strong> (sem renovação).</p>
          <button type="button" class="acMain" data-account="scheduleDelete">Agendar exclusão após ${end}</button>`
      }
      return `<p>Você não possui um plano pago ativo no momento.</p>
        <p>Ao confirmar, sua sessão será encerrada e sua solicitação de exclusão definitiva (LGPD) será registrada.</p>
        <button type="button" class="acMain" data-account="confirmDeleteNow">Confirmar exclusão agora</button>`
    }],
    invite:['Indicar amigos',() => {
      if (signed && !refLoaded) setTimeout(() => syncRealReferrals(false), 60)
      const r = activeRefInfo()
      if (!r.isLive || !r.enabled) return link('indicacoes','Consultar indicações')
      const earned = Math.floor(r.count / r.goal)
      const inCycle = r.count % r.goal
      const remaining = r.goal - inCycle
      const inviteUrl = `https://novaes-connect.vercel.app/?ref=${encodeURIComponent(r.code)}#cadastro`
      const waMsg = `Use meu código ${r.code} no Novaes Connect e economize até 50% OFF no comércio local! ${inviteUrl}`
      return `<p><strong>Indique ${r.goal} amigos e ganhe ${escapeHTML(r.rewardLabel)}!</strong></p>
        <p>A cada ${r.goal} amigos que assinarem o clube, você ganha mais <strong>${escapeHTML(r.rewardLabel)}</strong> (${r.goal} = 1, ${r.goal*2} = 2 e assim por diante).</p>
        <p>Seu código exclusivo e único: <strong class="nc-code">${escapeHTML(r.code)}</strong></p>
        <p>Confirmados: <strong class="acGreen">${inCycle} / ${r.goal}</strong> · Faltam <strong>${remaining}</strong>${r.pending?` · <small>${r.pending} aguardando pagamento</small>`:''}${earned?` · <strong>${earned}× ${escapeHTML(r.rewardLabel)} ganho(s)!</strong>`:''}</p>
        <div style="display:grid;gap:8px;margin-top:12px">
          <a class="nc-waBtn" style="margin-top:0" href="https://wa.me/?text=${encodeURIComponent(waMsg)}" target="_blank" rel="noopener noreferrer">Convidar no WhatsApp</a>
          <button type="button" class="acLink" style="border:1.5px solid #d5c2f5;border-radius:12px;margin:0" data-account="copyRefCode">Copiar meu código (${escapeHTML(r.code)})</button>
        </div>
        ${r.applied
          ? `<div class="refApplyOk">✓ Sua conta já ativou o código <strong>${escapeHTML(r.applied.code)}</strong> (${r.applied.status==='qualified'?'confirmado':'aguardando assinatura'}).</div>`
          : `<div class="refApplyBox"><small>Foi indicado por um amigo? Ative o código aqui (1 vez por conta):</small><form class="refApplyForm" data-apply-ref><input type="text" name="code" placeholder="Ex.: NC-AB12CD" maxlength="14" value="${escapeHTML(getPendingRef())}" required><button type="submit">Ativar</button></form></div>`}
        <p style="margin-top:10px"><small>Valem apenas amigos com assinatura paga confirmada (bloqueio automático contra autoindicação e códigos repetidos). <a href="#termos" style="color:#7900ff;text-decoration:underline">Ver regras completas</a>.</small></p>`
    }]
  }
  function loginFailCount() {
    try { return Number(sessionStorage.getItem('novaes.loginFails')) || 0 } catch { return 0 }
  }
  function bumpLoginFails() {
    try { sessionStorage.setItem('novaes.loginFails', String(loginFailCount() + 1)) } catch {}
  }
  function clearLoginFails() {
    try {
      sessionStorage.removeItem('novaes.loginFails')
      sessionStorage.removeItem('novaes.loginLockUntil')
    } catch {}
  }
  function loginLockLeft() {
    try {
      const until = Number(sessionStorage.getItem('novaes.loginLockUntil')) || 0
      return Math.max(0, Math.ceil((until - Date.now()) / 1000))
    } catch { return 0 }
  }
  function lockLoginIfNeeded() {
    if (loginFailCount() < 5) return
    try { sessionStorage.setItem('novaes.loginLockUntil', String(Date.now() + 120000)) } catch {}
  }
  function strongPassword(pass) {
    return String(pass || '').length >= 8 && /[A-Za-zÀ-ÿ]/.test(pass) && /\d/.test(pass)
  }
  function publicErrorText(err, fallback = 'Não foi possível concluir agora. Tente de novo.') {
    const raw = String(err?.message || err || '').trim()
    if (!raw) return fallback
    if (/supabase|user_roles|authentication|postgres|pgrst|jwt|rls|relation |permission denied|invalid api key|apikey|erro supabase/i.test(raw)) return fallback
    return raw
  }
  function friendlyAuthError(err, mode) {
    const raw = String(err?.message || err || '').toLowerCase()
    if (/failed to fetch|networkerror|load failed|offline|timeout/.test(raw) || err?.name === 'TypeError') {
      return 'Sem conexão agora. Confira a internet e tente de novo.'
    }
    if (/email not confirmed|not confirmed/.test(raw)) {
      return 'Confirme seu e-mail pelo link que enviamos. Depois entre de novo.'
    }
    if (/too many|rate limit|over_request|429/.test(raw)) {
      return 'Muitas tentativas. Espere um pouco e tente de novo, ou toque em Esqueci minha senha.'
    }
    if (mode === 'cadastro') {
      if (/password/.test(raw) && /least|weak|short|6|8/.test(raw)) return 'Use pelo menos 8 caracteres, com letra e número.'
      return 'Não foi possível criar a conta. Confira seus dados ou tente recuperar a senha.'
    }
    if (loginFailCount() >= 2) return 'E-mail ou senha incorretos. Confira os dados ou toque em Esqueci minha senha.'
    return 'E-mail ou senha incorretos.'
  }
  function showAuthError(form, msg) {
    const box = form.querySelector('#acAuthError') || document.getElementById('acAuthError')
    if (box) {
      box.hidden = false
      box.textContent = msg
    } else {
      notice('Não foi possível acessar', `<p>${escapeHTML(msg)}</p>`)
    }
    if (form.elements.password) {
      form.elements.password.value = ''
      form.elements.password.focus()
    }
  }
  function auth(mode) {
    const signup=mode==='cadastro', recovery=mode==='recuperar'
    if (signup && !publicCorpLoaded) setTimeout(() => syncPublicCorporate(false), 60)
    const title=signup?'Criar conta':recovery?'Recuperar senha':'Entrar'
    const input=(label,type,extra='')=>`<label class="nvField"><span>${label}</span><input required type="${type}" ${extra}></label>`
    const passField = signup
      ? input('Senha','password','name="password" minlength="8" placeholder="Mín. 8 caracteres (letra e número)" autocomplete="new-password"')
      : recovery ? '' : `<label class="nvField"><span>Senha</span><span class="acPassWrap"><input required type="password" name="password" minlength="6" placeholder="Digite sua senha" autocomplete="current-password"><button type="button" class="acPassToggle" data-toggle-pass aria-pressed="false">Mostrar</button></span></label>`
    const corpSignupBlock = ''
    return `<div class="nvAuthShell">
      <div class="nvAuthCard">
        <div class="nvAuthHero">
          <div class="nvAuthTopBar">
            <a class="nvAuthBackPill" href="#explorar">${icon('back')}<span>Explorar</span></a>
            <span class="nvAuthSecure">🔒 Seguro</span>
          </div>
          <div class="nvAuthLogoBox">${logo(false)}</div>
          <span class="nvAuthEyebrow">${signup?'NOVAES CONNECT · CADASTRO':recovery?'RECUPERAÇÃO DE CONTA':'CLUBE DE BENEFÍCIOS'}</span>
          <h2>${signup?'Crie sua conta grátis':recovery?'Recupere seu acesso':'Bem-vindo de volta!'}</h2>
          <p>${signup?'Teste seu 1º cupom grátis e acompanhe sua economia em tempo real.':recovery?'Enviaremos um link seguro no seu e-mail para você criar uma nova senha.':'Entre para acessar sua carteirinha digital, cupons e QR Code.'}</p>
        </div>
        <form class="acForm nvAuthBody" data-auth="${mode}" autocomplete="on">
          ${!recovery ? `<div class="nvAuthSwitch" role="tablist" aria-label="Entrar ou criar conta">
            <a href="#login" class="${!signup?'isOn':''}">Entrar</a>
            <a href="#cadastro" class="${signup?'isOn':''}">Criar conta</a>
          </div>
          <button type="button" class="nvGoogleBtn" data-google-login>
            <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.4H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z"/>
              <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.2 0-5.9-2.1-6.8-5H1.2v3.1C3.2 21.3 7.3 24 12 24z"/>
              <path fill="#FBBC05" d="M5.2 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.2C.4 8.2 0 10 0 12s.4 3.8 1.2 5.4l4-3.1z"/>
              <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.6l4 3.1c.9-2.9 3.6-4.9 6.8-4.9z"/>
            </svg>
            <span>Continuar com o Google</span>
          </button>
          <div class="nvDivider" style="margin:12px 0 6px"><span>ou com e-mail</span></div>` : ''}
          <p class="acAuthError" id="acAuthError" hidden role="alert"></p>
          ${signup?input('Nome completo','text','name="fullName" minlength="3" placeholder="Seu nome completo"'):''}
          ${input('E-mail','email','name="email" placeholder="voce@email.com" autocomplete="email"')}
          ${signup?`${input('Telefone / WhatsApp','tel','name="phone" minlength="8" placeholder="(51) 99999-9999"')}
            <div class="nvRow2">
              ${input('Cidade','text',`name="city" value="${city==='Todo o Brasil'?'Nova Santa Rita, RS':escapeHTML(city)}"`)}
              ${input('Bairro','text','name="neighborhood" placeholder="Seu bairro"')}
            </div>
            <label class="nvField"><span>Código de indicação <em class="nvOpt">opcional</em></span><input type="text" name="refCode" maxlength="14" value="${escapeHTML(getPendingRef())}" placeholder="Ex.: NC-AB12CD" style="text-transform:uppercase;letter-spacing:.05em"></label>${corpSignupBlock}`:''}
          ${passField}
          ${signup?`<div class="nvChecksBox">
            <label class="acCheck"><input type="checkbox" name="acceptAge" required><span>Declaro ter <strong>18 anos ou mais</strong>.</span></label>
            <label class="acCheck"><input type="checkbox" name="acceptTerms" required><span>Aceito os <a href="#termos">Termos de Uso</a>.</span></label>
            <label class="acCheck"><input type="checkbox" name="acceptPrivacy" required><span>Li a <a href="#privacidade">Política de Privacidade</a>.</span></label>
          </div>`:''}
          <button class="acMain nvAuthSubmit" type="submit">${recovery?'Enviar link de recuperação':signup?'Criar minha conta grátis':'Entrar na minha conta'}</button>
          ${!recovery?`<div class="nvDivider"><span>ou</span></div>
          <a class="nvCorpBannerCta" href="#ativar-empresa">
            <span class="nvCorpIco" aria-hidden="true">🏢</span>
            <span class="nvCorpTxt"><strong>Trabalho em empresa parceira</strong><small>Acesso do colaborador</small></span>
            <span class="nvCorpArr" aria-hidden="true">${icon('right')}</span>
          </a>`:''}
          <div class="nvAuthLinks">
            ${mode==='login'?`<a href="#recuperar">Esqueci minha senha</a><span>·</span><a href="#ajuda">Central de ajuda</a>`:`<a href="#login">← Voltar para entrar</a>`}
          </div>
        </form>
      </div>
    </div>`
  }

  let empCompanies = [], empCompaniesLoaded = false, empSelectedCompanyId = '', empSelectedCompanyName = '', empCompanyQuery = '', empCpfVerified = false
  function ensureEmpCompaniesLoaded() {
    if (empCompaniesLoaded || typeof supabaseAdapter === 'undefined' || !supabaseAdapter.listActiveCompanyNames) return
    empCompaniesLoaded = true
    supabaseAdapter.listActiveCompanyNames().then(rows => {
      empCompanies = Array.isArray(rows) ? rows : []
      if (location.hash.startsWith('#ativar-empresa')) render()
    }).catch(() => {})
  }
  function companyPickerHtml() {
    ensureEmpCompaniesLoaded()
    const q = String(empCompanyQuery || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
    const matches = empCompanies.filter(c => !q || String(c.company_name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(q)).slice(0, 12)
    return `<div class="nvField nvCompPicker">
      <span>Sua empresa *</span>
      <input type="hidden" name="companyId" id="empCompanyIdInput" value="${escapeHTML(empSelectedCompanyId)}">
      ${empSelectedCompanyId
        ? `<div class="nvCompSelected"><span>🏢 <strong>${escapeHTML(empSelectedCompanyName)}</strong></span><button type="button" data-emp-clear-comp>Trocar</button></div>`
        : `<input type="search" id="empCompanySearchInput" placeholder="${empCompanies.length ? `Pesquisar entre ${empCompanies.length} empresa(s)…` : 'Digite o nome da sua empresa…'}" value="${escapeHTML(empCompanyQuery)}" autocomplete="off">
          <div class="nvCompList" id="empCompanyList">
            ${matches.length
              ? matches.map(c => `<button type="button" class="nvCompOption" data-emp-pick-comp="${escapeHTML(c.id)}" data-emp-pick-name="${escapeHTML(c.company_name)}">🏢 <span>${escapeHTML(c.company_name)}</span></button>`).join('')
              : `<small class="nvCompEmpty">${empCompanies.length ? 'Nenhuma empresa encontrada com esse nome.' : 'Carregando empresas parceiras…'}</small>`}
          </div>`}
    </div>`
  }

  function activateCorpScreen() {
    const stepsHtml = `<div class="nvEmpSteps" aria-hidden="true">
      <div class="nvEmpStep"><b>1</b><span>Empresa</span></div>
      <i></i>
      <div class="nvEmpStep"><b>2</b><span>CPF + E-mail</span></div>
      <i></i>
      <div class="nvEmpStep isDone"><b>3</b><span>Liberado!</span></div>
    </div>`
    if (signed && corpBenefit?.active) {
      return `<div class="nvAuthShell">
        <div class="nvAuthCard isCorp">
          <div class="nvAuthHero isCorpHero">
            <div class="nvAuthTopBar">
              <a class="nvAuthBackPill" href="#carteira">${icon('back')}<span>Carteirinha</span></a>
              <span class="nvAuthSecure isOk">✓ ATIVO</span>
            </div>
            <div class="nvAuthLogoBox">${logo(true)}</div>
            <span class="nvAuthEyebrow isCorpEyebrow">BENEFÍCIO EMPRESARIAL ATIVO</span>
            <h2>${escapeHTML(corpBenefit.company_name)}</h2>
            <p>Sua credencial nominal${corpBenefit.cpf_masked ? ` (CPF <strong>${escapeHTML(corpBenefit.cpf_masked)}</strong>)` : ''} já está vinculada e liberada.</p>
          </div>
          <div class="nvAuthBody" style="display:grid;gap:10px">
            <a class="acMain nvAuthSubmit isCorpBtn" href="#carteira">Abrir minha Carteirinha Digital</a>
            <a class="acLink" href="#explorar">Explorar descontos agora</a>
          </div>
        </div>
      </div>`
    }
    if (signed) {
      return `<div class="nvAuthShell">
        <div class="nvAuthCard isCorp">
          <div class="nvAuthHero isCorpHero">
            <div class="nvAuthTopBar">
              <a class="nvAuthBackPill" href="#carteira">${icon('back')}<span>Voltar</span></a>
              <span class="nvAuthSecure">🛡️ Sem código</span>
            </div>
            <div class="nvAuthLogoBox">${logo(false)}</div>
            <span class="nvAuthEyebrow isCorpEyebrow">ACESSO EMPRESARIAL · CPF</span>
            <h2>Ativar Benefício Empresarial</h2>
            <p>Conectado como <strong>${escapeHTML(memberEmail)}</strong>. Escolha sua empresa e confirme o CPF cadastrado pelo RH — sem precisar de código!</p>
          </div>
          <form class="acForm nvAuthBody" id="activateEmpLoggedForm" autocomplete="off">
            ${stepsHtml}
            <p class="acAuthError" id="empActError" hidden role="alert"></p>
            ${companyPickerHtml()}
            <label class="nvField"><span>Seu CPF (cadastrado pelo RH) *</span>
              <input type="text" name="cpf" id="empActCpfInput" inputmode="numeric" maxlength="14" required placeholder="000.000.000-00">
            </label>
            <button type="submit" class="acMain nvAuthSubmit isCorpBtn">Validar empresa e CPF</button>
            <div class="nvAuthLinks"><a href="#carteira">Voltar para Carteirinha</a></div>
          </form>
        </div>
      </div>`
    }
    return `<div class="nvAuthShell">
      <div class="nvAuthCard isCorp">
        <div class="nvAuthHero isCorpHero">
          <div class="nvAuthTopBar">
            <a class="nvAuthBackPill" href="#login">${icon('back')}<span>Login</span></a>
            <span class="nvAuthSecure">🛡️ Sem código</span>
          </div>
          <div class="nvAuthLogoBox">${logo(false)}</div>
          <span class="nvAuthEyebrow isCorpEyebrow">ACESSO EMPRESARIAL · EMPRESA + CPF</span>
          <h2>Acesso do Colaborador</h2>
          <p>Escolha sua empresa, digite o CPF e o e-mail cadastrados pelo RH e crie sua senha. Nos próximos acessos, é só entrar normal com e-mail e senha!</p>
        </div>
        <form class="acForm nvAuthBody" id="activateEmpGuestForm" autocomplete="on">
          ${stepsHtml}
          <div class="empModeSwitch isCorpSwitch" role="tablist" aria-label="Modo de acesso do colaborador">
            <button type="button" data-emp-auth-mode="new" aria-pressed="${!empAuthHasAccount}">Primeiro acesso</button>
            <button type="button" data-emp-auth-mode="existing" aria-pressed="${empAuthHasAccount}">Já tenho conta</button>
          </div>
          <p class="acAuthError" id="empActError" hidden role="alert"></p>
          ${companyPickerHtml()}
          <label class="nvField"><span>Seu CPF (cadastrado pelo RH) *</span>
            <input type="text" name="cpf" id="empActCpfInput" inputmode="numeric" maxlength="14" required placeholder="000.000.000-00" autocomplete="off">
          </label>
          <div id="empFoundBadge" class="nvEmpFoundBox" ${empCpfVerified ? '' : 'hidden'}>
            ✓ Vínculo encontrado! Confirme seu e-mail cadastrado pelo RH e ${empAuthHasAccount ? 'digite sua senha' : 'crie sua senha'}.
          </div>
          <label class="nvField"><span>Seu e-mail cadastrado pelo RH *</span>
            <input type="email" name="email" required placeholder="voce@email.com" autocomplete="email">
          </label>
          ${!empAuthHasAccount ? `
            <label class="nvField"><span>Telefone / WhatsApp</span>
              <input type="tel" name="phone" placeholder="(51) 99999-9999">
            </label>
            <label class="nvField"><span>Crie sua senha de acesso *</span>
              <input type="password" name="password" required minlength="8" placeholder="Mín. 8 caracteres (letra e número)" autocomplete="new-password">
            </label>
            <div class="nvChecksBox">
              <label class="acCheck"><input type="checkbox" name="acceptAge" required><span>Declaro ter <strong>18 anos ou mais</strong>.</span></label>
              <label class="acCheck"><input type="checkbox" name="acceptTerms" required><span>Aceito os <a href="#termos">Termos de Uso</a> e a <a href="#privacidade">Política de Privacidade</a>.</span></label>
            </div>
          ` : `
            <label class="nvField"><span>Sua senha atual *</span>
              <input type="password" name="password" required minlength="6" placeholder="Digite sua senha" autocomplete="current-password">
            </label>
          `}
          <button type="submit" class="acMain nvAuthSubmit isCorpBtn">${empAuthHasAccount ? 'Entrar e ativar meu benefício' : 'Validar CPF e criar meu acesso'}</button>
          <div class="nvTrustRow">
            <span>🔒 Protegido por CPF + E-mail</span>
            <span>⚡ Ativação imediata</span>
          </div>
          <div class="nvAuthLinks"><a href="#login">← Voltar ao login normal</a></div>
        </form>
      </div>
    </div>`
  }
  function join() {
    const freeNote = planConfig.freeCouponsLimit > 0
      ? `<p class="acFreeTag"><span>1º cupom grátis para testar</span><span>15 dias por ${money((planConfig.firstMonthPromoCents||490)/100)} · depois ${money(planConfig.monthlyCents/100)}/mês</span></p>`
      : `<p class="acFreeTag"><span>Acesso aos cupons</span><span>15 dias por ${money((planConfig.firstMonthPromoCents||490)/100)} · depois ${money(planConfig.monthlyCents/100)}/mês</span></p>`
    return `<section class="acPanel acHero">${logo(true)}<h2>O clube na sua mão</h2>
      <p>Escolha uma oferta e apresente seu código no caixa. Acompanhe cada desconto em Minha Economia.</p>${freeNote}</section>
      ${link('cadastro','Criar conta',true)}${link('login','Já tenho conta')}${link('explorar','Continuar explorando')}
      <section class="acPanel acGuestSteps"><h2>Como usar</h2><ol><li><b>Escolha uma oferta</b> no Explorar</li><li><b>Gere o QR Code</b> desta tela</li><li><b>Mostre no caixa</b> para receber o desconto</li></ol></section>`
  }
  function familyBoxHtml() {
    if (signed && hasActivePaidPlan() && !familyInviteCode) {
      setTimeout(() => {
        supabaseAdapter.getOrCreateFamilyInvite?.().then(res => {
          if (res?.ok && res.invite_code) { familyInviteCode = res.invite_code; if (main.matches('.perfil,.carteira')) render() }
        }).catch(() => {})
      }, 40)
    }
    return `<section class="acPanel">
      <strong>Combo família</strong>
      <p>Quem já assina pode liberar 10% na mensalidade de um familiar. O familiar cria a conta, informa o código e assina com desconto.</p>
      ${familyInviteCode ? `<p>Seu código: <strong class="nc-code">${escapeHTML(familyInviteCode)}</strong></p>
        <button type="button" class="acLink" data-account="copyFamily">Copiar código da família</button>` : `<p><small>O código aparece assim que a assinatura estiver ativa.</small></p>`}
      <form class="acForm" id="joinFamilyForm" style="display:grid;gap:8px;margin-top:10px">
        <input type="text" name="code" maxlength="16" placeholder="Código da família (FAM-XXXXXX)" style="text-transform:uppercase">
        <button type="submit" class="acMain">Ativar combo família</button>
      </form>
    </section>`
  }
  function plans() {
    if (signed && !billingLoaded) setTimeout(() => syncRealBilling(false), 100)
    if (!commercialLoaded) setTimeout(() => syncCommercialOffer(false), 80)
    const usedAll = freeCouponsUsed >= planConfig.freeCouponsLimit
    const employeeOn = !!(commercialOffer?.employee_discount || corpDiscount)
    const familyOn = !!commercialOffer?.family_eligible
    const monthlyCentsNow = employeeOn ? (commercialOffer?.employee_cents || 1112) : familyOn ? (commercialOffer?.family_cents || 1251) : planConfig.monthlyCents
    const monthlyVal = money(monthlyCentsNow / 100)
    const publicMonthlyVal = money(planConfig.monthlyCents / 100)
    const annualVal = money(planConfig.annualCents / 100)
    const annualEquiv = money(planConfig.annualCents / 1200)
    const trialVal = money((commercialOffer?.trial_cents || planConfig.firstMonthPromoCents || 490) / 100)
    const trialDays = commercialOffer?.trial_days || planConfig.introTrialDays || 15
    const showTrial = !employeeOn && !familyOn && (!signed || !commercialOffer || commercialOffer.trial_available)

    if (activeCheckout) {
      const expMs = getCheckoutExpiresMs(activeCheckout)
      const remMs = expMs - Date.now()
      if (remMs <= 0) {
        activeCheckout = null
        paymentStatus = 'none'
      } else {
      const hasPix = !!activeCheckout.pix_qr_code
      const amountTxt = money((activeCheckout.amount_cents || planConfig.monthlyCents) / 100)
      const pct = Math.max(0, Math.min(100, (remMs / 300000) * 100))
      const page = `<section class="acPanel ckPending" id="acPayPendingBox">
        <div class="ckPendHead">
          <span class="ckPendPill"><i></i>${activeCheckout.sandbox ? 'MODO TESTE · SANDBOX' : 'AGUARDANDO PAGAMENTO'}</span>
          <strong class="ckPendAmount">${amountTxt}</strong>
        </div>
        <div class="ckExpiryBox">
          <div class="ckExpiryTop"><span>⏳ Tempo limite para pagar:</span><strong id="ckCountdownTxt">${fmtCountdown(remMs)}</strong></div>
          <div class="ckExpiryBar" id="ckCountdownBar"><i style="width:${pct}%"></i></div>
          <small>Após 5 minutos sem pagamento, esta cobrança expira e some automaticamente dos pendentes.</small>
        </div>
        <h2 class="ckPendTitle">${escapeHTML(activeCheckout.plan_name || ('Individual ' + plan))}</h2>
        ${hasPix ? `<div class="ckQrWrap">
          <div class="acQrBox"><img src="data:image/png;base64,${escapeHTML(activeCheckout.pix_qr_code)}" alt="QR Code Pix Asaas" width="208" height="208" style="display:block"></div>
          <p class="ckQrHint">Escaneie no app do seu banco ou copie o código Pix Copia e Cola:</p>
          <div class="ckCopyRow">
            <input type="text" readonly value="${escapeHTML(activeCheckout.pix_payload || '')}" id="pixCopyInput">
            <button type="button" class="ckCopyBtn" data-account="copyPix">Copiar Pix</button>
          </div>
        </div>` : `<div class="ckCardNote">
          <strong>Fatura pronta no Asaas</strong>
          <p>Toque no botão abaixo para concluir com segurança. Nenhum dado do cartão passa pelo nosso site.</p>
        </div>`}
        ${activeCheckout.invoice_url ? `<a class="acMain ckMainCta" href="${escapeHTML(activeCheckout.invoice_url)}" target="_blank" rel="noopener">Abrir fatura segura no Asaas →</a>` : ''}
        <button type="button" class="ckVerifyBtn" data-account="refreshBilling">Já paguei — verificar agora</button>
        <div class="ckPollBar"><i></i><span>Atualizando confirmação automaticamente a cada 4 segundos…</span></div>
        ${action('cancelPending', 'Escolher outro plano')}
      </section>`
      startBillingPoll()
      return page
      }
    }

    if (selectedPlanCode && selectedPlanCode.startsWith('corporate_') && !publicCorp.show_plans_on_site) {
      selectedPlanCode = ''
    }
    if (selectedPlanCode) {
      const corpPlan = publicCorp.plans.find(p => p.code === selectedPlanCode)
      const isCorp = !!corpPlan || selectedPlanCode.startsWith('corporate_')
      const isAnnual = selectedPlanCode === 'individual_annual'
      const isTest = selectedPlanCode === 'test_pix_5'
      const isTrial = selectedPlanCode === 'trial_15'
      const isEmployee = selectedPlanCode === 'employee_monthly'
      const isFamily = selectedPlanCode === 'family_monthly' || selectedPlanCode === 'family_employee_monthly'
      const amountTxt = corpPlan ? money((corpPlan.price_cents || 8990) / 100) : isTest ? 'R$ 5,00' : isTrial ? trialVal : isAnnual ? annualVal : monthlyVal
      const cycleTxt = isTest || isTrial ? 'único' : isAnnual ? '/ano' : '/mês'
      const badgeTxt = corpPlan ? `PLANO EMPRESARIAL · ATÉ ${corpPlan.max_seats || 10} FUNCIONÁRIOS` : isTest ? 'TESTE PIX · SANDBOX/REAL' : isTrial ? `OFERTA DE ENTRADA · ${trialDays} DIAS` : isAnnual ? 'PLANO ANUAL · 1 MÊS GRÁTIS' : isEmployee ? 'FUNCIONÁRIO CONVENIADO · 20% OFF' : isFamily ? 'COMBO FAMÍLIA · 10% OFF' : 'PLANO MENSAL · MAIS POPULAR'
      const defaultPay = isTest ? 'PIX' : 'CREDIT_CARD'
      const payOpt = (val, iconTxt, title, desc, tag = '') => `
        <label class="ckPayOpt${defaultPay === val ? ' isSel' : ''}">
          <input type="radio" name="billingType" value="${val}" ${defaultPay === val ? 'checked' : ''}>
          <span class="ckPayIcon" aria-hidden="true">${iconTxt}</span>
          <span class="ckPayMeta">
            <span class="ckPayTitleRow"><strong>${title}</strong>${tag ? `<span class="ckPayTag">${tag}</span>` : ''}</span>
            <small>${desc}</small>
          </span>
          <span class="ckPayCheck" aria-hidden="true"></span>
        </label>`
      return `<div class="ckWrap">
        <section class="ckPlanHero">
          <div class="ckHeroTop">
            <span class="ckHeroBadge">${badgeTxt}</span>
            <button type="button" class="ckSwapBtn" data-account="cancelPending">Trocar plano</button>
          </div>
          <div class="ckHeroPriceRow">
            <div>
              <div class="ckHeroPrice"><b>${amountTxt}</b><span>${cycleTxt}</span></div>
              ${corpPlan ? `<small class="ckHeroSub">Benefício corporativo para até <strong>${corpPlan.max_seats || 10} colaboradores</strong> com painel RH e código exclusivo.</small>` : isAnnual ? `<small class="ckHeroSub">Equivale a apenas <strong>${annualEquiv}/mês</strong> · Você economiza 1 mês</small>` : isTrial ? `<small class="ckHeroSub">${trialDays} dias de acesso por ${trialVal}. Depois segue a mensalidade de <strong>${monthlyVal}/mês</strong>.</small>` : isTest ? `<small class="ckHeroSub">Valor mínimo do Asaas para validar pagamento e liberação automática.</small>` : `<small class="ckHeroSub">Até ${planConfig.monthlyCouponCap || 6} cupons por mês, 1 por loja.</small>`}
            </div>
          </div>
          <div class="ckPerksStrip">
            <span>⚡ Liberação imediata</span>
            <span>🛡 Garantia 7 dias (CDC)</span>
            <span>✓ Sem fidelidade</span>
          </div>
        </section>

        <form class="acPanel acForm ckForm" id="asaasCheckoutForm">
          ${isCorp ? `<div class="ckStepHead"><span>1</span><strong>Nome da empresa contratante</strong></div>
          <input type="text" name="companyName" required minlength="2" maxlength="110" placeholder="Ex.: Construtora Silva Ltda" value="${escapeHTML(myCorpOwned?.company_name || '')}" style="margin-bottom:18px">` : ''}
          <div class="ckStepHead"><span>${isCorp ? '2' : '1'}</span><strong>Escolha como prefere pagar</strong></div>
          <div class="ckPayGrid" role="radiogroup" aria-label="Forma de pagamento">
            ${payOpt('CREDIT_CARD', '💳', 'Cartão de crédito', 'Cobra automático todo mês/ano no Asaas — sem precisar gerar Pix.', 'RECOMENDADO')}
            ${payOpt('PIX', '💠', 'Pix', 'Confirmação instantânea por QR Code. Não renova sozinho.', 'INSTANTÂNEO')}
            ${payOpt('UNDEFINED', '🧾', 'Escolher no Asaas', 'Cartão, Pix ou Boleto direto na fatura segura do Asaas.')}
          </div>

          <div class="ckStepHead" style="margin-top:20px"><span>${isCorp ? '3' : '2'}</span><strong>${isCorp ? 'CNPJ ou CPF do responsável' : 'CPF do titular da cobrança'}</strong></div>
          <div class="ckCpfBox">
            <input type="text" name="cpf" id="ckCpfInput" inputmode="numeric" maxlength="18" required placeholder="${isCorp ? '00.000.000/0001-00 ou CPF' : '000.000.000-00'}" autocomplete="off">
            <span class="ckCpfLock">🔒 Não salvo no banco</span>
          </div>
          <p class="ckCpfNote">Exigência do Asaas / Banco Central para emitir a cobrança. Enviado apenas ao Asaas na hora.</p>

          <button type="submit" class="acMain ckMainCta">Pagar ${amountTxt} com segurança →</button>
          <div class="ckTrustRow">
            <span>🔒 Processado pelo <strong>Asaas</strong></span>
            <span>🏪 100% da compra na loja fica com o lojista</span>
          </div>
          ${action('cancelPending', '← Voltar aos planos')}
        </form>
      </div>`
    }

    if (!publicCorpLoaded) setTimeout(() => syncPublicCorporate(false), 60)
    const corpPlansHtml = (publicCorp.show_plans_on_site && publicCorp.plans.length)
      ? `<div class="corpPlanHead">
          <span class="corpSectBadge">BENEFÍCIO CORPORATIVO B2B</span>
          <h3>Planos Empresariais para sua Equipe</h3>
          <p>Valorize seus colaboradores com até 50% OFF no comércio local — controle total de vagas no Portal Empresarial.</p>
        </div>
        <div class="corpB2bGrid">
          ${publicCorp.plans.map((cp, idx) => {
            const seats = Math.max(1, Number(cp.max_seats) || 10)
            const perEmp = money(((cp.price_cents || 8990) / 100) / seats)
            const feat = idx === 1
            return `<section class="acPanel corpB2bCard${feat ? ' isFeatured' : ''}">
              <div class="corpB2bTop">
                <span class="corpSeatPill">ATÉ ${seats} FUNCIONÁRIOS</span>
                ${feat ? '<span class="corpPopTag">MELHOR CUSTO</span>' : ''}
              </div>
              <strong class="corpB2bName">${escapeHTML(cp.name)}</strong>
              <div class="corpB2bPrice"><b>${money((cp.price_cents || 8990) / 100)}</b><span>/mês</span></div>
              <span class="corpPerEmp">Sai apenas <b>${perEmp}</b> por funcionário</span>
              <ul class="planPerks" style="margin:10px 0 14px">
                <li>Limite travado em até <strong>${seats} colaboradores</strong></li>
                <li>Portal Empresarial exclusivo para gerir a equipe</li>
                <li>Código próprio + remoção imediata de ex-funcionários</li>
                <li>Aumento de vagas depois, se a equipe crescer</li>
              </ul>
              <button type="button" class="${feat ? 'acMain' : 'acLink'}" style="margin-top:auto" data-corp-plan="${escapeHTML(cp.code)}">Contratar para ${seats} funcionários</button>
            </section>`
          }).join('')}
        </div>`
      : ''
    const corpJoinBoxHtml = (publicCorp.allow_employee_signup || getPendingEmpCode())
      ? `<section class="acPanel" style="border-color:#d8c4f8;background:linear-gradient(180deg,#fff,#faf6ff)">
          <strong>🏢 Recebeu credencial individual da sua empresa?</strong>
          <p style="margin:4px 0 10px;font-size:13px">Valide seu <strong>CPF + Código Individual de uso único</strong> enviado pelo RH para liberar seu benefício corporativo:</p>
          <a class="acMain" href="#ativar-empresa">Validar meu CPF e código individual</a>
        </section>`
      : ''

    return `<section class="acPanel acHero">
        ${logo(true)}
        <h2>Como funciona o Clube</h2>
        <p>${planConfig.freeCouponsLimit>0&&!usedAll?'Teste seu 1º cupom grátis! Depois, assine para continuar economizando em todas as lojas parceiras.':'Use descontos exclusivos no comércio local pagando apenas uma mensalidade simbólica — 100% da sua compra na loja fica com o comerciante.'}</p>
        <p class="acFreeTag">${showTrial ? `${trialDays} dias por ${trialVal} · depois ` : ''}${monthlyVal}/mês · Cancele quando quiser · Garantia de 7 dias</p>
      </section>
      ${showTrial ? `<section class="acPanel planCard isFeatured planCardHero">
        <div class="planTop"><span class="planBadge">COMECE AGORA</span><span class="planCycle">${trialDays} dias</span></div>
        <h3 class="planName">Entrada do clube</h3>
        <div class="planPrice"><b>${trialVal}</b><span>/${trialDays} dias</span></div>
        <ul class="planPerks">
          <li>Acesso completo ao clube por ${trialDays} dias</li>
          <li>Depois segue ${publicMonthlyVal}/mês, sem fidelidade</li>
          <li>Vale só na primeira assinatura</li>
        </ul>
        ${action('Trial15', `Começar ${trialDays} dias por ${trialVal}`, true)}
      </section>` : ''}
      ${employeeOn ? `<section class="acPanel"><strong>Convênio ${escapeHTML(commercialOffer?.employee_company || corpDiscount?.company_name || 'da sua empresa')}</strong><p>Sua mensalidade sai por ${monthlyVal}, com 20% de desconto.</p></section>` : ''}
      ${familyOn ? `<section class="acPanel"><strong>Combo família ativo</strong><p>Sua mensalidade sai por ${monthlyVal}, com 10% de desconto.</p></section>` : ''}
      <div class="planGrid">
        <section class="acPanel planCard${showTrial ? '' : ' isFeatured'}">
          <div class="planTop"><span class="planBadge">${employeeOn ? 'CONVENIADO' : familyOn ? 'FAMÍLIA' : 'MAIS POPULAR'}</span><span class="planCycle">Mensal</span></div>
          <h3 class="planName">Plano mensal</h3>
          <div class="planPrice"><b>${monthlyVal}</b><span>/mês</span></div>
          <ul class="planPerks">
            <li>Até ${planConfig.monthlyCouponCap || 6} cupons por mês, 1 por loja</li>
            <li>Cartão automático ou Pix mensal</li>
            <li>Cancele quando quiser (sem multa)</li>
          </ul>
          ${action('Mensal', employeeOn || familyOn ? `Assinar por ${monthlyVal}` : 'Assinar Mensal', !showTrial)}
        </section>
        <section class="acPanel planCard planCardAnnual">
          <div class="planTop"><span class="planBadge isSave">1 MÊS GRÁTIS</span><span class="planCycle">Anual</span></div>
          <h3 class="planName">Plano anual</h3>
          <div class="planPrice"><b>${annualVal}</b><span>/ano</span></div>
          <small class="planEquiv">Equivale a apenas <b>${annualEquiv}/mês</b></small>
          <ul class="planPerks">
            <li>Tudo do plano Mensal por 12 meses</li>
            <li>Garantia de arrependimento (7 dias)</li>
            <li>100% da compra na loja vai ao lojista</li>
          </ul>
          ${action('Anual','Assinar Anual')}
        </section>
      </div>
      <section class="acPanel acFreeBox planTestBox">
        <div>
          <strong class="acGreen">Teste Pix — R$ 5,00</strong>
          <small>Valor mínimo do Asaas para testar pagamento e liberação automática.</small>
        </div>
        <button type="button" class="planTestBtn" data-account="Teste5">Testar R$ 5</button>
      </section>
      ${canUseFreeCoupon()?`<section class="acPanel acFreeBox planTestBox">
        <div>
          <strong class="acGreen">1º cupom grátis disponível</strong>
          <small>Experimente o QR Code real no caixa antes de assinar.</small>
        </div>
        <button type="button" class="planTestBtn" data-account="useFree">Usar grátis</button>
      </section>`:''}
      ${corpJoinBoxHtml}
      ${signed ? familyBoxHtml() : ''}
      ${corpPlansHtml}
      <section class="acPanel acPartnerCta">
        <strong>Empresa ou loja?</strong>
        <p>Loja entra grátis. Empresa pode pagar as vagas ou liberar 20% para o funcionário assinar.</p>
        <a class="acMain" href="#seja-parceiro">Sou loja</a>
        <a class="acLink" href="#beneficio-empresa">Sou empresa</a>
      </section>
      <p class="planTrustNote">🔒 Pagamento processado com segurança pelo <strong>Asaas</strong> · Sem fidelidade · Garantia CDC de 7 dias</p>`
  }
  function nextPerkHtml() {
    const active = offers.filter((o, i) => !o.hiddenByAdmin && o.active !== false && offers.findIndex(x => x.name === o.name) === i)
    if (!active.length) return ''
    const list = active.slice(0, 6)
    const cur = list[perkIdx % list.length]
    const code = typeof getStoreCode === 'function' ? getStoreCode(cur.name) : ''
    const hasLoc = typeof city === 'string' && city !== nationwide
    return `<section class="acPanel nextPerk" id="nextPerkBox" aria-label="Sua próxima vantagem">
      <div class="npHead">
        <span class="npEyebrow">✨ SUA PRÓXIMA VANTAGEM</span>
        <button type="button" class="npLocBtn" data-action="city">${icon('pin')}${hasLoc?escapeHTML(city.split(',')[0]):'Ativar localização'}</button>
      </div>
      <div class="npBody">
        <div class="npImg">${photo(cur)}<span class="npOff">${cur.discount}% OFF</span></div>
        <div class="npInfo">
          <div class="npTitleRow">${code?`<span class="qrCodePill">#${escapeHTML(code)}</span>`:''}<strong>${escapeHTML(cur.name)}</strong></div>
          <small>${escapeHTML(cur.category)} · ${escapeHTML(cur.neighborhood)}${hasLoc?' · '+cur.km+' km':''}</small>
          <p>${escapeHTML(deal(cur))}</p>
          <a class="npCta" href="#empresa/${escapeHTML(cur.id)}">Usar vantagem ${icon('right')}</a>
        </div>
      </div>
      <div class="npDots" role="tablist" aria-label="Trocar loja em destaque">
        ${list.map((_, i) => `<button type="button" data-perk-dot="${i}" aria-label="Ver loja ${i+1}" aria-pressed="${i === (perkIdx % list.length)}"></button>`).join('')}
      </div>
    </section>`
  }
  function startPerkTimer() {
    clearInterval(perkTimer)
    perkTimer = setInterval(() => {
      const box = document.querySelector('#nextPerkBox')
      if (!box) { clearInterval(perkTimer); return }
      if (box.matches(':hover')) return
      perkIdx += 1
      box.outerHTML = nextPerkHtml()
    }, 5000)
  }
  function referralBarHtml() {
    if (signed && !refLoaded) setTimeout(() => syncRealReferrals(false), 120)
    const r = activeRefInfo()
    if (!r.enabled || !r.isLive) return ''
    const total = r.count
    const goal = r.goal
    const earned = Math.floor(total / goal)
    const inCycle = total % goal
    const remaining = goal - inCycle
    const pct = Math.round((inCycle / goal) * 100)
    const inviteUrl = `https://novaes-connect.vercel.app/?ref=${encodeURIComponent(r.code)}#cadastro`
    const waMsg = `Use meu código ${r.code} no Novaes Connect e economize até 50% OFF no comércio local! ${inviteUrl}`
    const maxDots = Math.min(goal, 12)
    const dots = Array.from({ length: maxDots }, (_, i) => {
      const n = i + 1
      const reached = n <= Math.round((inCycle / goal) * maxDots)
      const isGoal = n === maxDots
      return `<span class="refStep${reached ? ' isDone' : ''}${isGoal ? ' isGoal' : ''}">${isGoal ? GIFT_SVG : n}</span>`
    }).join('')
    return `<section class="acPanel refCard" aria-label="Indique amigos e ganhe">
      <div class="refTop">
        <div class="refTitleRow">
          <span class="refIcon" aria-hidden="true">${GIFT_SVG}</span>
          <div>
            <strong>Indique ${goal} amigos = ${escapeHTML(r.rewardLabel)}</strong>
            <small>Faltam <b>${remaining}</b> ${remaining === 1 ? 'amigo' : 'amigos'} para o próximo prêmio</small>
          </div>
        </div>
        <span class="refCountPill">${inCycle} / ${goal}</span>
      </div>
      ${earned > 0 ? `<div class="refEarnedPill">Você já conquistou <b>${earned}× ${escapeHTML(r.rewardLabel)}</b>! (Próximo em ${(earned + 1) * goal} amigos)</div>` : ''}
      <div class="refTrack" role="progressbar" aria-valuenow="${inCycle}" aria-valuemin="0" aria-valuemax="${goal}"><div class="refFill" style="width:${pct}%"></div></div>
      <div class="refSteps" aria-hidden="true">${dots}</div>
      ${r.pending > 0 ? `<p class="refPendingNote">${r.pending} amigo${r.pending === 1 ? '' : 's'} já usou seu código e ${r.pending === 1 ? 'aguarda' : 'aguardam'} confirmação da assinatura.</p>` : ''}
      <div class="refCodeRow">
        <span>Seu código: <b>${escapeHTML(r.code)}</b></span>
        <small>${goal} amigos = 1 prêmio · ${goal * 2} = 2…</small>
      </div>
      <div class="refActions">
        <a class="nc-waBtn refWaBtn" href="https://wa.me/?text=${encodeURIComponent(waMsg)}" target="_blank" rel="noopener noreferrer">Convidar no WhatsApp</a>
        <button type="button" class="refCopyBtn" data-account="copyRefCode">Copiar código</button>
      </div>
      ${r.applied
        ? `<div class="refApplyOk">✓ Código <strong>${escapeHTML(r.applied.code)}</strong> ativado na sua conta (${r.applied.status==='qualified'?'confirmado':'aguardando assinatura'}).</div>`
        : `<div class="refApplyBox">
            <small>Tem o código de um amigo? Ative uma única vez aqui:</small>
            <form class="refApplyForm" data-apply-ref>
              <input type="text" name="code" placeholder="Ex.: NC-AB12CD" maxlength="14" value="${escapeHTML(getPendingRef())}" required>
              <button type="submit">Ativar</button>
            </form>
          </div>`}
    </section>`
  }
  function wallet() {
    if (signed && !billingLoaded) setTimeout(() => syncRealBilling(false), 100)
    if (signed && !economyLoaded) setTimeout(() => syncRealEconomy(false), 120)
    if (signed && !couponAllowanceLoaded) setTimeout(() => syncCouponAllowance(false), 140)
    const endStr = mySubEnd ? new Date(mySubEnd).toLocaleDateString('pt-BR') : new Date(Date.now()+(plan==='Anual'?365:30)*86400000).toLocaleDateString('pt-BR')
    const totalSaved = money(ledger.reduce((s, r) => s + (r.saving || 0), 0) / 100)
    const payStatusLbl = { pending:'Pendente', confirmed:'Pago', overdue:'Atrasado', refunded:'Estornado', canceled:'Cancelado' }
    const payHist = myPayments.length ? `<section class="acPanel">
      <h2 style="font-size:16px;margin:0 0 8px">Histórico de pagamentos</h2>
      ${myPayments.slice(0, 8).map(p => `<div class="acPayRow">
        <div>
          <strong>${p.plan_code==='individual_annual'?'Plano Anual':p.plan_code==='test_pix_5'?'Teste Pix R$ 5':'Plano Mensal'}</strong>
          <small>${escapeHTML(p.billing_type||'PIX')} · ${new Date(p.created_at).toLocaleDateString('pt-BR')}</small>
        </div>
        <div style="text-align:right">
          <b>${money((p.amount_cents||0)/100)}</b><br>
          <span class="acPayPill ${p.status==='confirmed'?'isOk':''}">${payStatusLbl[p.status]||p.status}</span>
        </div>
      </div>`).join('')}
    </section>` : ''
    const out = wrap('Carteirinha e Planos',!signed?join():!hasActivePaidPlan()?plans():`
      <div class="vipCardWrap">
        <article class="vipCard" aria-label="Carteirinha digital Novaes Connect">
          <div class="vipSheen" aria-hidden="true"></div>
          <div class="vipTop">
            ${logo(true)}
            <span class="vipStatusPill"><i></i>${corpBenefit?.active && plan==='Empresarial' ? 'BENEFÍCIO CORPORATIVO' : cancelAtEnd ? 'CANCELA NO FIM' : 'ASSOCIADO ATIVO'}</span>
          </div>
          <div class="vipMid">
            ${avatarVisual('vipAvatar')}
            <div class="vipMember">
              <small>${corpBenefit?.active && plan==='Empresarial' ? escapeHTML(corpBenefit.company_name.toUpperCase()) : 'TITULAR DO CLUBE'}</small>
              <h2>${escapeHTML(corpBenefit?.employee_name || member)}</h2>
              <span class="vipCode">${escapeHTML(memberCodeOf())}${corpBenefit?.active && corpBenefit?.cpf_masked ? ` · CPF ${escapeHTML(corpBenefit.cpf_masked)}` : ''}</span>
            </div>
            <div class="vipChipArea" aria-hidden="true">
              <span class="vipChip"></span>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,.78)" stroke-width="2"><path d="M5 12.5a7 7 0 0 1 0-1M8.5 14.5a4 4 0 0 1 0-5M12 16.5a8 8 0 0 1 0-9"/><path d="M15.5 18a11 11 0 0 1 0-12"/></svg>
            </div>
          </div>
          <div class="vipBottom">
            <div><small>PLANO</small><b>${corpBenefit?.active && plan==='Empresarial' ? 'Empresarial' : 'Individual ' + escapeHTML(plan)}</b></div>
            <div><small>${cancelAtEnd?'ACESSO ATÉ':'VÁLIDA ATÉ'}</small><b>${endStr}</b></div>
            <div><small>BENEFÍCIO</small><b>Até 50% OFF</b></div>
          </div>
        </article>
      </div>
      <section class="walletPassBox">
        <div>
          <strong>Levar a carteirinha no celular</strong>
          <p>O cartão acima continua igual. O passe profissional vai para o Google Wallet ou Apple Wallet, com nome, plano, validade e código.</p>
        </div>
        <div class="walletPassActions">
          <button type="button" class="walletBtn walletBtnGoogle" data-account="addGoogleWallet">Google Wallet</button>
          <button type="button" class="walletBtn walletBtnApple" data-account="addAppleWallet">Apple Wallet</button>
        </div>
        <button type="button" class="walletHow" data-account="walletHow">Como funciona</button>
      </section>
      <div class="vipStats">
        <div class="acPanel"><small>Economia total</small><strong class="acGreen">${totalSaved}</strong></div>
        <div class="acPanel"><small>Cupons neste mês</small><strong>${couponAllowance?.used ?? 0}/${couponAllowance?.cap || planConfig.monthlyCouponCap || 6}</strong></div>
        <div class="acPanel"><small>Status</small><strong class="acGreen">${cancelAtEnd?'Ativo*':'Ativo'}</strong></div>
      </div>
      ${couponMonthNote()}
      ${referralBarHtml()}
      ${nextPerkHtml()}
      ${link('qr','Gerar QR Code agora',true)}
      ${link('economia','Ver minha economia')}
      ${payHist}
      <section class="acPanel subManageCard${cancelAtEnd?' isCancelled':''}">
        <div class="smHead">
          <span class="smDot"></span>
          <div>
            <strong>${corpBenefit?.active && plan==='Empresarial' ? 'Benefício corporativo ativo' : cancelAtEnd ? 'Renovação automática encerrada' : 'Gerenciar assinatura'}</strong>
            <small>${corpBenefit?.active && plan==='Empresarial' ? `Plano custeado pela empresa ${escapeHTML(corpBenefit.company_name)} · Válido até ${endStr}` : cancelAtEnd ? `Acesso liberado até ${endStr}, sem novas cobranças.` : `Sem fidelidade · Plano válido até ${endStr}`}</small>
          </div>
        </div>
        ${corpBenefit?.active && plan==='Empresarial'
          ? `<a class="smLinkBtn" href="#perfil">Ver meu perfil</a>`
          : cancelAtEnd
            ? `<a class="smLinkBtn" href="#perfil">Ver meu perfil e opções de conta</a>`
            : `<div class="smActions">
                <button type="button" class="smCancelBtn" data-account="cancelMySub">Cancelar renovação automática</button>
                <a class="smLinkBtn" href="#perfil">Excluir conta no perfil</a>
              </div>`}
      </section>`)
    if (signed && hasActivePaidPlan()) setTimeout(startPerkTimer, 50)
    return out
  }
  const timeLeft=()=>Math.max(0,Math.ceil((expires-Date.now())/1000))
  const fmtCode = c => String(c || '').replace(/\D/g, '').replace(/(\d{3})(\d{3})/, '$1 $2')
  const fmtClock = s => `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`
  function countdown() {
    clearInterval(timer)
    clearInterval(pollTimer)
    timer=setInterval(()=>{
      const status=document.querySelector('#acClock')
      if(!status || !timeLeft()) {
        clearInterval(timer)
        clearInterval(pollTimer)
        if(status) { activeToken = null; render() }
      } else status.textContent=fmtClock(timeLeft())
    },500)
    if (activeToken?.token_id && typeof supabaseAdapter !== 'undefined') {
      pollTimer = setInterval(async () => {
        if (!activeToken?.token_id || !document.querySelector('#acClock')) {
          clearInterval(pollTimer); return
        }
        try {
          const st = await supabaseAdapter.getLiveQrStatus(activeToken.token_id)
          if (st?.status === 'used') {
            clearInterval(timer); clearInterval(pollTimer)
            confirmed = {
              name: st.store_name,
              offer: st.offer_title,
              originalCents: st.original_cents,
              saving: st.discount_cents,
              finalCents: st.final_cents,
              at: new Date(),
              usedFree: st.used_free_coupon
            }
            if (st.used_free_coupon) freeCouponsUsed = Math.max(1, freeCouponsUsed)
            if (typeof novaesCelebrate !== 'undefined') {
              novaesCelebrate.fire({
                eyebrow: 'ECONOMIA DESBLOQUEADA',
                title: st.store_name || 'Cupom validado!',
                amountCents: st.discount_cents || 0,
                subtitle: 'Desconto confirmado no caixa com sucesso.'
              })
            }
            if (typeof novaesNotify !== 'undefined') {
              novaesNotify.push({
                title: `Cupom validado em ${st.store_name}!`,
                body: `Economia real de ${money((st.discount_cents || 0) / 100)} registrada na sua conta.`,
                url: '#economia',
                kind: 'account'
              })
            }
            activeToken = null; expires = 0; economyLoaded = false
            syncRealEconomy(true)
            syncCouponAllowance(true)
            render()
          } else if (st?.status === 'expired' || st?.status === 'cancelled') {
            clearInterval(timer); clearInterval(pollTimer)
            activeToken = null; expires = 0
            render()
          }
        } catch {}
      }, 3000)
    }
  }
  function qr() {
    const title='Meu QR Code'
    if(!signed) return wrap(title,join())
    if(confirmed) return wrap(title,`<section class="acPanel"><strong class="acGreen">✅ Compra confirmada pelo estabelecimento!</strong><h2>${escapeHTML(confirmed.name)}</h2>
      <p>${confirmed.originalCents?`Original: <b>${money(confirmed.originalCents/100)}</b> · `:''}Economia real: <strong class="acGreen">${money(confirmed.saving/100)}</strong>${confirmed.finalCents?` · Pago: <b>${money(confirmed.finalCents/100)}</b>`:''}.</p>
      <p>O código foi invalidado com segurança.${confirmed.usedFree?' Seu 1º cupom grátis foi utilizado — os próximos exigirão assinatura ativa.':''}</p></section>
      ${link('economia','Ver minha economia',true)}${hasActivePaidPlan()?action('reset','Escolher outra oferta'):link('carteira','Ver planos de assinatura')}`)
    if (signed && !couponAllowanceLoaded) setTimeout(() => syncCouponAllowance(false), 80)
    if(!canGenerateQr()) return wrap(title,plans())
    const visible=offers.filter(o=>!o.hiddenByAdmin && o.active!==false)
    const item=visible.find(o=>o.id===selected) || visible.find(availableNow) || visible[0]
    if(!item) return wrap(title,'<p>Sem ofertas disponíveis.</p>')
    if(activeToken && timeLeft()) {
      const code = activeToken.numeric_code
      const svg = typeof qrSvg !== 'undefined' ? qrSvg.render('NC:' + code, 268) : ''
      const page=wrap(title,`<section class="acPanel acTicket acTicketLive">
        ${activeToken.used_free_coupon?'<span class="acBadgeFree">1º cupom grátis</span>':''}
        <h2>${escapeHTML(activeToken.store_name)}</h2><p>${activeToken.discount_pct}% OFF · ${escapeHTML(activeToken.offer_title)}</p>
        <div class="acQrBox">${svg}</div>
        <strong class="acNumCode">${fmtCode(code)}</strong>
        <p>Válido por <span id="acClock">${fmtClock(timeLeft())}</span></p>
        <p><small>Mostre esta tela no caixa. O código vale uma vez.</small></p>
        ${action('reset','Trocar loja')}</section>`)
      countdown()
      return page
    }
    const isFreeRun = !hasActivePaidPlan()
    const storeMap=new Map()
    for(const o of visible){
      const first=storeMap.get(o.name)
      if(!first || (availableNow(o)&&(!availableNow(first)||o.discount>first.discount)))storeMap.set(o.name,o)
    }
    const uniqueStores=[...storeMap.values()]
    const codeOf = name => (typeof getStoreCode === 'function' ? getStoreCode(name) : '')
    const rawQ = qrStoreQuery.trim()
    const normQ = rawQ.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^#/, '')
    const matchedStores = rawQ
      ? uniqueStores.filter(o => {
          const code = codeOf(o.name)
          const nm = o.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
          const cat = (o.category || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
          return code === normQ || code.includes(normQ) || nm.includes(normQ) || cat.includes(normQ)
        })
      : uniqueStores
    const storeDeals = visible.filter(o => o.name === item.name)
    const blocked = (!isFreeRun && storeUsedThisMonth(item.name)) || (!isFreeRun && couponAllowance && couponAllowance.remaining <= 0)
    if (selected && !qrPickerOpen) {
      return wrap(title,`<section class="acPanel acForm qrFocus">
        ${isFreeRun?'<p class="acGreen"><strong>Cupom grátis disponível</strong></p>':couponMonthNote()}
        ${!isFreeRun && storeUsedThisMonth(item.name)?'<p role="status">Você já usou o cupom desta loja neste mês. Escolha outra loja ou volte no mês que vem.</p>':''}
        ${!isFreeRun && couponAllowance && couponAllowance.remaining <= 0?'<p role="status">Você já usou os cupons deste mês. O saldo volta no dia 1.</p>':''}
        ${expires && !timeLeft()?'<p role="alert">O código expirou. Gere outro para continuar.</p>':''}
        <div class="qrFocusHead">
          <small>${escapeHTML(item.category)} · ${escapeHTML(item.neighborhood)}</small>
          <h2>${escapeHTML(item.name)}</h2>
          <p>${item.discount}% OFF · ${escapeHTML(item.terms)}</p>
        </div>
        ${typeof storeTrust === 'function' ? storeTrust(item) : ''}
        ${storeDeals.length>1?`<div class="qrDealsWrap">${storeDeals.map(o => `<button type="button" class="qrDealBtn${o.id===item.id?' isSel':''}" data-qr-deal="${escapeHTML(o.id)}" ${availableNow(o)?"":"disabled"} aria-pressed="${o.id===item.id}">
          <span><b>${o.discount}% OFF</b> ${escapeHTML(o.terms)}</span>
          ${!availableNow(o)?'<small>Indisponível agora</small>':o.id===item.id?'<small>✓</small>':''}
        </button>`).join('')}</div>`:''}
        <input type="hidden" id="acDeal" value="${escapeHTML(item.id)}">
        <p><small>Mostre o QR no caixa. O código é temporário e de uso único.</small></p>
        ${blocked?'':availableNow(item)?action('generate','Gerar QR Code',true):'<p role="status">Oferta indisponível no momento. Selecione outra.</p>'}
        <button type="button" class="acLink" data-qr-change>Trocar loja</button>
        ${link('carteira','Ver assinatura e carteirinha')}
      </section>`)
    }
    return wrap(title,`<section class="acPanel acForm">
      ${isFreeRun?'<p class="acGreen"><strong>Cupom grátis disponível:</strong> busque pelo nome ou código da loja para gerar seu QR Code real.</p>':couponMonthNote()}
      ${!isFreeRun && storeUsedThisMonth(item.name)?'<p role="status">Você já usou o cupom desta loja neste mês. Escolha outra loja ou volte no mês que vem.</p>':''}
      ${!isFreeRun && couponAllowance && couponAllowance.remaining <= 0?'<p role="status">Você já usou os cupons deste mês. O saldo volta no dia 1.</p>':''}
      ${expires && !timeLeft()?'<p role="alert">O código expirou. Gere outro para continuar.</p>':''}
      <label>1. Buscar estabelecimento (nome ou código)
        <div class="qrSearchWrap">
          ${icon('search')}
          <input type="search" id="acStoreSearch" value="${escapeHTML(qrStoreQuery)}" placeholder="Digite o nome ou código (ex.: 101)" autocomplete="off">
        </div>
      </label>
      <div class="qrStoreList" role="listbox" aria-label="Estabelecimentos encontrados">
        ${matchedStores.length ? matchedStores.slice(0, 6).map(o => {
          const c = codeOf(o.name)
          const isSel = o.name === item.name
          return `<button type="button" class="qrStoreItem${isSel?' isSel':''}" data-qr-pick="${escapeHTML(o.id)}" aria-selected="${isSel}">
            <span class="qrCodePill">#${escapeHTML(c)}</span>
            <span class="qrStoreMeta"><strong>${escapeHTML(o.name)}</strong><small>${escapeHTML(o.category)} · ${escapeHTML(o.neighborhood)}</small></span>
            <b class="qrDisc">${availableNow(o)?o.discount+"% OFF":"Indisponível"}</b>
          </button>`
        }).join('') : '<p class="qrEmpty">Nenhum estabelecimento encontrado. Confira o código ou nome.</p>'}
      </div>
      ${matchedStores.length > 6 ? `<small style="color:#6a5f7a">Mostrando 6 de ${matchedStores.length} lojas. Digite o nome ou código para filtrar.</small>` : ''}
      <div class="qrSelectedBar">
        <small>Loja selecionada:</small>
        <strong><span class="qrCodePill">#${escapeHTML(codeOf(item.name))}</span> ${escapeHTML(item.name)}</strong>
      </div>
      ${typeof storeTrust === 'function' ? storeTrust(item) : ''}
      <div class="qrDealsWrap">
        <small style="font-weight:700;color:#3d3152">2. Escolha o benefício</small>
        ${storeDeals.map(o => `<button type="button" class="qrDealBtn${o.id===item.id?' isSel':''}" data-qr-deal="${escapeHTML(o.id)}" ${availableNow(o)?"":"disabled"} aria-pressed="${o.id===item.id}">
          <span><b>${o.discount}% OFF</b> ${escapeHTML(o.terms)}</span>
          ${!availableNow(o)?'<small>Indisponível agora</small>':o.id===item.id?'<small>✓</small>':''}
        </button>`).join('')}
      </div>
      <input type="hidden" id="acDeal" value="${escapeHTML(item.id)}">
      <p><small>O código gerado é individual, temporário e de uso único (sem dados pessoais dentro do QR Code).</small></p>
      ${!isFreeRun && storeUsedThisMonth(item.name)?'':!isFreeRun && couponAllowance && couponAllowance.remaining <= 0?'':availableNow(item)?action('generate','Gerar QR Code',true):'<p role="status">Oferta indisponível no momento. Selecione outra.</p>'}${link('carteira','Ver assinatura e carteirinha')}</section>`)
  }

  function simulator(){
    const fee=Number(planConfig.monthlyCents)
    const valid=Number.isSafeInteger(fee)&&fee>=0
    return wrap('Vale a pena assinar?',`
      <section class="acPanel acForm ncClub">
        <h2>Seu mês no clube</h2>
        <p>Mensalidade de referência · ${valid?money(fee/100):'Indisponível'}</p>
        <label>Valor médio por compra (R$)<input id="simAmount" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal" value="60"></label>
        <label>Compras por mês<input id="simCount" type="number" min="1" max="365" value="4"></label>
        <label>Desconto médio (%)<input id="simRate" type="number" min="1" max="100" value="20"></label>
        <output id="simResult" aria-live="polite">${valid?project(60,4,20,fee):'Preço indisponível.'}</output>
        <small>Estimativa para compras elegíveis. Confira limites e regras de cada oferta. O cálculo não inclui promoções de adesão.</small>
      </section>${link('explorar','Escolher ofertas',true)}${link('carteira','Conhecer os planos')}`)
  }
  function project(amount,count,rate,fee){
    const each=Math.round(Math.round(amount*100)*rate/100)
    const total=each*count
    const target=each?Math.ceil(fee/each):null
    return `<b>Saldo mensal estimado ${money((total-fee)/100)}</b><p>Desconto total de ${money(total/100)} antes da mensalidade.</p>${target?`A partir de ${target} compra${target===1?'':'s'}, o desconto cobre o plano.`:''}`
  }
  document.addEventListener('input',e=>{
    if(!e.target.closest('.ncClub')||!main.querySelector('#simResult'))return
    const inputs=Array.from(main.querySelectorAll('.ncClub input'))
    const fee=Number(planConfig.monthlyCents)
    main.querySelector('#simResult').innerHTML=inputs.every(i=>i.value&&i.validity.valid)&&Number.isSafeInteger(fee)&&fee>=0?
      project(...inputs.map(i=>i.valueAsNumber),fee):'Confira os valores e preencha todos os campos.'
  })
  const prefKey=field=>'novaes.club.'+(signed&&memberUid?memberUid:'guest')+'.'+field
  function pref(field){
    try{return Number(localStorage.getItem(prefKey(field)))||0}catch{return 0}
  }
  function monthlyTarget(rows){
    const goal=pref('goal')
    const cents=rows.reduce((n,r)=>n+r.saving,0)
    return `<section class="acPanel ncClub"><h2>Meta mensal</h2>
      ${goal>0&&economyLoaded&&signed?`<progress aria-label="Meta do mês" max="${goal}" value="${Math.min(goal,cents)}"></progress>
      <b>${money(cents/100)} de ${money(goal/100)}</b>
      <p>${cents>=goal?'Meta alcançada!':'Faltam '+money((goal-cents)/100)+' neste mês.'}</p>`:
      '<p>O progresso usa apenas compras validadas da sua conta.</p>'}
      ${signed?`<form class="acForm" data-club="goal"><label>Quanto quer economizar por mês (R$)?<input name="amount" type="number" min="0.01" step="0.01" max="1000000" required value="${goal?(goal/100).toFixed(2):''}"></label>
      <button class="acMain">Salvar meta neste navegador</button></form>` : link('login','Entrar para definir a meta')}
    </section>`
  }
  function birthday(){
    const month=pref('birthday')
    const months=Array.from({length:12},(_,i)=>new Date(2020,i,1).toLocaleString('pt-BR',{month:'long'}))
    return wrap('Aniversariante do mês',`<section class="acPanel ncClub">
      <h2>Um presente no seu mês</h2>
      <p>Prévia opcional. Guardamos apenas o mês neste navegador, sem dia ou ano. Escolha “Não participar” para apagar.</p>
      <form class="acForm" data-club="birthday"><label>Mês do aniversário<select name="amount"><option value="0">Não participar</option>${months.map((m,i)=>`<option value="${i+1}" ${month===i+1?'selected':''}>${m}</option>`).join('')}</select></label>
      <button class="acMain">Salvar preferência</button></form></section>
      ${month?`<section class="acPanel ncClub"><b>Campanha demonstrativa · ${months[month-1]}</b>
        <h2>${month===new Date().getMonth()+1?'Parabéns pelo seu mês!':'Prepare sua comemoração'}</h2>
        <p>Exemplo de presente para o mês escolhido — uma sobremesa na compra do prato principal. Sem validade comercial.</p>${link('explorar','Explorar o catálogo')}</section>`:''}`)
  }
  document.addEventListener('submit',e=>{
    const field=e.target.dataset.club
    if(!field)return
    e.preventDefault()
    const amount=Number(e.target.elements.amount.value)
    try{
      if(!amount)localStorage.removeItem(prefKey(field))
      else localStorage.setItem(prefKey(field),String(field==='goal'?Math.round(amount*100):amount))
      render()
      notice('Preferência atualizada',amount?'Salva neste navegador.':'Mês removido deste navegador.')
    }catch{notice('Não foi possível salvar','Confira as permissões de armazenamento do navegador.')}
  })
  function invitations(){
    const r=activeRefInfo()
    if(!signed)return wrap('Indique e ganhe',`<section class="acPanel"><p>Entre para consultar seu código e acompanhar as indicações. Apenas assinaturas confirmadas contam para a meta.</p>${link('login','Entrar',true)}</section>`)
    return wrap('Indique e ganhe',`
      <section class="acPanel"><h2>Suas indicações</h2>
      ${!r.isLive?'<p>Dados ainda indisponíveis. Atualize para consultar o servidor.</p>':!r.enabled?'<p>Campanha indisponível.</p>':
       `<p>${r.count} confirmadas · ${r.pending} pendentes</p><small>Apenas assinaturas pagas confirmadas contam. O servidor determina a liberação da recompensa.</small>`}
      <button class="acLink" type="button" data-refresh-ref>Atualizar indicações</button></section>${referralBarHtml()}`)
  }
  document.addEventListener('click',async e=>{
    const btn=e.target.closest('[data-refresh-ref]')
    if(!btn)return
    btn.disabled=true
    btn.textContent='Consultando…'
    await syncRealReferrals(true)
    if(btn.isConnected){btn.disabled=false;btn.textContent='Falha ao atualizar. Tentar novamente'}
  })
  function economy() {
    if (signed && !economyLoaded) setTimeout(() => syncRealEconomy(false), 60)
    const sum=rows=>money(rows.reduce((total,r)=>total+(r.saving||0),0)/100)
    const today=new Date()
    const year=ledger.filter(r=>r.at.getFullYear()===today.getFullYear())
    const month=year.filter(r=>r.at.getMonth()===today.getMonth())
    return wrap('Minha economia',`
      <section class="acPanel acHero"><p>${signed?'Economia total validada':'Economia do clube'}</p><strong class="acTotal">${sum(ledger)}</strong>
      <p>${signed?'Valores reais confirmados pelos estabelecimentos no servidor.':'Entre na sua conta para acompanhar sua economia real.'}</p></section>
      <div class="acStats">${[['Neste mês',sum(month)],['Neste ano',sum(year)],['Benefícios',ledger.length],['Empresas',new Set(ledger.map(r=>r.name)).size]].map(([label,value])=>`<div class="acPanel"><p>${label}</p><strong>${value}</strong></div>`).join('')}</div>
      ${monthlyTarget(month)}${link('simulador','Vale a pena assinar?')}${signed?referralBarHtml():''}
      <details class="acPanel acForm"><summary>Comparar economia e mensalidade</summary>
      <label>Mensalidade (R$)<input type="number" min="0" step="0.01" id="monthlyFee" value="${(planConfig.monthlyCents/100).toFixed(2)}"></label>
      <output id="netSaving" aria-live="polite">Informe o valor do plano para comparar com sua economia deste mês.</output></details>
      <h2>Histórico de compras validadas</h2>${ledger.map(r=>`<section class="acPanel"><strong>${escapeHTML(r.name)}</strong>${r.offer?`<p>${escapeHTML(r.offer)}</p>`:''}<p><small>${r.at.toLocaleString('pt-BR')}</small></p><p>Original ${money((r.originalCents||0)/100)} · Desconto <b class="acGreen">−${money((r.saving||0)/100)}</b> · Final <b>${money((r.finalCents||0)/100)}</b></p></section>`).join('') || `<p>${signed?'Você ainda não tem compras validadas.':'Entre ou crie sua conta para usar benefícios.'}</p>`}
      ${action('reset',signed?'Gerar novo QR Code':'Conhecer benefícios',true)}${link('explorar','Explorar ofertas')}`)
  }
  document.addEventListener('change', e => {
    if (e.target.matches('#asaasCheckoutForm input[name="billingType"]')) {
      document.querySelectorAll('.ckPayOpt').forEach(lbl => lbl.classList.toggle('isSel', lbl.contains(e.target)))
    }
  })
  document.addEventListener('input',e=>{
    if (e.target.id === 'empCompanySearchInput') {
      empCompanyQuery = e.target.value
      const list = document.getElementById('empCompanyList')
      if (list) {
        const q = String(empCompanyQuery || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
        const matches = empCompanies.filter(c => !q || String(c.company_name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(q)).slice(0, 12)
        list.innerHTML = matches.length
          ? matches.map(c => `<button type="button" class="nvCompOption" data-emp-pick-comp="${escapeHTML(c.id)}" data-emp-pick-name="${escapeHTML(c.company_name)}">🏢 <span>${escapeHTML(c.company_name)}</span></button>`).join('')
          : '<small class="nvCompEmpty">Nenhuma empresa encontrada com esse nome.</small>'
      }
      return
    }
    if (e.target.id === 'empActCpfInput') {
      e.target.value = formatCpfConsumer(e.target.value)
      const digits = e.target.value.replace(/\D/g, '')
      const badge = document.getElementById('empFoundBadge')
      if (digits.length === 11 && isValidCpfConsumer(digits) && empSelectedCompanyId && typeof supabaseAdapter !== 'undefined' && supabaseAdapter.checkEmployeeByCompanyCpf) {
        supabaseAdapter.checkEmployeeByCompanyCpf(empSelectedCompanyId, digits).then(res => {
          empCpfVerified = !!res?.ok
          if (badge) {
            badge.hidden = !empCpfVerified
            if (res?.ok && res?.already_active) {
              badge.textContent = '✓ Vínculo já ativo nesta empresa! Entre com seu e-mail e senha.'
            } else if (res?.ok) {
              badge.textContent = `✓ Vínculo encontrado em ${res.company_name}! Confirme seu e-mail do RH e crie sua senha.`
            }
          }
        }).catch(() => {})
      } else {
        empCpfVerified = false
        if (badge) badge.hidden = true
      }
      return
    }
    if (e.target.id === 'ckCpfInput') {
      let d = e.target.value.replace(/\D/g, '').slice(0, 14)
      if (d.length <= 11) {
        d = d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2')
      } else {
        d = d.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2')
      }
      e.target.value = d
      return
    }
    if(e.target.id==='acStoreSearch') {
      qrStoreQuery = e.target.value
      const qClean = qrStoreQuery.trim().replace(/^#/, '')
      if (/^\d{3,}$/.test(qClean) && typeof getStoreCode === 'function') {
        const exact = offers.find(o => getStoreCode(o.name) === qClean)
        if (exact) selected = exact.id
      }
      render()
      const el = document.querySelector('#acStoreSearch')
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length) }
      return
    }
    if(e.target.id!=='monthlyFee')return
    const today=new Date()
    const total=ledger.filter(r=>r.at.getMonth()===today.getMonth()&&r.at.getFullYear()===today.getFullYear()).reduce((n,r)=>n+r.saving,0)
    const balance=total-Math.round(e.target.valueAsNumber*100)
    document.querySelector('#netSaving').textContent=e.target.validity.valid&&Number.isSafeInteger(balance)?
      'Saldo simulado neste mês: '+money(balance/100):'Informe uma mensalidade válida.'
  })
  document.addEventListener('submit',event=>{
    const form=event.target
    if (form.matches('[data-apply-ref]')) {
      event.preventDefault()
      if (!signed) { notice('Entre na conta', '<p>Faça login para ativar o código de indicação.</p>'); return }
      const code = form.elements.code.value.trim().toUpperCase()
      if (!code) return
      if (typeof pageLoader !== 'undefined') pageLoader.show('Validando código de indicação…')
      supabaseAdapter.applyReferralCode(code).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (res?.ok) {
          setPendingRef('')
          refLoaded = false
          syncRealReferrals(true)
          notice('Código ativado! 🎉', `<p>${escapeHTML(res.message || 'Código registrado com sucesso.')}</p>`)
        } else {
          notice('Não foi possível ativar', `<p>${escapeHTML(res?.error || 'Confira o código e tente novamente.')}</p>`)
        }
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        notice('Erro ao validar', `<p>${escapeHTML(publicErrorText(err, 'Tente novamente em instantes.'))}</p>`)
      })
      return
    }
    if (form.id === 'joinFamilyForm') {
      event.preventDefault()
      if (!signed) { notice('Entre na conta', '<p>Faça login para ativar o combo família.</p>'); return }
      const code = form.elements.code.value.trim().toUpperCase()
      if (!code) return
      supabaseAdapter.joinFamilyWithCode(code).then(res => {
        if (res?.ok) {
          commercialLoaded = false
          syncCommercialOffer(true).then(() => render())
          notice('Combo família ativado', `<p>${escapeHTML(res.message || 'Desconto de 10% liberado.')}</p>`)
        } else notice('Não foi possível ativar', `<p>${escapeHTML(res?.error || 'Confira o código.')}</p>`)
      }).catch(err => notice('Erro', `<p>${escapeHTML(publicErrorText(err, 'Tente novamente.'))}</p>`))
      return
    }
    if (form.id === 'activateEmpLoggedForm') {
      event.preventDefault()
      const errBox = form.querySelector('#empActError')
      const showErr = msg => { if (errBox) { errBox.hidden = false; errBox.textContent = msg } else notice('Confira os dados', `<p>${escapeHTML(msg)}</p>`) }
      if (errBox) errBox.hidden = true
      const companyId = String(form.elements.companyId?.value || '').trim()
      const cpf = form.elements.cpf.value.replace(/\D/g, '')
      if (!companyId) return showErr('Selecione sua empresa na lista.')
      if (!isValidCpfConsumer(cpf)) return showErr('CPF inválido. Confira os 11 dígitos informados.')
      if (typeof pageLoader !== 'undefined') pageLoader.show('Validando empresa e CPF…')
      supabaseAdapter.activateEmployeeByCompanyCpf(companyId, cpf, memberEmail).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (res?.ok) {
          empSelectedCompanyId = ''; empSelectedCompanyName = ''; empCpfVerified = false
          corpOwnedLoaded = false; billingLoaded = false; commercialLoaded = false
          Promise.all([syncMyCorporate(true), syncRealBilling(true), syncCommercialOffer(true)]).then(() => {
            go('carteira')
          })
          if (typeof novaesCelebrate !== 'undefined') {
            novaesCelebrate.fire({
              eyebrow: 'BENEFÍCIO CORPORATIVO ATIVO',
              title: res.company_name || 'Acesso liberado!',
              subtitle: 'Sua carteirinha empresarial já está liberada!'
            })
          }
          notice('Acesso liberado! 🎉', `<p>${escapeHTML(res.message || 'Seu CPF foi confirmado e o benefício empresarial está ativo.')}</p>`)
        } else {
          showErr(res?.error || 'Não encontramos este CPF e e-mail nesta empresa.')
        }
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        showErr(publicErrorText(err, 'Erro ao validar CPF. Tente novamente.'))
      })
      return
    }
    if (form.id === 'activateEmpGuestForm') {
      event.preventDefault()
      const errBox = form.querySelector('#empActError')
      const showErr = msg => { if (errBox) { errBox.hidden = false; errBox.textContent = msg } else notice('Confira os dados', `<p>${escapeHTML(msg)}</p>`) }
      if (errBox) errBox.hidden = true
      const companyId = String(form.elements.companyId?.value || '').trim()
      const cpf = form.elements.cpf.value.replace(/\D/g, '')
      const emailVal = form.elements.email.value.trim().toLowerCase()
      const passVal = form.elements.password.value
      const phoneVal = form.elements.phone?.value?.trim() || ''

      if (!companyId) return showErr('Selecione sua empresa na lista.')
      if (!isValidCpfConsumer(cpf)) return showErr('CPF inválido. Digite os 11 números corretos do seu CPF.')
      if (!emailVal || !emailVal.includes('@')) return showErr('Informe o e-mail cadastrado pelo RH.')
      if (!empAuthHasAccount && !strongPassword(passVal)) {
        return showErr('Crie uma senha com pelo menos 8 caracteres, letra e número.')
      }

      if (typeof pageLoader !== 'undefined') pageLoader.show('Conferindo vínculo na empresa…')
      ;(async () => {
        try {
          const check = await supabaseAdapter.checkEmployeeByCompanyCpf(companyId, cpf)
          if (!check?.ok) {
            if (typeof pageLoader !== 'undefined') pageLoader.hide()
            showErr(check?.error || 'Não encontramos este CPF cadastrado por esta empresa.')
            return
          }
          if (check.already_active && !empAuthHasAccount) {
            empAuthHasAccount = true
          }
          const empName = emailVal.split('@')[0]
          if (typeof pageLoader !== 'undefined') pageLoader.show(empAuthHasAccount ? 'Entrando e vinculando CPF…' : 'Criando seu acesso empresarial…')
          let authRes = null
          if (empAuthHasAccount) {
            authRes = await supabaseAdapter.signIn(emailVal, passVal)
          } else {
            try {
              authRes = await supabaseAdapter.signUp(emailVal, passVal, {
                full_name: empName,
                phone: phoneVal,
                city: city === 'Todo o Brasil' ? 'Nova Santa Rita, RS' : city
              })
            } catch (signUpErr) {
              authRes = await supabaseAdapter.signIn(emailVal, passVal).catch(() => { throw signUpErr })
            }
          }
          if (!authRes?.access_token) {
            if (typeof pageLoader !== 'undefined') pageLoader.hide()
            notice('Confirme seu e-mail', `<p>Enviamos um link de confirmação para <strong>${escapeHTML(emailVal)}</strong>. Após confirmar, volte em <strong>#ativar-empresa</strong> para concluir seu acesso.</p>`)
            return
          }
          const uid = authRes?.user?.id || supabaseAdapter.getAuthSession?.()?.user?.id || ''
          member = empName
          memberEmail = emailVal
          memberUid = uid
          signed = true
          memberAvatar = loadLocalAvatar()
          const legalVer = (typeof legalDocs !== 'undefined' && legalDocs.termsVersion) || '1.3'
          if (uid && !empAuthHasAccount) {
            supabaseAdapter.recordTermsAcceptance?.(uid, ['terms', 'privacy', 'age_18_plus'], legalVer).catch(() => {})
          }
          const act = await supabaseAdapter.activateEmployeeByCompanyCpf(companyId, cpf, emailVal)
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          if (!act?.ok) {
            showErr(act?.error || 'Não encontramos este CPF e e-mail juntos nesta empresa.')
            return
          }
          empSelectedCompanyId = ''; empSelectedCompanyName = ''; empCpfVerified = false
          corpOwnedLoaded = false; billingLoaded = false; commercialLoaded = false
          await Promise.all([syncMyCorporate(true), syncRealBilling(true), syncCommercialOffer(true)])
          document.dispatchEvent(new Event('novaes-auth'))
          if (typeof novaesCelebrate !== 'undefined') {
            novaesCelebrate.fire({
              eyebrow: 'BENEFÍCIO CORPORATIVO',
              title: act.company_name || check.company_name || 'Bem-vindo ao Clube!',
              subtitle: 'Sua carteirinha empresarial já está liberada!'
            })
          }
          go('carteira')
        } catch (err) {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          showErr(friendlyAuthError(err, empAuthHasAccount ? 'login' : 'cadastro'))
        }
      })()
      return
    }
    if(form.id==='asaasCheckoutForm') {
      event.preventDefault()
      const cpf = form.elements.cpf.value.replace(/\D/g, '')
      const billingType = form.elements.billingType.value
      const companyName = form.elements.companyName?.value?.trim() || ''
      if (typeof pageLoader !== 'undefined') pageLoader.show('Gerando cobrança segura no Asaas…')
      supabaseAdapter.createAsaasCheckout({ planCode: selectedPlanCode, billingType, cpf, companyName })
        .then(res => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          activeCheckout = res
          paymentStatus = 'pending'
          plan = selectedPlanCode === 'individual_annual' ? 'Anual' : selectedPlanCode === 'trial_15' ? '15 dias' : selectedPlanCode.startsWith('corporate_') ? 'Empresarial' : 'Mensal'
          selectedPlanCode = ''
          render()
        })
        .catch(err => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          notice('Não foi possível gerar', `<p>${escapeHTML(publicErrorText(err, 'Confira o CPF informado e tente novamente.'))}</p>`)
        })
      return
    }
    if(form.id==='editProfileForm') {
      event.preventDefault()
      const hasSb = typeof supabaseAdapter !== 'undefined' && supabaseAdapter.isConfigured()
      const fullName = String(form.elements.fullName?.value || '').trim()
      const phone = String(form.elements.phone?.value || '').trim()
      const newCity = String(form.elements.city?.value || '').trim()
      const newNb = String(form.elements.neighborhood?.value || '').trim()
      if (fullName.length < 2) return notice('Nome inválido', '<p>Digite seu nome completo com pelo menos 2 letras.</p>')
      const applyLocal = () => {
        member = fullName
        memberPhone = phone
        memberCity = newCity
        memberNeighborhood = newNb
        save()
      }
      if (!hasSb || !supabaseAdapter.getAuthSession?.()?.user?.id) {
        applyLocal()
        notice('Perfil atualizado!', '<p>Seus dados foram atualizados neste dispositivo.</p>')
        render()
        return
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show('Salvando seu perfil…')
      supabaseAdapter.updateMyProfile({ full_name: fullName, phone, city: newCity, neighborhood: newNb })
        .then(() => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          applyLocal()
          notice('Perfil atualizado! ✅', `<p>Seus dados foram salvos com sucesso, <strong>${escapeHTML(fullName)}</strong>.</p>`)
          render()
        })
        .catch(err => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          notice('Não foi possível salvar', `<p>${escapeHTML(publicErrorText(err, 'Tente novamente em instantes.'))}</p>`)
        })
      return
    }
    if(form.id==='lgpdReqForm') {
      event.preventDefault()
      const hasSb = typeof supabaseAdapter !== 'undefined' && supabaseAdapter.isConfigured()
      const sbUser = hasSb ? supabaseAdapter.getAuthSession?.()?.user : null
      if (!sbUser?.id) return notice('Entre na conta','<p>Faça login para enviar uma solicitação LGPD autenticada.</p>')
      const requestType = form.elements.requestType.value
      const details = form.elements.details.value.trim()
      if (typeof pageLoader!=='undefined') pageLoader.show('Registrando protocolo LGPD…')
      supabaseAdapter.createPrivacyRequest({ userId: sbUser.id, email: memberEmail || sbUser.email, requestType, details })
        .then(rows => {
          if (typeof pageLoader!=='undefined') pageLoader.hide()
          const proto = Array.isArray(rows) && rows[0]?.protocol ? rows[0].protocol : 'registrado'
          const due = Array.isArray(rows) && rows[0]?.due_at ? new Date(rows[0].due_at).toLocaleDateString('pt-BR') : 'em até 15 dias'
          supabaseAdapter.logAccessEvent?.('lgpd_request_created', 'privacy_request', proto, { request_type: requestType })
          notice('Protocolo gerado!', `<p>Sua solicitação LGPD foi registrada com o protocolo <strong>${escapeHTML(proto)}</strong>.</p><p>Prazo máximo de resposta: <strong>${escapeHTML(due)}</strong> (Art. 19 da LGPD).</p>`)
        })
        .catch(() => {
          if (typeof pageLoader!=='undefined') pageLoader.hide()
          notice('Não foi possível enviar','<p>Verifique sua conexão ou tente novamente em instantes.</p>')
        })
      return
    }
    if(!form.dataset.auth) return
    event.preventDefault()
    const mode = form.dataset.auth
    const emailVal = form.elements.email?.value?.trim() || ''
    const passVal = form.elements.password?.value || ''
    const nameVal = form.elements.fullName?.value?.trim() || ''
    const phoneVal = form.elements.phone?.value?.trim() || ''
    const cityVal = form.elements.city?.value?.trim() || ''
    const neighVal = form.elements.neighborhood?.value?.trim() || ''
    const refInputVal = form.elements.refCode?.value?.trim().toUpperCase() || ''
    const corpCompanyVal = form.elements.corpCompanyId?.value || ''
    const corpCodeVal = form.elements.corpCode?.value?.trim().toUpperCase() || ''
    if (mode === 'cadastro' && refInputVal) setPendingRef(refInputVal)
    const hasSb = typeof supabaseAdapter !== 'undefined' && supabaseAdapter.isConfigured()

    if(mode==='recuperar') {
      if(!hasSb) return notice('Indisponível','<p>A recuperação de senha está indisponível agora. Tente de novo em instantes.</p>')
      if(typeof pageLoader!=='undefined') pageLoader.show('Enviando link de recuperação…')
      supabaseAdapter.request('/auth/v1/recover',{method:'POST',useUserToken:false,body:JSON.stringify({email:emailVal})})
        .then(()=>{ if(typeof pageLoader!=='undefined') pageLoader.hide(); form.reset(); go('login'); notice('E-mail enviado','<p>Se este e-mail estiver cadastrado, enviamos um link para redefinir sua senha.</p>') })
        .catch(()=>{ if(typeof pageLoader!=='undefined') pageLoader.hide(); form.reset(); go('login'); notice('Solicitação recebida','<p>Se este e-mail estiver cadastrado, enviamos um link para redefinir sua senha.</p>') })
      return
    }
    if (mode === 'login') {
      const wait = loginLockLeft()
      if (wait > 0) {
        showAuthError(form, `Muitas tentativas. Espere ${wait} segundo${wait===1?'':'s'} e tente de novo.`)
        return
      }
    }
    if (mode === 'cadastro' && !strongPassword(passVal)) {
      showAuthError(form, 'Use pelo menos 8 caracteres, com letra e número.')
      return
    }
    if(hasSb) {
      if(typeof pageLoader!=='undefined') pageLoader.show(mode==='cadastro'?'Criando sua conta…':'Entrando…')
      const req = mode==='cadastro'
        ? supabaseAdapter.signUp(emailVal, passVal, { full_name: nameVal, phone: phoneVal, city: cityVal, neighborhood: neighVal })
        : supabaseAdapter.signIn(emailVal, passVal)
      req.then(res => {
        if(typeof pageLoader!=='undefined') pageLoader.hide()
        const legalVer = (typeof legalDocs !== 'undefined' && legalDocs.termsVersion) || '1.1'
        if(mode==='cadastro' && !res?.access_token) {
          try { localStorage.setItem('novaes.pendingAccept', JSON.stringify({ email: emailVal, version: legalVer })) } catch {}
          form.reset()
          go('login')
          notice('Confirme seu e-mail','<p>Enviamos um link de confirmação para <strong>'+escapeHTML(emailVal)+'</strong>. Abra o e-mail, confirme a conta e só então volte aqui para entrar. Se não achar, olhe o spam.</p>')
          return
        }
        member = nameVal || res?.user?.user_metadata?.full_name || emailVal.split('@')[0]
        memberEmail = emailVal
        signed = true
        const uid = res?.user?.id || supabaseAdapter.getAuthSession?.()?.user?.id
        memberUid = uid || ''
        memberAvatar = loadLocalAvatar()
        if (uid) {
          syncProfileAvatar()
          let hasPending = false
          try {
            const p = JSON.parse(localStorage.getItem('novaes.pendingAccept') || 'null')
            if (p && p.email === emailVal) { hasPending = true; localStorage.removeItem('novaes.pendingAccept') }
          } catch {}
          if (mode === 'cadastro' || hasPending) {
            supabaseAdapter.recordTermsAcceptance?.(uid, ['terms', 'privacy', 'age_18_plus'], legalVer).catch(() => {})
          }
          const pendRef = getPendingRef()
          if (pendRef) {
            supabaseAdapter.applyReferralCode?.(pendRef).then(r => { if (r?.ok) setPendingRef('') }).catch(() => {})
          }
          if (mode === 'cadastro' && corpCodeVal) {
            supabaseAdapter.joinCompanyWithCode?.(corpCompanyVal || null, corpCodeVal).then(cr => {
              if (cr?.ok) {
                corpOwnedLoaded = false; billingLoaded = false
                syncMyCorporate(true); syncRealBilling(true)
              } else if (cr?.error) {
                notice('Aviso sobre o código empresarial', `<p>Sua conta foi criada, mas o código da empresa não pôde ser ativado: <strong>${escapeHTML(cr.error)}</strong></p>`)
              }
            }).catch(() => {})
          }
          corpOwnedLoaded = false
          syncMyCorporate(true)
          refLoaded = false
          syncRealReferrals(true)
          supabaseAdapter.logAccessEvent?.(mode === 'cadastro' ? 'consumer_signup' : 'consumer_login', 'profile', uid, {})
        }
        economyLoaded = false
        syncRealEconomy(true)
        clearLoginFails()
        form.reset()
        document.dispatchEvent(new Event('novaes-auth'))
        go(selected ? 'qr' : 'carteira')
      }).catch(err => {
        if(typeof pageLoader!=='undefined') pageLoader.hide()
        const msg = friendlyAuthError(err, mode)
        if (mode === 'login' && !/conexão|internet/i.test(msg)) {
          bumpLoginFails()
          lockLoginIfNeeded()
          const wait = loginLockLeft()
          showAuthError(form, wait > 0 ? `Muitas tentativas. Espere ${wait} segundos e tente de novo.` : msg)
          return
        }
        showAuthError(form, msg)
      })
      return
    }
    if(nameVal) member = nameVal
    if(emailVal) memberEmail = emailVal
    form.reset()
    signed=true
    go(selected?'qr':'carteira')
  })
  document.addEventListener('change',event=>{
    if(event.target.id==='acAvatarFile') {
      const file = event.target.files?.[0]
      if (!file) return
      compressAvatarFile(file, dataUrl => {
        saveAvatar(dataUrl)
        notice('Foto atualizada!', '<p>Sua foto já aparece no seu perfil e na sua carteirinha digital.</p>')
        render()
      })
      event.target.value = ''
      return
    }
    if(event.target.id==='acDeal') selected=event.target.value
    if(event.target.id==='acStore') {
      selected=event.target.value
      render()
      document.querySelector('#acDeal')?.focus()
    }
  })
  document.addEventListener('click',async event=>{
    const passToggle = event.target.closest('[data-toggle-pass]')
    if (passToggle && passToggle.classList.contains('acPassToggle')) {
      event.preventDefault()
      const input = passToggle.parentElement?.querySelector('input')
      if (!input) return
      const show = input.type === 'password'
      input.type = show ? 'text' : 'password'
      passToggle.textContent = show ? 'Ocultar' : 'Mostrar'
      passToggle.setAttribute('aria-pressed', show ? 'true' : 'false')
      return
    }
    const perkDot = event.target.closest('[data-perk-dot]')?.dataset.perkDot
    if (perkDot !== undefined) {
      perkIdx = Number(perkDot) || 0
      const box = document.querySelector('#nextPerkBox')
      if (box) box.outerHTML = nextPerkHtml()
      startPerkTimer()
      return
    }
    const pickStore = event.target.closest('[data-qr-pick]')?.dataset.qrPick
    if (pickStore) { selected = pickStore; qrPickerOpen = false; render(); return }
    const pickDeal = event.target.closest('[data-qr-deal]')?.dataset.qrDeal
    if (pickDeal) { selected = pickDeal; render(); return }
    if (event.target.closest('[data-qr-change]')) { qrPickerOpen = true; render(); return }
    const key=event.target.closest('[data-account]')?.dataset.account
    if(!key) return
    if(Object.hasOwn(info,key)) {
      const [title, body] = info[key]
      notice(title, typeof body === 'function' ? body() : body)
      if (key === 'lgpd' && signed && typeof supabaseAdapter !== 'undefined' && supabaseAdapter.listMyPrivacyRequests) {
        const uid = supabaseAdapter.getAuthSession?.()?.user?.id
        const box = document.querySelector('#lgpdReqHistory')
        if (uid && box) {
          supabaseAdapter.listMyPrivacyRequests(uid).then(rows => {
            if (!box.isConnected) return
            const statusLbl = { open: 'Aberto', in_progress: 'Em análise', done: 'Concluído' }
            box.innerHTML = Array.isArray(rows) && rows.length
              ? `<strong>Meus protocolos (${rows.length})</strong>` + rows.map(r =>
                  `<div style="border-top:1px solid #ece5f6;padding:8px 0;font-size:13px"><b>${escapeHTML(r.protocol)}</b> · ${escapeHTML(r.request_type)} · <span>${statusLbl[r.status]||r.status}</span><br><small>Prazo: ${new Date(r.due_at).toLocaleDateString('pt-BR')}${r.admin_response ? ' · Resposta: '+escapeHTML(r.admin_response) : ''}</small></div>`
                ).join('')
              : '<small>Nenhuma solicitação enviada ainda.</small>'
          }).catch(() => { if (box.isConnected) box.innerHTML = '<small>Não foi possível carregar o histórico agora.</small>' })
        }
      }
      return
    }
    switch(key) {
      case 'scheduleDelete': {
        const endIso = planEndDate().toISOString()
        saveDeletionDate(endIso)
        if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.getAuthSession?.()?.user?.id) {
          const uid = supabaseAdapter.getAuthSession().user.id
          supabaseAdapter.request(`/rest/v1/profiles?id=eq.${encodeURIComponent(uid)}`, {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ deletion_scheduled_for: endIso })
          }).catch(() => {})
        }
        dialog.close()
        notice('Exclusão agendada', `<p>Sua conta continuará ativa até <strong>${new Date(endIso).toLocaleDateString('pt-BR')}</strong> e será excluída automaticamente quando o plano terminar.</p>`)
        render()
        break
      }
      case 'cancelDelete': {
        saveDeletionDate('')
        if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.getAuthSession?.()?.user?.id) {
          const uid = supabaseAdapter.getAuthSession().user.id
          supabaseAdapter.request(`/rest/v1/profiles?id=eq.${encodeURIComponent(uid)}`, {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ deletion_scheduled_for: null })
          }).catch(() => {})
        }
        render()
        break
      }
      case 'confirmDeleteNow': {
        const sb = typeof supabaseAdapter !== 'undefined' ? supabaseAdapter.getAuthSession?.() : null
        if (sb?.user?.id) {
          supabaseAdapter.request(`/rest/v1/profiles?id=eq.${encodeURIComponent(sb.user.id)}`, {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ deletion_scheduled_for: new Date().toISOString() })
          }).catch(() => {})
          supabaseAdapter.signOut()
        }
        saveDeletionDate('')
        myRefData=null;refLoaded=false;signed=false;plan='';paymentStatus='none';freeCouponsUsed=0;ledger=[];selected='';expires=0;confirmed=null;member='';memberEmail=''
        dialog.close()
        notice('Solicitação registrada', '<p>Sua conta foi encerrada e marcada para exclusão definitiva conforme a LGPD.</p>')
        go('inicio')
        break
      }
      case 'cancelMySub': {
        const endStr = mySubEnd ? new Date(mySubEnd).toLocaleDateString('pt-BR') : 'o fim do ciclo atual'
        notice('Cancelar renovação automática?', `<p>Você continua com acesso total até <strong>${endStr}</strong> e não será mais cobrado no Asaas.</p>
          <div style="display:grid;gap:8px;margin-top:12px">
            <button type="button" class="acMain" data-account="confirmCancelMySub">Sim, cancelar renovação</button>
          </div>`)
        break
      }
      case 'confirmCancelMySub': {
        dialog.close()
        const endStr = mySubEnd ? new Date(mySubEnd).toLocaleDateString('pt-BR') : 'o fim do ciclo atual'
        if (typeof pageLoader !== 'undefined') pageLoader.show('Cancelando renovação no Asaas…')
        supabaseAdapter.cancelMySubscription()
          .then(res => {
            if (typeof pageLoader !== 'undefined') pageLoader.hide()
            cancelAtEnd = true
            billingLoaded = false
            notice('Renovação cancelada!', `<p>Sua assinatura foi cancelada${res?.asaas_cancelled?' também no Asaas':''}. Você não será mais cobrado e mantém o acesso até <strong>${endStr}</strong>.</p>`)
            render()
          })
          .catch(err => {
            if (typeof pageLoader !== 'undefined') pageLoader.hide()
            notice('Não foi possível cancelar', `<p>${escapeHTML(publicErrorText(err, 'Tente novamente em instantes.'))}</p>`)
          })
        break
      }
      case 'removeAvatar':
        saveAvatar('')
        render()
        break
      case 'logout':
        clearInterval(timer);clearInterval(pollTimer);clearInterval(billPollTimer)
        if(typeof supabaseAdapter!=='undefined') supabaseAdapter.signOut()
        corpBenefit=null;corpDiscount=null;ownsCorporate=false;myCorpOwned=null;corpOwnedLoaded=false;commercialOffer=null;commercialLoaded=false;familyInviteCode='';couponAllowance=null;couponAllowanceLoaded=false;myRefData=null;refLoaded=false;signed=false;plan='';paymentStatus='none';freeCouponsUsed=0;ledger=[];economyLoaded=false;billingLoaded=false;cancelAtEnd=false;myPayments=[];activeCheckout=null;selectedPlanCode='';activeToken=null;selected='';expires=0;confirmed=null;member='';memberEmail='';memberAvatar='';memberUid='';document.dispatchEvent(new Event('novaes-auth'));go('perfil');break
      case 'copyRefCode': {
        const r = activeRefInfo()
        navigator.clipboard?.writeText(r.code).then(() => {
          if (typeof novaesNotify !== 'undefined') novaesNotify.push({ title: 'Código copiado!', body: `Compartilhe ${r.code} com seus amigos.`, url: '#carteira', kind: 'account' })
          else notice('Código copiado!', `<p>Seu código <strong>${escapeHTML(r.code)}</strong> foi copiado.</p>`)
        }).catch(() => notice('Seu código', `<p>Copie seu código: <strong>${escapeHTML(r.code)}</strong></p>`))
        break
      }
      case 'change': case 'cancelPending': selectedPlanCode='';activeCheckout=null;if(paymentStatus!=='active')paymentStatus='none';render();break
      case 'Mensal': selectedPlanCode = (commercialOffer?.employee_discount || corpDiscount) ? 'employee_monthly' : commercialOffer?.family_eligible ? (commercialOffer.family_plan_code || 'family_monthly') : 'individual_monthly'; render(); break
      case 'Anual': selectedPlanCode='individual_annual';render();break
      case 'Trial15': selectedPlanCode='trial_15';render();break
      case 'Teste5': selectedPlanCode='test_pix_5';render();break
      case 'copyFamily': {
        if (!familyInviteCode) break
        navigator.clipboard?.writeText(familyInviteCode).then(() => notice('Código copiado!', `<p>Compartilhe <strong>${escapeHTML(familyInviteCode)}</strong> com o familiar.</p>`)).catch(() => notice('Código da família', `<p>${escapeHTML(familyInviteCode)}</p>`))
        break
      }
      case 'refreshBilling': checkPaymentNow(true);break
      case 'copyPix': {
        const inp = document.querySelector('#pixCopyInput')
        if (inp) {
          inp.select()
          navigator.clipboard?.writeText(inp.value).then(() => notice('Pix copiado!', '<p>Cole o código no app do seu banco para concluir o pagamento.</p>')).catch(() => {})
        }
        break
      }
      case 'useFree': go('qr');break
      case 'toggleFreeRule': planConfig.freeCouponsLimit = planConfig.freeCouponsLimit ? 0 : 1; render(); break
      case 'generate': {
        if(!canGenerateQr()) return render()
        const selEl = document.querySelector('#acDeal')
        selected = selEl?.value || selected
        const item = offers.find(o => o.id === selected)
        if (!item || !availableNow(item)) return notice('Oferta indisponível','Confira os dias e horários da oferta.')
        if (hasActivePaidPlan() && storeUsedThisMonth(item.name)) return notice('Loja já usada neste mês', '<p>Você já usou o cupom desta loja neste mês. Escolha outra loja ou volte no mês que vem.</p>')
        if (hasActivePaidPlan() && couponAllowance && couponAllowance.remaining <= 0) return notice('Limite do mês', '<p>Você já usou os cupons deste mês. O saldo volta no dia 1.</p>')
        novaesMember.track?.('qr')
        if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.getAuthSession?.()?.access_token) {
          if (typeof pageLoader !== 'undefined') pageLoader.show('Gerando QR Code seguro…')
          supabaseAdapter.generateLiveQr({
            storeName: item.name,
            offerSlug: item.id,
            offerTitle: `${item.discount}% de desconto ${item.terms}`,
            discountPct: item.discount,
            usageLimit: item.usageLimit || (item.first ? 'once' : 'monthly')
          }).then(res => {
            if (typeof pageLoader !== 'undefined') pageLoader.hide()
            if (!res?.ok) {
              if (res?.reason === 'subscription_required') freeCouponsUsed = Math.max(1, freeCouponsUsed)
              notice('Não foi possível gerar', `<p>${escapeHTML(res?.message || 'Tente novamente em instantes.')}</p>`)
              render()
              return
            }
            activeToken = res
            expires = new Date(res.expires_at).getTime()
            confirmed = null
            render()
          }).catch(() => {
            if (typeof pageLoader !== 'undefined') pageLoader.hide()
            notice('Erro de conexão', '<p>Não foi possível falar com o servidor agora. Verifique sua internet.</p>')
          })
          return
        }
        notice('Entre na sua conta', '<p>Faça login para gerar um QR Code real e validável no estabelecimento.</p>')
        break
      }
      case 'walletHow': {
        notice('Como a carteirinha entra no Wallet', `<ol class="walletHowList">
          <li>O cartão desta tela continua sendo a carteirinha oficial do clube.</li>
          <li>Toque em <strong>Google Wallet</strong> no Android ou <strong>Apple Wallet</strong> no iPhone.</li>
          <li>O passe leva nome, plano, validade, código e o benefício de até 50% OFF.</li>
          <li>No caixa, o desconto continua pelo <strong>QR Code do aplicativo</strong>. O Wallet só guarda a identificação do associado.</li>
          <li>Se a inclusão automática ainda não estiver liberada, o app gera o passe profissional para salvar no celular.</li>
        </ol>`)
        break
      }
      case 'addGoogleWallet':
      case 'addAppleWallet': {
        if (!signed || !hasActivePaidPlan()) {
          notice('Assinatura necessária', '<p>A carteirinha no Wallet fica disponível para associados com plano ativo.</p>')
          break
        }
        const platform = key === 'addAppleWallet' ? 'apple' : 'google'
        const endStr = mySubEnd ? new Date(mySubEnd).toLocaleDateString('pt-BR') : new Date(Date.now()+(plan==='Anual'?365:30)*86400000).toLocaleDateString('pt-BR')
        const passData = {
          name: member,
          initials: typeof initialsOf === 'function' ? initialsOf(member) : 'NC',
          avatar: memberAvatar,
          code: memberCodeOf(),
          plan: corpBenefit?.active && plan==='Empresarial' ? 'Empresarial' : 'Individual ' + plan,
          validUntil: endStr,
          validLabel: cancelAtEnd ? 'ACESSO ATÉ' : 'VÁLIDA ATÉ',
          benefit: 'Até 50% OFF',
          status: corpBenefit?.active && plan==='Empresarial' ? 'BENEFÍCIO CORPORATIVO' : cancelAtEnd ? 'CANCELA NO FIM' : 'ASSOCIADO ATIVO',
          holderLabel: corpBenefit?.active && plan==='Empresarial' ? String(corpBenefit.company_name || '').toUpperCase() : 'TITULAR DO CLUBE'
        }
        if (typeof pageLoader !== 'undefined') pageLoader.show(platform === 'apple' ? 'Preparando Apple Wallet…' : 'Preparando Google Wallet…')
        const finishLocal = async (message) => {
          if (typeof novaesWalletPass === 'undefined') throw new Error('Passe indisponível neste momento.')
          const preview = await novaesWalletPass.toDataUrl(passData)
          await novaesWalletPass.download(passData)
          notice(platform === 'apple' ? 'Passe para Apple Wallet' : 'Passe para Google Wallet', `
            <img class="walletPassPreview" src="${preview}" alt="Passe profissional Novaes Connect">
            <p>${escapeHTML(message)}</p>
            <p>O arquivo foi salvo no celular. No iPhone, abra a imagem e use Compartilhar. No Android, guarde na galeria ou em Arquivos. O cartão desta tela permanece igual.</p>`)
        }
        try {
          let remote = null
          if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.issueWalletPass) {
            remote = await supabaseAdapter.issueWalletPass(platform).catch(() => null)
          }
          if (remote?.ok && remote.saveUrl) {
            window.location.href = remote.saveUrl
            break
          }
          if (remote?.ok && remote.pkpassUrl) {
            window.location.href = remote.pkpassUrl
            break
          }
          await finishLocal(remote?.message || 'A inclusão automática no Wallet entra quando as credenciais oficiais estiverem ativas. Enquanto isso, use este passe profissional.')
        } catch (error) {
          try { await finishLocal(error.message || 'Não foi possível abrir o Wallet agora. O passe profissional foi gerado para salvar no celular.') }
          catch { notice('Wallet indisponível', `<p>${escapeHTML(error.message || 'Tente novamente em instantes.')}</p>`) }
        } finally {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
        }
        break
      }
      case 'reset':
        if (activeToken?.token_id && typeof supabaseAdapter !== 'undefined') {
          supabaseAdapter.cancelLiveQr?.(activeToken.token_id)
        }
        activeToken=null;confirmed=null;expires=0;qrPickerOpen=true;go('qr');break
    }
  })
  document.addEventListener('click', e => {
    if (e.target.closest('[data-google-login]')) {
      if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.signInWithGoogle) {
        return notice('Google indisponível', '<p>O login com Google ainda está sendo configurado.</p>')
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show('Conectando ao Google…', 'Redirecionando com segurança…')
      supabaseAdapter.signInWithGoogle(`${location.origin}/#perfil`)
      return
    }
    const pickCompBtn = e.target.closest('[data-emp-pick-comp]')
    if (pickCompBtn) {
      empSelectedCompanyId = pickCompBtn.dataset.empPickComp
      empSelectedCompanyName = pickCompBtn.dataset.empPickName || ''
      empCompanyQuery = ''
      empCpfVerified = false
      render()
      return
    }
    if (e.target.closest('[data-emp-clear-comp]')) {
      empSelectedCompanyId = ''
      empSelectedCompanyName = ''
      empCpfVerified = false
      render()
      return
    }
    const empModeBtn = e.target.closest('[data-emp-auth-mode]')?.dataset.empAuthMode
    if (empModeBtn) {
      empAuthHasAccount = empModeBtn === 'existing'
      render()
      return
    }
    const corpPlanBtn = e.target.closest('[data-corp-plan]')
    if (corpPlanBtn) {
      if (!signed) {
        notice('Crie ou entre na conta da empresa', '<p>Entre com o e-mail que ficará responsável pelo Painel Empresarial (RH) antes de finalizar a contratação.</p>')
        go('login')
        return
      }
      if (!publicCorp.show_plans_on_site) {
        notice('Planos empresariais indisponíveis', '<p>A contratação pelo site está desligada no momento. Fale com a NovaesWeb para criar a conta da empresa.</p>')
        return
      }
      selectedPlanCode = corpPlanBtn.dataset.corpPlan
      render()
    }
  })

  accountStatus = () => ({signed, statusLabel: statusLabel(), hasActivePaidPlan: hasActivePaidPlan(), canUseFreeCoupon: canUseFreeCoupon()})
  useBenefit = item => {if(!item || !availableNow(item))return notice('Oferta indisponível','Confira os dias e horários da oferta.');qrStoreQuery='';qrPickerOpen=false;selected=item.id;expires=0;confirmed=null;go("qr")}
  return {simulador:simulator,indicacoes:invitations,perfil:profile,login:()=>auth('login'),cadastro:()=>auth('cadastro'),recuperar:()=>auth('recuperar'),'ativar-empresa':activateCorpScreen,carteira:wallet,qr,economia:economy}
})()



