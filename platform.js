// Estado compartilhado de demonstração para Business, Admin e Indicações.
// Na Etapa 2 (Supabase), dados, imagens e permissões RLS virão do servidor.
const platformConfig = (() => {
  const defaultAssets = [
    '1574071318508-1cdbab80d002','pizza2','pizza3','burger','burger2',
    '1534438327276-14e5300c3a48','1585747860715-2ba37e788b70','pets','wash',
    'coffee2','cafe','lunch','bistro','polar','salon','market','bread',
    '1606811971618-4486d14f3f99','fashion','leisure','travel','car',
    'education','homegoods','spa','service','tech'
  ]
  const defaults = {
    monthlyCents: 1390,
    annualCents: 15290,
    firstMonthPromoCents: 490,
    introTrialDays: 15,
    freeCouponsLimit: 1,
    monthlyCouponCap: 6,
    storeMonthlyLimit: 1,
    heroTitle: 'Descubra vantagens\nperto de você.',
    heroSubtitle: 'Até 50% de desconto no comércio local. Teste o 1º cupom grátis e depois R$ 13,90/mês (valor de referência).',
    heroPhoto: 'burger',
    customCategories: [],
    customStores: [],     // novas lojas adicionadas pelo Admin
    businessStatus: {},   // { [companyName]: 'active' | 'paused' }
    businessPhotos: {},   // { [companyName]: assetKey | dataUrl }
    businessOccasions: {}, // { [companyName]: string[] }
    storeVisits: {         // contagem de acessos/clientes por loja (5+ entra em "Mais acessadas")
      'Pizzaria Marco Zero': 14,
      'Burger Área Verde': 9,
      'Academia Evolution': 7,
      'Café Central': 6,
      'Sorveteria Polar': 5
    },
    offerPhotos: {},      // { [offerId]: assetKey | dataUrl }
    offerStatus: {},      // { [offerId]: boolean (true = ativa, false = desativada) }
    customOffers: [],     // ofertas criadas pelo lojista
    offerEdits: {},       // { [offerId]: { discount, terms, products, rule, min, first } }
    feedbacks: [],
    leads: [],
    referrals: []
  }
  const storageKey = 'novaes.platform.v2'
  let state = load()

  function load() {
    try {
      const parsed = JSON.parse(localStorage.getItem(storageKey))
      if (!parsed || typeof parsed !== 'object') return { ...defaults }
      const merged = {
        ...defaults,
        ...parsed,
        storeVisits: parsed.storeVisits && typeof parsed.storeVisits === 'object' ? parsed.storeVisits : { ...defaults.storeVisits },
        feedbacks: Array.isArray(parsed.feedbacks) ? parsed.feedbacks : [...defaults.feedbacks],
        leads: Array.isArray(parsed.leads) ? parsed.leads : [...defaults.leads]
      }
      if (merged.annualCents === 13900) merged.annualCents = 15290
      if (!Number.isFinite(merged.monthlyCouponCap)) merged.monthlyCouponCap = 6
      try {
        if (merged.monthlyCouponCap === 8 && localStorage.getItem('novaes.cap6') !== '1') {
          merged.monthlyCouponCap = 6
          localStorage.setItem('novaes.cap6', '1')
        }
      } catch {}
      if (!Number.isFinite(merged.storeMonthlyLimit)) merged.storeMonthlyLimit = 1
      return merged
    } catch {
      return { ...defaults }
    }
  }
  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(state)) } catch {}
  }
  function resolvePhoto(src) {
    if (!src) return ''
    return src.startsWith('data:') ? src : `assets/${src}.jpg`
  }
  function applyToCatalog() {
    state.customCategories.forEach(name => {
      if (name && !categories[name]) categories[name] = 'tag'
    })
    state.customStores.forEach(storeOffer => {
      if (!offers.some(o => o.id === storeOffer.id)) offers.push({ ...storeOffer })
    })
    offers.forEach(o => {
      const edit = state.offerEdits[o.id]
      if (edit) Object.assign(o, edit)
      if (state.businessPhotos[o.name]) o.photo = state.businessPhotos[o.name]
      if (Array.isArray(state.businessOccasions[o.name])) o.occasions = [...state.businessOccasions[o.name]]
      if (state.offerPhotos[o.id]) o.photo = state.offerPhotos[o.id]
      if (Object.hasOwn(state.offerStatus, o.id)) o.active = state.offerStatus[o.id]
      else if (o.active === undefined) o.active = true
      o.hiddenByAdmin = state.businessStatus[o.name] === 'paused' || o.active === false
    })
    state.customOffers.forEach(co => {
      const existing = offers.find(o => o.id === co.id)
      const active = Object.hasOwn(state.offerStatus, co.id) ? state.offerStatus[co.id] : (co.active !== false)
      const merged = {
        ...co,
        ...(state.offerEdits[co.id] || {}),
        photo: state.offerPhotos[co.id] || state.businessPhotos[co.name] || co.photo,
        active,
        hiddenByAdmin: state.businessStatus[co.name] === 'paused' || active === false
      }
      if (existing) Object.assign(existing, merged)
      else offers.push(merged)
    })
    offers.forEach(o=>{
      o.sponsored=state.shopPreviews?.[o.name]?.sponsored===true
      o.promoStart=o.allowedStart??o.promoStart??''
      o.promoEnd=o.allowedEnd??o.promoEnd??''
      o.city ||= state.customStores.find(c=>c.name===o.name)?.city || 'Nova Santa Rita, RS'
      if (o.first || o.usageLimit === 'once' || /Uma vez por associado$/i.test(o.limit || '')) {
        o.usageLimit = 'once'
        o.limit = 'Uma vez por associado'
      } else {
        o.usageLimit = 'monthly'
        o.limit = 'Uma vez por mês por associado'
      }
    })
  }
  function getCompanies() {
    const map = new Map()
    offers.forEach(o => {
      if (!map.has(o.name)) map.set(o.name, o)
    })
    return [...map.values()]
  }
  function updateHero({ title, subtitle, photo }) {
    if (title !== undefined) state.heroTitle = title.trim() || defaults.heroTitle
    if (subtitle !== undefined) state.heroSubtitle = subtitle.trim() || defaults.heroSubtitle
    if (photo !== undefined) state.heroPhoto = photo
    save()
  }
  function updatePlans({ monthlyCents, annualCents, firstMonthPromoCents, freeCouponsLimit, monthlyCouponCap, storeMonthlyLimit }) {
    if (Number.isFinite(monthlyCents) && monthlyCents >= 0) state.monthlyCents = Math.round(monthlyCents)
    if (Number.isFinite(annualCents) && annualCents >= 0) state.annualCents = Math.round(annualCents)
    if (Number.isFinite(firstMonthPromoCents) && firstMonthPromoCents >= 0) state.firstMonthPromoCents = Math.round(firstMonthPromoCents)
    if (Number.isFinite(freeCouponsLimit) && freeCouponsLimit >= 0) state.freeCouponsLimit = Math.floor(freeCouponsLimit)
    if (Number.isFinite(monthlyCouponCap) && monthlyCouponCap >= 1) state.monthlyCouponCap = Math.floor(monthlyCouponCap)
    if (Number.isFinite(storeMonthlyLimit) && storeMonthlyLimit >= 1) state.storeMonthlyLimit = Math.floor(storeMonthlyLimit)
    save()
  }
  function addCategory(name) {
    const clean = name.trim()
    if (!clean || categories[clean]) return false
    state.customCategories.push(clean)
    categories[clean] = 'tag'
    save()
    return true
  }
  function addStoreByAdmin(data) {
    const name = data.name.trim()
    if (!name || offers.some(o => o.name.toLowerCase() === name.toLowerCase())) return null
    const slug = 'store-' + Date.now()
    const base = {
      id: slug,
      name,
      city: data.city?.trim()||'Nova Santa Rita, RS',
      category: data.category || 'Comércio em geral',
      type: data.type?.trim() || data.category || 'Comércio local',
      address: data.address?.trim() || 'Rua Exemplo, 100',
      neighborhood: data.neighborhood?.trim() || 'Centro',
      km: data.km || '1,0',
      openHour: Number(data.openHour) || 9,
      closeHour: Number(data.closeHour) || 19,
      photo: data.photo || 'service',
      description: data.description?.trim() || 'Nova loja parceira de demonstração.',
      occasions: Array.isArray(data.occasions) && data.occasions.length ? [...data.occasions] : [...(categoryOccasions[data.category] || ['diaadia'])],
      discount: 10,
      terms: 'aguardando promoção do lojista',
      products: 'Produtos selecionados',
      rule: 'O lojista definirá as regras da promoção pelo painel Business.',
      min: 0,
      first: false,
      expires: '31/12/2027',
      limit: 'Uma vez por mês por associado',
      active: false
    }
    state.customStores.push(base)
    state.offerStatus[slug] = false
    if (!neighborhoods.includes(base.neighborhood)) neighborhoods.push(base.neighborhood)
    applyToCatalog()
    save()
    return base
  }
  function setBusinessStatus(companyName, status) {
    state.businessStatus[companyName] = status
    applyToCatalog()
    save()
  }
  function setBusinessPhoto(companyName, src) {
    state.businessPhotos[companyName] = src
    offers.filter(o => o.name === companyName).forEach(o => { o.photo = src })
    save()
  }
  function toggleBusinessOccasion(companyName, key) {
    const sample = offers.find(o => o.name === companyName)
    const current = new Set(Array.isArray(state.businessOccasions[companyName]) ? state.businessOccasions[companyName] : (sample?.occasions || []))
    if (current.has(key)) current.delete(key); else current.add(key)
    const next = [...current]
    state.businessOccasions[companyName] = next
    offers.filter(o => o.name === companyName).forEach(o => { o.occasions = [...next] })
    save()
    return next
  }
  function setOfferPhoto(offerId, src) {
    state.offerPhotos[offerId] = src
    const target = offers.find(o => o.id === offerId)
    if (target) target.photo = src
    save()
  }
  // Tanto Admin quanto Lojista podem ativar/desativar uma promoção
  function setOfferActive(offerId, isActive) {
    state.offerStatus[offerId] = !!isActive
    applyToCatalog()
    save()
  }
  // Somente o painel Business (lojista) chama estas funções de texto/desconto!
  function updateOfferByOwner(offerId, patch) {
    state.offerEdits[offerId] = { ...(state.offerEdits[offerId] || {}), ...patch }
    applyToCatalog()
    save()
  }
  function addOfferByOwner(companyName, data) {
    const base = offers.find(o => o.name === companyName)
    if (!base) return null
    const id = 'custom-' + Date.now()
    const newOffer = {
      id,
      name: base.name,
      city: base.city,
      category: base.category,
      type: base.type,
      address: base.address,
      neighborhood: base.neighborhood,
      km: base.km,
      openHour: base.openHour,
      closeHour: base.closeHour,
      description: base.description,
      photo: data.photo || base.photo,
      discount: Math.max(1, Math.min(90, Number(data.discount) || 10)),
      terms: data.terms.trim(),
      products: data.products.trim() || 'Itens selecionados',
      rule: data.rule.trim() || 'Apresente o QR Code antes do pagamento.',
      min: Math.max(0, Number(data.min) || 0),
      first: !!data.first,
      expires: data.expires || '31/12/2027',
      usageLimit: data.usageLimit || (data.first ? 'once' : 'monthly'),
      allowedDays: Array.isArray(data.allowedDays) && data.allowedDays.length ? [...data.allowedDays] : ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'],
      allowedStart: data.allowedStart || '',
      allowedEnd: data.allowedEnd || '',
      allowGroup: data.allowGroup !== false,
      limit: data.limit || (data.first ? 'Uma vez por associado' : 'Uma vez por mês por associado'),
      active: true
    }
    state.customOffers.push(newOffer)
    state.offerStatus[id] = true
    applyToCatalog()
    save()
    return newOffer
  }
  function recordReferralFor(name) {
    const clean = (name || 'Visitante').trim()
    const code = 'NC-' + normalize(clean).replace(/[^a-z0-9]/g,'').slice(0,8).toUpperCase()
    const existing = state.referrals.find(r => r.code === code)
    if (existing) existing.count += 1
    else state.referrals.unshift({ id: 'ref-' + Date.now(), name: clean, code: code || 'NC-DEMO', count: 1, active: true })
    save()
  }
  function getReferralByName(name) {
    const clean = (name || 'Marina Souza').trim()
    const code = 'NC-' + normalize(clean).replace(/[^a-z0-9]/g,'').slice(0,8).toUpperCase()
    const found = state.referrals.find(r => r.name.toLowerCase() === clean.toLowerCase() || r.code === code)
    return found || { name: clean, code: code || 'NC-DEMO', count: 0 }
  }
  function addLead(data) {
    const cleanPhone = String(data.whatsapp || '').replace(/\D/g, '')
    const lead = {
      id: 'lead-' + Date.now(),
      businessName: String(data.businessName || '').trim(),
      category: data.category || 'Comércio em geral',
      city: String(data.city || '').trim() || 'Nova Santa Rita, RS',
      neighborhood: String(data.neighborhood || '').trim() || 'Centro',
      street: String(data.street || '').trim(),
      number: String(data.number || '').trim(),
      reference: String(data.reference || '').trim(),
      ownerName: String(data.ownerName || '').trim(),
      whatsapp: cleanPhone,
      email: String(data.email || '').trim(),
      social: String(data.social || '').trim(),
      benefitIdea: String(data.benefitIdea || '').trim(),
      occasions: Array.isArray(data.occasions) ? [...data.occasions] : [],
      notes: String(data.notes || '').trim(),
      status: 'new',
      createdAt: new Date().toISOString()
    }
    if (!lead.businessName || !cleanPhone) return null
    state.leads.unshift(lead)
    save()
    return lead
  }
  function updateLeadStatus(leadId, status) {
    const target = state.leads.find(l => l.id === leadId)
    if (!target) return null
    target.status = status
    save()
    return target
  }
  function deleteLead(leadId) {
    state.leads = state.leads.filter(l => l.id !== leadId)
    save()
  }
  function convertLeadToStore(leadId) {
    const lead = state.leads.find(l => l.id === leadId)
    if (!lead) return null
    const created = addStoreByAdmin({
      name: lead.businessName,
      city: lead.city,
      category: lead.category,
      neighborhood: lead.neighborhood,
      address: [lead.street, lead.number].filter(Boolean).join(', ') || 'Endereço informado no lead',
      description: lead.benefitIdea || `Solicitado por ${lead.ownerName || 'responsável'}.`,
      occasions: Array.isArray(lead.occasions) && lead.occasions.length ? [...lead.occasions] : undefined,
      photo: 'service'
    })
    lead.status = 'approved'
    save()
    return created
  }
  function recordStoreVisit(companyName) {
    if (!companyName) return
    state.storeVisits[companyName] = (Number(state.storeVisits[companyName]) || 0) + 1
    save()
  }
  function getStoreVisits(companyName) {
    return Number(state.storeVisits[companyName]) || 0
  }
  function isCustomStore(companyName) {
    return state.customStores.some(s => s.name === companyName)
  }
  function addFeedback(data) {
    const message = String(data.message || '').trim()
    if (message.length < 4) return null
    const fb = {
      id: 'fb-' + Date.now(),
      storeName: String(data.storeName || 'Loja parceira').trim(),
      authorEmail: String(data.authorEmail || '').trim(),
      topic: data.topic || 'Sugestão de melhoria',
      rating: Math.max(1, Math.min(5, Number(data.rating) || 5)),
      message,
      status: 'new',
      adminReply: '',
      createdAt: new Date().toISOString()
    }
    state.feedbacks.unshift(fb)
    save()
    return fb
  }
  function updateFeedback(id, patch) {
    const target = state.feedbacks.find(f => f.id === id)
    if (!target) return null
    Object.assign(target, patch)
    save()
    return target
  }
  function deleteFeedback(id) {
    state.feedbacks = state.feedbacks.filter(f => f.id !== id)
    save()
  }
  function resetAll() {
    state = { ...defaults, customCategories: [], customStores: [], businessStatus: {}, businessPhotos: {}, businessOccasions: {}, storeVisits: { ...defaults.storeVisits }, offerPhotos: {}, offerStatus: {}, customOffers: [], offerEdits: {}, feedbacks: [...defaults.feedbacks], leads: [...defaults.leads], referrals: defaults.referrals }
    try { localStorage.removeItem(storageKey) } catch {}
    location.reload()
  }
  async function syncPublicFromSupabase() {
    if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.isConfigured()) return false
    try {
      const { plans, settings } = await supabaseAdapter.getPublicBootstrap()
      if (supabaseAdapter.getPublicCatalog && typeof applyRemoteCatalog === 'function') {
        try {
          const catalog = await supabaseAdapter.getPublicCatalog()
          const cityMap = new Map((catalog.cities || []).map(city => [city.id, `${city.name}, ${city.state}`]))
          const categoryMap = new Map((catalog.categories || []).map(category => [category.id, category.name]))
          const businessMap = new Map((catalog.businesses || []).map(business => [business.id, business]))
          const remoteOffers = (catalog.offers || []).map(offer => {
            const business = businessMap.get(offer.business_id)
            if (!business) return null
            const city = cityMap.get(business.city_id) || 'Nova Santa Rita, RS'
            const expires = offer.expires_at ? new Date(offer.expires_at).toLocaleDateString('pt-BR') : '31/12/2027'
            return {
              id: offer.id,
              businessId: business.id,
              name: business.name,
              category: categoryMap.get(business.category_id) || 'Comércio em geral',
              type: categoryMap.get(business.category_id) || 'Loja parceira',
              address: business.address || '',
              neighborhood: business.neighborhood || '',
              city,
              km: '',
              openHour: Number(business.open_hour) || 9,
              closeHour: Number(business.close_hour) || 19,
              photo: business.photo_url || offer.photo_url || '',
              description: business.description || '',
              occasions: Array.isArray(business.occasions) ? business.occasions : [],
              discount: Number(offer.discount) || 0,
              terms: offer.terms || '',
              products: offer.products || '',
              rule: offer.rule || '',
              min: (Number(offer.min_amount_cents) || 0) / 100,
              first: !!offer.first_purchase,
              expires,
              usageLimit: offer.usage_limit === 'once' || offer.first_purchase ? 'once' : 'monthly',
              limit: offer.usage_limit === 'once' || offer.first_purchase ? 'Uma vez por associado' : 'Uma vez por mês por associado',
              allowedDays: offer.allowed_days,
              allowedStart: offer.allowed_start || '',
              allowedEnd: offer.allowed_end || '',
              allowGroup: offer.allow_group !== false,
              demo: false
            }
          }).filter(Boolean)
          if (applyRemoteCatalog(remoteOffers) && typeof platformConfig !== 'undefined') applyToCatalog()
        } catch (catalogErr) {
          console.warn('Catálogo remoto indisponível:', catalogErr.message)
        }
      }
      const monthly = plans.find(p => p.code === 'individual_monthly')
      const annual = plans.find(p => p.code === 'individual_annual')
      if (monthly) state.monthlyCents = monthly.price_cents
      if (annual) state.annualCents = annual.price_cents
      if (settings) {
        if (Number.isFinite(settings.free_coupons_limit)) state.freeCouponsLimit = settings.free_coupons_limit
        if (Number.isFinite(settings.monthly_coupon_cap)) state.monthlyCouponCap = settings.monthly_coupon_cap
        if (Number.isFinite(settings.store_monthly_limit)) state.storeMonthlyLimit = settings.store_monthly_limit
        if (Number.isFinite(settings.intro_trial_cents)) state.firstMonthPromoCents = settings.intro_trial_cents
        else if (Number.isFinite(settings.first_month_promo_cents)) state.firstMonthPromoCents = settings.first_month_promo_cents
        if (Number.isFinite(settings.intro_trial_days)) state.introTrialDays = settings.intro_trial_days
        if (settings.hero_title) state.heroTitle = settings.hero_title
        if (settings.hero_subtitle) state.heroSubtitle = settings.hero_subtitle
      }
      save()
      return true
    } catch (err) {
      console.warn('Supabase bootstrap fallback:', err.message)
      return false
    }
  }
  async function syncAdminDataFromSupabase() {
    if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getAuthSession?.()) return false
    try {
      const [remoteLeads, remoteFbs] = await Promise.all([
        supabaseAdapter.listLeads(),
        supabaseAdapter.listFeedbacks()
      ])
      if (Array.isArray(remoteLeads)) {
        state.leads = remoteLeads.map(r => ({
          id: r.id,
          remote: true,
          businessName: r.business_name,
          category: r.category,
          city: r.city || '',
          neighborhood: r.neighborhood || '',
          street: r.street || '',
          number: r.number || '',
          reference: r.reference || '',
          ownerName: r.owner_name || '',
          whatsapp: r.whatsapp || '',
          email: r.email || '',
          social: r.social || '',
          benefitIdea: r.benefit_idea || '',
          occasions: Array.isArray(r.occasions) ? r.occasions : [],
          notes: r.notes || '',
          status: r.status || 'new',
          createdAt: r.created_at
        }))
      }
      if (Array.isArray(remoteFbs)) {
        state.feedbacks = remoteFbs.map(r => ({
          id: r.id,
          remote: true,
          storeName: 'Parceiro Novaes Connect',
          authorEmail: '',
          topic: r.topic || 'Sugestão de melhoria',
          rating: r.rating || 5,
          message: r.message || '',
          status: r.status || 'new',
          adminReply: r.admin_reply || '',
          createdAt: r.created_at
        }))
      }
      save()
      return true
    } catch (err) {
      console.warn('Supabase admin sync:', err.message)
      return false
    }
  }
  return {
    get state() { return state },
    savePreview(name,preview){
      const next={...state,shopPreviews:{...state.shopPreviews,[name]:preview}}
      try {localStorage.setItem(storageKey,JSON.stringify(next))} catch {return false}
      state=next
      applyToCatalog()
      return true
    },
    defaultAssets,
    resolvePhoto,
    applyToCatalog,
    getCompanies,
    updateHero,
    updatePlans,
    addCategory,
    addStoreByAdmin,
    setBusinessStatus,
    setBusinessPhoto,
    toggleBusinessOccasion,
    recordStoreVisit,
    getStoreVisits,
    isCustomStore,
    setOfferPhoto,
    setOfferActive,
    updateOfferByOwner,
    addOfferByOwner,
    recordReferralFor,
    getReferralByName,
    addLead,
    updateLeadStatus,
    deleteLead,
    convertLeadToStore,
    addFeedback,
    updateFeedback,
    deleteFeedback,
    syncPublicFromSupabase,
    syncAdminDataFromSupabase,
    resetAll
  }
})()

const panelScreens = (() => {
  function safeUiError(err, fallback = 'Não foi possível concluir agora. Tente de novo.') {
    const raw = String(err?.message || err || '').trim()
    if (!raw) return fallback
    if (/supabase|user_roles|authentication|postgres|pgrst|jwt|rls|relation |permission denied|invalid api key|apikey|erro supabase|setup-.*\.sql/i.test(raw)) return fallback
    return raw
  }
  function friendlyPanelLoginError(err) {
    const raw = String(err?.message || err || '').toLowerCase()
    if (/failed to fetch|networkerror|load failed|offline|timeout/.test(raw) || err?.name === 'TypeError') {
      return 'Sem conexão agora. Confira a internet e tente de novo.'
    }
    if (/too many|rate limit|over_request|429/.test(raw)) {
      return 'Muitas tentativas. Espere um pouco e tente de novo, ou use Esqueci minha senha.'
    }
    if (/email not confirmed|not confirmed/.test(raw)) {
      return 'Confirme seu e-mail pelo link que enviamos. Depois entre de novo.'
    }
    return 'E-mail ou senha incorretos. Confira os dados ou use Esqueci minha senha.'
  }
  function panelFailCount() {
    try { return Number(sessionStorage.getItem('novaes.panelLoginFails')) || 0 } catch { return 0 }
  }
  function panelLockLeft() {
    try {
      const until = Number(sessionStorage.getItem('novaes.panelLoginLockUntil')) || 0
      return Math.max(0, Math.ceil((until - Date.now()) / 1000))
    } catch { return 0 }
  }
  function bumpPanelFails() {
    try {
      const next = panelFailCount() + 1
      sessionStorage.setItem('novaes.panelLoginFails', String(next))
      if (next >= 5) sessionStorage.setItem('novaes.panelLoginLockUntil', String(Date.now() + 120000))
    } catch {}
  }
  function clearPanelFails() {
    try {
      sessionStorage.removeItem('novaes.panelLoginFails')
      sessionStorage.removeItem('novaes.panelLoginLockUntil')
    } catch {}
  }
  function showPanelLoginError(form, msg) {
    let box = form.querySelector('.bzAuthError')
    if (!box) {
      box = document.createElement('p')
      box.className = 'bzAuthError'
      box.setAttribute('role', 'alert')
      const head = form.querySelector('.bzFormHead')
      if (head) head.after(box)
      else form.prepend(box)
    }
    box.hidden = false
    box.textContent = msg
    if (form.elements.password) {
      form.elements.password.value = ''
      form.elements.password.focus()
    }
  }
  let adminTab = 'stores'       // Abre direto nas lojas conforme pedido!
  let adminSelectedStore = ''   // Loja aberta em detalhe no Admin
  let adminSearch = ''
  let adminStatusFilter = 'all' // all | active | paused | empty
  let adminCatFilter = 'Todos'
  let adminView = 'list'        // list | grid
  let adminLimit = 20
  let leadFilter = 'all'        // all | new | contacted | approved | rejected
  let fbFilter = 'all'          // all | new | reviewing | done
  let fbRating = 5
  let leadRemote = false
  let leadSent = false
  let bizAccounts = []
  let bizAccountsLoaded = false
  let bizAccountsLoading = false
  let bizAccountsError = ''
  let ruleAcceptMap = {}
  let lgpdRequests = []
  let auditLogs = []
  let lgpdLoaded = false
  let lgpdError = ''
  let pushList = []
  let pushLoaded = false
  let pushError = ''
  let pushStatus = { checked: false, loading: false, vapid_configured: false, subscriptions_count: 0 }
  let justCreatedId = ''
  let pendingAdminPwdAction = null

  function playEmeraldChime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return
      const ac = new AC()
      if (ac.state === 'suspended') ac.resume().catch(() => {})
      const now = ac.currentTime
      const notes = [523.25, 659.25, 783.99, 1046.5]
      notes.forEach((f, i) => {
        const osc = ac.createOscillator()
        const g = ac.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(f, now + i * 0.065)
        g.gain.setValueAtTime(0.0001, now + i * 0.065)
        g.gain.linearRampToValueAtTime(0.055, now + i * 0.065 + 0.02)
        g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.065 + 0.28)
        osc.connect(g); g.connect(ac.destination)
        osc.start(now + i * 0.065)
        osc.stop(now + i * 0.065 + 0.3)
      })
    } catch {}
  }

  function adminSuccessFx({ title = 'Ação concluída!', subtitle = '', highlightId = '' } = {}) {
    if (highlightId) {
      justCreatedId = String(highlightId)
      setTimeout(() => { if (justCreatedId === String(highlightId)) justCreatedId = '' }, 3200)
    }
    playEmeraldChime()
    document.querySelector('.admFxBanner')?.remove()
    const el = document.createElement('div')
    el.className = 'admFxBanner'
    el.setAttribute('role', 'status')
    el.innerHTML = `
      <span class="admFxCheck" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>
      </span>
      <div class="admFxBody">
        <strong>${escapeHTML(title)}</strong>
        ${subtitle ? `<span>${escapeHTML(subtitle)}</span>` : ''}
      </div>
      <span class="admFxBar"></span>`
    document.body.appendChild(el)

    // Faíscas verdes sutis saindo do canto superior direito
    const colors = ['#10b981', '#34d399', '#6ee7b7', '#bbf7d0', '#fef08a']
    for (let i = 0; i < 14; i++) {
      const sp = document.createElement('i')
      sp.className = 'admFxSpark'
      const angle = (Math.PI * 0.6) + Math.random() * (Math.PI * 0.9)
      const dist = 60 + Math.random() * 110
      sp.style.right = '70px'
      sp.style.top = '48px'
      sp.style.background = colors[i % colors.length]
      sp.style.setProperty('--tx', `${Math.round(Math.cos(angle) * dist)}px`)
      sp.style.setProperty('--ty', `${Math.round(Math.sin(angle) * dist)}px`)
      document.body.appendChild(sp)
      setTimeout(() => sp.remove(), 820)
    }
    setTimeout(() => {
      el.classList.add('isOut')
      setTimeout(() => el.remove(), 280)
    }, 4400)
  }

  function requireAdminPassword({ title, desc, confirmLabel = 'Confirmar com senha', onVerified }) {
    const sess = getSession()
    pendingAdminPwdAction = { onVerified, email: sess?.email || '' }
    notice(title || 'Confirmação de segurança', `
      <div class="admPwdHead">
        <span class="admPwdShield" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 2 4 5v6c0 5.25 3.4 9.74 8 11 4.6-1.26 8-5.75 8-11V5l-8-3Z"/><path d="M12 8v4M12 16h.01"/></svg>
        </span>
        <div>
          <strong>Ação protegida por senha</strong>
          <small>Digite sua senha de administrador (${escapeHTML(sess?.email || 'Admin')}) para liberar.</small>
        </div>
      </div>
      <p style="margin:6px 0 10px">${desc}</p>
      <form class="pnForm" id="adminPwdConfirmForm" autocomplete="off">
        <label>Sua senha de administrador *
          <input type="password" name="adminPassword" required minlength="6" placeholder="Digite sua senha para confirmar" autofocus autocomplete="current-password">
        </label>
        <p class="admPwdErr" id="adminPwdErr" hidden role="alert"></p>
        <button type="submit" class="pnBtnDanger pnBtnWide" style="margin-top:12px">${escapeHTML(confirmLabel)}</button>
      </form>
    `)
    setTimeout(() => document.querySelector('#adminPwdConfirmForm input[name="adminPassword"]')?.focus(), 80)
  }

  function loadPushStatus() {
    if (pushStatus.loading || typeof supabaseAdapter === 'undefined' || !supabaseAdapter.checkPushStatus) return
    pushStatus.loading = true
    supabaseAdapter.checkPushStatus().then(res => {
      pushStatus = {
        checked: true,
        loading: false,
        vapid_configured: Boolean(res?.vapid_configured),
        subscriptions_count: Number(res?.subscriptions_count) || 0
      }
      if (main.matches('.admin') && adminTab === 'push') render()
    }).catch(() => {
      pushStatus.loading = false
      pushStatus.checked = true
    })
  }
  let adminRefSettings = { enabled: true, goal_count: 8, reward_days: 30, reward_label: '1 mês grátis' }
  let adminRefItems = []
  let adminRefLoaded = false
  let adminRefError = ''
  let bizPreviewToken = null
  let bizLastReceipt = null
  let metricsOwner='', metricsDays=30
  let bizMetricsItems = []
  let bizMetricsLoaded = false
  let adminBilling = null
  let adminBillingLoaded = false
  let adminMembers = []
  let adminMembersLoaded = false
  let adminMemberFilter = 'all' // all | active | free | inactive
  let adminMemberSearch = ''
  let adminCorpSettings = { show_plans_on_site: false, allow_employee_signup: false }
  let adminCorpPlans = []
  let adminCorpCompanies = []
  let adminCorpLoaded = false
  let adminCorpLoading = false
  let adminCorpError = ''
  // v93: Fila de Aprovações + Clube VIP "Meus Clientes" para Lojistas
  let adminApprovals = []
  let adminApprovalsLoaded = false
  let adminApprovalsLoading = false
  let adminApprovalFilter = 'pending' // pending | changes_requested | approved | rejected | all
  let adminApprovalSearch = ''
  let adminStoreSettingsMap = {}
  let adminStoreSettingsLoaded = false
  let partnerVipPlans = []
  let partnerVipPlansLoaded = false
  let bizSubmissions = []
  let bizSubmissionsLoaded = false
  let bizSubmissionsLoading = false
  let bizStoreSetting = null
  let bizVipClients = []
  let bizVipLoaded = false
  let bizVipLoading = false
  let bizResubmitSubId = ''
  let bizResubmitOfferId = ''
  // v96: Faturas mensais Asaas (Empresarial/RH + Meus Clientes VIP)
  let adminPartnerInvoices = []
  let adminPartnerInvoicesLoaded = false
  let adminPartnerInvoicesLoading = false
  let bizPartnerInvoices = []
  let bizPartnerInvoicesLoaded = false
  let corpPartnerInvoices = []
  let corpPartnerInvoicesLoaded = false
  let partnerPayTimer = null
  let partnerCountdownTimer = null
  let finFilter = 'all' // all | corporate | store_vip | consumer | overdue
  let finHideOverdue = true
  let finSearch = ''
  function stopPartnerPayPolling() {
    if (partnerPayTimer) { clearInterval(partnerPayTimer); partnerPayTimer = null }
    if (partnerCountdownTimer) { clearInterval(partnerCountdownTimer); partnerCountdownTimer = null }
  }
  function fmtMonthBr(isoOrYm) {
    if (!isoOrYm) return '—'
    const months = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez']
    const s = String(isoOrYm)
    if (/^\d{4}-\d{2}/.test(s)) {
      const [y, m] = s.slice(0, 7).split('-')
      return `${months[Math.max(0, Number(m) - 1)] || m}/${y}`
    }
    const d = new Date(s)
    return Number.isNaN(d.getTime()) ? s : `${months[d.getMonth()]}/${d.getFullYear()}`
  }
  function openReceiptModal(rec) {
    if (!rec) return
    const isPaid = rec.status === 'confirmed' || rec.status === 'paid'
    const statusTxt = isPaid ? '✓ PAGA / CONFIRMADA' : rec.status === 'overdue' ? 'VENCIDA' : rec.status === 'refunded' ? 'ESTORNADA' : 'AGUARDANDO PGTO'
    const statusCls = isPaid ? 'pnActive' : rec.status === 'overdue' ? 'pnPaused' : 'pnLeadNew'
    const asaasId = rec.asaas_payment_id || rec.id || '—'
    const paidDt = rec.paid_at ? new Date(rec.paid_at).toLocaleString('pt-BR') : '—'
    const createdDt = rec.created_at ? new Date(rec.created_at).toLocaleString('pt-BR') : '—'
    notice('Fatura / Comprovante', `
      <div class="pnReceipt" id="pnReceiptPrintArea">
        <div class="pnReceiptHead">
          <div>
            <small>NOVAESWEB · NOVAES CONNECT</small>
            <h3>Comprovante de Pagamento</h3>
          </div>
          <span class="pnPill ${statusCls}">${statusTxt}</span>
        </div>
        <div class="pnReceiptAmount">
          <small>Valor ${isPaid ? 'pago' : 'da fatura'}</small>
          <strong>${money((rec.amount_cents||0)/100)}</strong>
        </div>
        <dl class="pnReceiptGrid">
          <div><dt>Pagador</dt><dd>${escapeHTML(rec.payer_name || rec.user_email || '—')}</dd></div>
          <div><dt>E-mail</dt><dd>${escapeHTML(rec.payer_email || rec.user_email || '—')}</dd></div>
          <div><dt>Categoria</dt><dd>${escapeHTML(rec.kind_label || 'Plano Individual')}</dd></div>
          <div><dt>Competência</dt><dd>${escapeHTML(fmtMonthBr(rec.billing_month || rec.paid_at || rec.created_at))}</dd></div>
          <div><dt>Forma</dt><dd>${rec.billing_type === 'CREDIT_CARD' ? 'Cartão de crédito' : 'Pix'}</dd></div>
          <div><dt>Detalhes</dt><dd>${escapeHTML(rec.detail || rec.plan_code || '—')}</dd></div>
          <div><dt>Emitida em</dt><dd>${escapeHTML(createdDt)}</dd></div>
          <div><dt>Confirmada em</dt><dd>${escapeHTML(paidDt)}</dd></div>
          <div style="grid-column:1/-1"><dt>Código / ID Asaas</dt><dd><code>${escapeHTML(asaasId)}</code></dd></div>
        </dl>
        <p class="pnReceiptFoot">Dados puxados diretamente do banco oficial Novaes Connect / Asaas. Este comprovante pode ser salvo em PDF.</p>
      </div>
      <div class="pnReceiptActions">
        <button type="button" class="pnBtn pnBtnGreen pnNoMargin" data-print-receipt>Imprimir / Salvar PDF</button>
        <button type="button" class="pnBtnGhost pnNoMargin" data-copy-text="${escapeHTML(asaasId)}">Copiar ID</button>
        ${rec.invoice_url ? `<a class="pnBtnGhost pnNoMargin" href="${escapeHTML(rec.invoice_url)}" target="_blank" rel="noopener noreferrer">Abrir no Asaas</a>` : ''}
      </div>`)
  }
  function loadAdminPartnerInvoices(silent = false) {
    if (adminPartnerInvoicesLoading || typeof supabaseAdapter === 'undefined' || !supabaseAdapter.listPartnerMonthlyInvoices) return
    adminPartnerInvoicesLoading = true
    supabaseAdapter.listPartnerMonthlyInvoices().then(rows => {
      adminPartnerInvoicesLoading = false
      adminPartnerInvoices = Array.isArray(rows) ? rows : []
      adminPartnerInvoicesLoaded = true
      if (!silent) render()
      else if (main?.matches('.admin')) render()
    }).catch(() => { adminPartnerInvoicesLoading = false })
  }
  function loadPartnerInvoicesForBiz(storeName) {
    if (!storeName || typeof supabaseAdapter === 'undefined' || !supabaseAdapter.listPartnerMonthlyInvoices) return
    supabaseAdapter.listPartnerMonthlyInvoices({ invoice_type: 'store_vip', store_name: storeName }).then(rows => {
      bizPartnerInvoices = Array.isArray(rows) ? rows : []
      bizPartnerInvoicesLoaded = true
      render()
    }).catch(() => {})
  }
  function loadPartnerInvoicesForCorp(companyId) {
    if (!companyId || typeof supabaseAdapter === 'undefined' || !supabaseAdapter.listPartnerMonthlyInvoices) return
    supabaseAdapter.listPartnerMonthlyInvoices({ invoice_type: 'corporate', company_id: companyId }).then(rows => {
      corpPartnerInvoices = Array.isArray(rows) ? rows : []
      corpPartnerInvoicesLoaded = true
      render()
    }).catch(() => {})
  }
  function renderPartnerInvoicesHtml(rows) {
    if (!Array.isArray(rows) || !rows.length) {
      return '<p class="pnHint" style="margin:8px 0 0">Nenhuma fatura mensal emitida ainda.</p>'
    }
    const statusMap = {
      paid: { label: 'Paga', cls: 'pnActive' },
      pending: { label: 'Aguardando pgto', cls: 'pnLeadNew' },
      overdue: { label: 'Vencida', cls: 'pnPaused' },
      cancelled: { label: 'Cancelada', cls: 'pnPaused' }
    }
    return `<div class="pnInvList">${rows.slice(0, 12).map(inv => {
      const sm = statusMap[inv.status] || { label: inv.status, cls: '' }
      const who = inv.invoice_type === 'store_vip' ? `🏪 ${inv.store_name}` : `🏢 Empresarial`
      const dt = inv.paid_at ? `Paga em ${new Date(inv.paid_at).toLocaleDateString('pt-BR')}` : inv.due_date ? `Vence ${new Date(inv.due_date + 'T12:00:00').toLocaleDateString('pt-BR')}` : ''
      return `<div class="pnInvRow">
        <div class="pnGrow">
          <strong>${escapeHTML(inv.billing_month)} · ${escapeHTML(who)} (${Number(inv.seats_count||0)} vagas)</strong>
          <small>${inv.billing_type === 'CREDIT_CARD' ? 'Cartão' : 'Pix'}${dt ? ` · ${escapeHTML(dt)}` : ''}</small>
        </div>
        <b class="pnInvAmt">${money((inv.amount_cents||0)/100)}</b>
        <span class="pnPill ${sm.cls}">${sm.label}</span>
        <button type="button" class="pnBtnGhost pnBtnXs pnNoMargin" data-view-receipt-inv="${escapeHTML(inv.id)}">Comprovante</button>
        ${inv.status === 'pending' && inv.asaas_invoice_url ? `<a class="pnBtnGhost pnBtnXs pnNoMargin" href="${escapeHTML(inv.asaas_invoice_url)}" target="_blank" rel="noopener noreferrer">Abrir</a>` : ''}
        ${inv.status === 'pending' ? `<button type="button" class="pnBtnGhost pnBtnXs pnNoMargin" data-verify-partner-inv="${escapeHTML(inv.id)}">Verificar</button>` : ''}
      </div>`
    }).join('')}</div>`
  }
  function openPartnerPayModal({ invoice_type, company_id = '', store_name = '', label = '', seats = 0, totalLabel = '' }) {
    stopPartnerPayPolling()
    const email = getSession()?.email || ''
    notice('Pagar fatura do mês · Asaas', `
      <p style="margin-bottom:10px"><strong>${escapeHTML(label)}</strong> · ${Number(seats||0)} vagas</p>
      <div class="pnAutoCalcBox" style="margin:0 0 12px">
        <span>Total calculado no servidor</span>
        <strong>${escapeHTML(totalLabel)}<small>/mês</small></strong>
      </div>
      <form class="pnForm" id="partnerPayForm" style="margin:0;text-align:left">
        <input type="hidden" name="invoice_type" value="${escapeHTML(invoice_type)}">
        <input type="hidden" name="company_id" value="${escapeHTML(company_id)}">
        <input type="hidden" name="store_name" value="${escapeHTML(store_name)}">
        <label>CPF ou CNPJ para a fatura *
          <input type="text" name="cpf_cnpj" required maxlength="18" placeholder="000.000.000-00 ou 00.000.000/0001-00">
        </label>
        <label>Nome / Razão Social
          <input type="text" name="name" value="${escapeHTML(label)}">
        </label>
        <label>E-mail de cobrança
          <input type="email" name="email" value="${escapeHTML(email)}">
        </label>
        <label>Forma de pagamento
          <select name="billing_type">
            <option value="PIX">Pix (QR Code instantâneo · libera na hora)</option>
            <option value="CREDIT_CARD">Cartão de crédito (link seguro Asaas)</option>
          </select>
        </label>
        <button type="submit" class="pnBtn pnBtnGreen pnBtnWide" style="margin-top:14px">Gerar fatura no Asaas</button>
      </form>`)
  }
  const approvedSubKey = 'novaes.approvedSubs.v1'
  let approvedSubsSynced = false
  const approvalTagPresets = [
    'Trocar foto da promoção',
    'Melhorar título/benefício',
    'Esclarecer regras de uso',
    'Confirmar % de desconto',
    'Corrigir valor mínimo',
    'Ajustar dias ou horários'
  ]
  const approvalStatusMeta = status => ({
    pending: { label: 'Em análise', cls: 'pnApvPending', icon: '⏳' },
    changes_requested: { label: 'Ajustes pedidos', cls: 'pnApvChanges', icon: '✏️' },
    approved: { label: 'Aprovada', cls: 'pnApvApproved', icon: '✓' },
    rejected: { label: 'Recusada', cls: 'pnApvRejected', icon: '✕' }
  }[status] || { label: status || 'Em análise', cls: 'pnApvPending', icon: '⏳' })
  const calcVipMonthly = (seats, plan = null) => {
    const vp = plan || partnerVipPlans[0] || { price_cents: 7990, included_seats: 30 }
    const baseSeats = Math.max(1, Number(vp.included_seats) || 30)
    const unitCents = Math.max(0, Math.round((Number(vp.price_cents) || 0) / baseSeats))
    const qty = Math.max(0, Number(seats) || 0)
    return {
      qty,
      unitCents,
      totalCents: qty * unitCents,
      unitLabel: money(unitCents / 100),
      totalLabel: money((qty * unitCents) / 100)
    }
  }
  const calcCorpMonthly = (comp) => {
    const maxSeats = Math.max(0, Number(comp?.max_seats) || 0)
    const matchingPlan = adminCorpPlans.find(p => p.id === comp?.plan_id) || adminCorpPlans[0]
    const monthlyBase = Number(comp?.monthly_price_cents) || Number(matchingPlan?.price_cents) || 0
    const unitCents = Number(comp?.price_per_seat_cents) || (matchingPlan && Number(matchingPlan.seat_limit) > 0 ? Math.round(Number(matchingPlan.price_cents || 0) / Number(matchingPlan.seat_limit)) : (maxSeats > 0 && monthlyBase > 0 ? Math.round(monthlyBase / maxSeats) : 990))
    const totalCents = monthlyBase > 0 ? monthlyBase : (maxSeats * unitCents)
    return {
      maxSeats,
      unitCents,
      totalCents,
      unitLabel: money(unitCents / 100),
      totalLabel: money(totalCents / 100)
    }
  }
  function getAdminStoreSetting(storeName) {
    const key = String(storeName || '').trim().toLowerCase()
    return adminStoreSettingsMap[key] || {
      business_name: storeName,
      auto_approve: false,
      client_club_enabled: false,
      client_club_seats: 30,
      client_club_plan_code: 'vip-30'
    }
  }
  function loadAdminApprovals(silent = false) {
    if (adminApprovalsLoading || typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getAuthSession?.()) return
    adminApprovalsLoading = true
    if (!silent && typeof pageLoader !== 'undefined') pageLoader.show('Carregando fila de aprovações…')
    Promise.all([
      supabaseAdapter.listAdminOfferSubmissions('all').catch(() => []),
      supabaseAdapter.listStoreApprovalSettings().catch(() => []),
      supabaseAdapter.listPartnerClientPlans().catch(() => [])
    ]).then(([subs, settingsRows, plansRows]) => {
      adminApprovalsLoading = false
      if (!silent && typeof pageLoader !== 'undefined') pageLoader.hide()
      adminApprovals = Array.isArray(subs) ? subs : []
      adminApprovalsLoaded = true
      const map = {}
      ;(Array.isArray(settingsRows) ? settingsRows : []).forEach(r => {
        if (r?.business_name) map[String(r.business_name).trim().toLowerCase()] = r
      })
      adminStoreSettingsMap = map
      adminStoreSettingsLoaded = true
      partnerVipPlans = Array.isArray(plansRows) ? plansRows : []
      partnerVipPlansLoaded = true
      render()
    }).catch(() => {
      adminApprovalsLoading = false
      if (!silent && typeof pageLoader !== 'undefined') pageLoader.hide()
    })
  }
  function loadBizModerationAndVip(storeName, silent = false) {
    if (!storeName || typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getAuthSession?.()) return
    if (bizSubmissionsLoading) return
    bizSubmissionsLoading = true
    Promise.all([
      supabaseAdapter.listMyOfferSubmissions(storeName).catch(() => []),
      supabaseAdapter.getStoreApprovalSetting(storeName).catch(() => null),
      supabaseAdapter.listPartnerClientPlans().catch(() => []),
      supabaseAdapter.listPartnerVipClients(storeName).catch(() => [])
    ]).then(([subs, setting, plans, vips]) => {
      bizSubmissionsLoading = false
      bizSubmissions = Array.isArray(subs) ? subs : []
      bizSubmissionsLoaded = true
      bizStoreSetting = setting || {
        business_name: storeName,
        auto_approve: false,
        client_club_enabled: false,
        client_club_seats: 30,
        client_club_plan_code: 'vip-30'
      }
      partnerVipPlans = Array.isArray(plans) ? plans : []
      partnerVipPlansLoaded = true
      bizVipClients = Array.isArray(vips) ? vips : []
      bizVipLoaded = true
      if (!silent) render()
      else if (main?.matches('.business,.admin')) render()
    }).catch(() => { bizSubmissionsLoading = false })
  }
  function applyApprovedSubmissionsToCatalog(rows) {
    if (!Array.isArray(rows) || !rows.length) return
    let changed = false
    rows.forEach(sub => {
      if (!sub || sub.action_type === 'showcase') return
      const p = sub.payload || {}
      const storeName = sub.business_name
      const base = offers.find(o => o.name.toLowerCase() === String(storeName || '').toLowerCase())
      if (!base) return
      if (sub.action_type === 'edit' && sub.offer_id) {
        const target = offers.find(o => o.id === sub.offer_id)
        if (target) {
          if (p.discount !== undefined) target.discount = Math.max(1, Math.min(90, Number(p.discount) || target.discount))
          if (p.terms !== undefined) target.terms = String(p.terms || target.terms)
          if (p.products !== undefined) target.products = String(p.products || target.products)
          if (p.rule !== undefined) target.rule = String(p.rule || target.rule)
          if (p.min !== undefined) target.min = Math.max(0, Number(p.min) || 0)
          if (p.first !== undefined) target.first = !!p.first
          if (p.usageLimit) target.usageLimit = p.usageLimit
          if (p.limit) target.limit = p.limit
          if (Array.isArray(p.allowedDays) && p.allowedDays.length) target.allowedDays = [...p.allowedDays]
          if (p.allowedStart !== undefined) target.allowedStart = p.allowedStart
          if (p.allowedEnd !== undefined) target.allowedEnd = p.allowedEnd
          if (p.allowGroup !== undefined) target.allowGroup = p.allowGroup !== false
          if (p.photo) target.photo = p.photo
          changed = true
        }
      } else {
        const liveId = 'apv-' + sub.id
        if (!offers.some(o => o.id === liveId)) {
          offers.push({
            id: liveId,
            name: base.name,
            city: base.city,
            category: base.category,
            type: base.type,
            address: base.address,
            neighborhood: base.neighborhood,
            km: base.km,
            openHour: base.openHour,
            closeHour: base.closeHour,
            description: base.description,
            photo: p.photo || base.photo,
            discount: Math.max(1, Math.min(90, Number(p.discount) || 10)),
            terms: String(p.terms || 'Benefício exclusivo'),
            products: String(p.products || 'Itens selecionados'),
            rule: String(p.rule || 'Apresente o QR Code antes do pagamento.'),
            min: Math.max(0, Number(p.min) || 0),
            first: !!p.first,
            expires: p.expires || '31/12/2027',
            usageLimit: p.usageLimit || (p.first ? 'once' : 'monthly'),
            allowedDays: Array.isArray(p.allowedDays) && p.allowedDays.length ? [...p.allowedDays] : [...weekDays],
            allowedStart: p.allowedStart || '',
            allowedEnd: p.allowedEnd || '',
            allowGroup: p.allowGroup !== false,
            limit: p.limit || (p.first ? 'Uma vez por associado' : 'Uma vez por mês por associado'),
            active: true,
            approvedLive: true
          })
          changed = true
        }
      }
    })
    if (changed && typeof render === 'function') render()
  }
  function syncApprovedSubmissionsPublic() {
    if (approvedSubsSynced || typeof supabaseAdapter === 'undefined' || !supabaseAdapter.listApprovedOfferSubmissions) return
    approvedSubsSynced = true
    try {
      const cached = JSON.parse(localStorage.getItem(approvedSubKey) || '[]')
      if (Array.isArray(cached) && cached.length) applyApprovedSubmissionsToCatalog(cached)
    } catch {}
    supabaseAdapter.listApprovedOfferSubmissions().then(rows => {
      if (Array.isArray(rows)) {
        try { localStorage.setItem(approvedSubKey, JSON.stringify(rows.slice(0, 120))) } catch {}
        applyApprovedSubmissionsToCatalog(rows)
      }
    }).catch(() => {})
  }
  setTimeout(syncApprovedSubmissionsPublic, 250)
  let publicCorpSite = { show_plans_on_site: false, loaded: false }
  function loadPublicCorpSite() {
    if (publicCorpSite.loaded || typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getPublicCorporateCatalog) return
    supabaseAdapter.getPublicCorporateCatalog().then(res => {
      publicCorpSite = {
        show_plans_on_site: !!res?.show_plans_on_site,
        loaded: true
      }
      if (typeof main !== 'undefined' && (location.hash === '#beneficio-empresa' || main.matches('.pnPartnerPage'))) render()
    }).catch(() => { publicCorpSite.loaded = true })
  }
  function loadAdminCorporate(silent = false) {
    if (adminCorpLoading || typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getAuthSession?.()) return
    adminCorpLoading = true
    if (!silent && typeof pageLoader !== 'undefined') pageLoader.show('Carregando módulo Empresarial…')
    supabaseAdapter.getAdminCorporateOverview()
      .then(res => {
        adminCorpLoading = false
        if (!silent && typeof pageLoader !== 'undefined') pageLoader.hide()
        if (res?.ok) {
          adminCorpSettings = res.settings || { show_plans_on_site: false, allow_employee_signup: false }
          adminCorpPlans = Array.isArray(res.plans) ? res.plans : []
          adminCorpCompanies = Array.isArray(res.companies) ? res.companies : []
          adminCorpLoaded = true
          adminCorpError = ''
        } else {
          adminCorpError = res?.error || 'Não foi possível carregar dados empresariais.'
        }
        render()
      })
      .catch(err => {
        adminCorpLoading = false
        if (!silent && typeof pageLoader !== 'undefined') pageLoader.hide()
        adminCorpError = safeUiError(err, 'Não foi possível carregar os dados empresariais agora.')
        render()
      })
  }
  const rulesAcceptedKey = 'novaes.bizRulesAccepted'
  const rulesVer = () => (typeof legalDocs !== 'undefined' && legalDocs.partnerRulesVersion) || '1.0'
  function hasAcceptedRules(email) {
    try {
      const saved = JSON.parse(localStorage.getItem(rulesAcceptedKey) || '{}')
      return saved[email] === rulesVer()
    } catch { return false }
  }
  function markRulesAccepted(email) {
    try {
      const saved = JSON.parse(localStorage.getItem(rulesAcceptedKey) || '{}')
      saved[email] = rulesVer()
      localStorage.setItem(rulesAcceptedKey, JSON.stringify(saved))
    } catch {}
  }
  let bizStore = ''
  let bizTab = 'offers'
  let corpTab = 'overview'
  let corpEmpSearch = ''
  let corpEmpFilter = 'all' // all | active | pending
  let bizCorpData = null
  let bizCorpCheckedUid = ''
  let bizCorpLoading = false
  let bizPortalMode = 'auto' // auto | merchant | corporate
  let adminBizCreateType = 'merchant' // merchant | corporate
  let adminBizCorpSeats = 30
  let adminBizSendInvite = true
  let pendingNewOfferPhoto = ''
  let pendingNewStorePhoto = ''

  function loadBizCorporateDashboard(sess, force = false) {
    if (!sess?.supabaseUid || typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getMyCorporateDashboard) return
    if (bizCorpLoading) return
    if (!force && bizCorpCheckedUid === sess.supabaseUid) return
    bizCorpLoading = true
    supabaseAdapter.getMyCorporateDashboard()
      .then(res => {
        bizCorpLoading = false
        bizCorpCheckedUid = sess.supabaseUid
        bizCorpData = res?.owned_company || null
        const cur = getSession()
        if (cur && cur.supabaseUid === sess.supabaseUid) {
          const companies = platformConfig.getCompanies()
          const hasStore = Boolean(cur.store && companies.some(c => c.name === cur.store))
          const hasCorp = Boolean(bizCorpData)
          const nextType = hasCorp && hasStore ? 'both' : hasCorp ? 'corporate' : 'merchant'
          if (cur.accountType !== nextType) setSession({ ...cur, accountType: nextType })
        }
        render()
      })
      .catch(() => {
        bizCorpLoading = false
        bizCorpCheckedUid = sess.supabaseUid
        render()
      })
  }

  // Controle de sessão separado para Admin e Business (sem senhas fixas no código).
  // Quando supabase-config.js estiver preenchido, a validação passa a ser feita pelo Supabase Auth + RLS.
  const roleKey = 'novaes.panelSession'
  function getSession() {
    try {
      const sbSess = typeof supabaseAdapter !== 'undefined' ? supabaseAdapter.getAuthSession?.() : null
      if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.isConfigured() && !sbSess?.access_token) return null
      const fromLocal = localStorage.getItem(roleKey)
      if (fromLocal) return JSON.parse(fromLocal) || null
      const fromOld = sessionStorage.getItem(roleKey)
      if (fromOld) {
        localStorage.setItem(roleKey, fromOld)
        sessionStorage.removeItem(roleKey)
        return JSON.parse(fromOld) || null
      }
      return null
    } catch { return null }
  }
  function setSession(session) {
    try {
      sessionStorage.removeItem(roleKey)
      if (session) localStorage.setItem(roleKey, JSON.stringify(session))
      else localStorage.removeItem(roleKey)
    } catch {}
  }

  // Efeitos sonoros e visuais sutis para os portais de login (Web Audio API, sem arquivos externos)
  const soundPrefKey = 'novaes.loginSound'
  const authFx = (() => {
    let ctx = null
    function enabled() {
      try { return localStorage.getItem(soundPrefKey) !== 'off' } catch { return true }
    }
    function setEnabled(on) {
      try { localStorage.setItem(soundPrefKey, on ? 'on' : 'off') } catch {}
    }
    function ensureCtx() {
      if (!enabled()) return null
      try {
        const AC = window.AudioContext || window.webkitAudioContext
        if (!AC) return null
        if (!ctx) ctx = new AC()
        if (ctx.state === 'suspended') ctx.resume().catch(() => {})
        return ctx
      } catch { return null }
    }
    function tone(freq, endFreq, dur, vol, type = 'sine', delay = 0) {
      const ac = ensureCtx()
      if (!ac) return
      const now = ac.currentTime + delay
      const osc = ac.createOscillator()
      const gain = ac.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(freq, now)
      if (endFreq && endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur)
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.linearRampToValueAtTime(vol, now + Math.min(0.015, dur * 0.25))
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur)
      osc.connect(gain)
      gain.connect(ac.destination)
      osc.start(now)
      osc.stop(now + dur + 0.02)
    }
    function play(kind) {
      if (!enabled()) return
      if (kind === 'eyeShow') tone(520, 690, 0.08, 0.045, 'sine')
      else if (kind === 'eyeHide') tone(560, 390, 0.08, 0.04, 'sine')
      else if (kind === 'tick') tone(740, 620, 0.045, 0.032, 'triangle')
      else if (kind === 'submit') tone(370, 520, 0.11, 0.05, 'sine')
      else if (kind === 'success') {
        tone(523.25, 523.25, 0.22, 0.055, 'sine', 0)
        tone(659.25, 659.25, 0.24, 0.055, 'sine', 0.08)
        tone(783.99, 783.99, 0.34, 0.06, 'sine', 0.16)
      } else if (kind === 'error') {
        tone(220, 185, 0.12, 0.055, 'sine', 0)
        tone(180, 150, 0.15, 0.048, 'sine', 0.11)
      }
    }
    function icon(on) {
      return on
        ? '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>'
        : '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>'
    }
    function flashCard(form, cls) {
      const card = form?.closest('.bzAuthCard')
      if (!card) return
      card.classList.remove('isShake', 'isSuccess')
      void card.offsetWidth
      card.classList.add(cls)
      if (cls === 'isShake') setTimeout(() => card.classList.remove('isShake'), 520)
    }
    return { enabled, setEnabled, play, icon, flashCard }
  })()

  function particlesHtml() {
    return '<div class="bzParticles" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>'
  }
  function soundBtnHtml() {
    const on = authFx.enabled()
    return `<button type="button" class="bzSoundBtn" data-sound-toggle aria-pressed="${on}" aria-label="${on ? 'Silenciar sons' : 'Ativar sons'}" title="${on ? 'Sons ativados (clique para silenciar)' : 'Sons desativados (clique para ativar)'}">${authFx.icon(on)}</button>`
  }

  function roleLogin(role) {
    const isAdmin = role === 'admin'
    const isSeparated = ['business', 'admin'].includes(document.documentElement.dataset.portal || '')
    const siteHomeHref = isSeparated ? 'https://novaes-connect.vercel.app/' : '#inicio'
    const sitePartnerHref = isSeparated ? 'https://novaes-connect.vercel.app/#seja-parceiro' : '#seja-parceiro'
    if (!isAdmin) {
      let rememberedEmail = ''
      try { rememberedEmail = localStorage.getItem('novaes.rememberBizEmail') || '' } catch {}
      return `<div class="bzAuthWrap">
        <section class="bzAuthCard">
          <div class="bzAuthLeft">
            ${particlesHtml()}
            <div class="bzLogoStage">
              <img src="assets/logo-novaes-slogan.png" alt="Novaes Connect — Conectando negócios ao futuro.">
            </div>
            <span class="bzEyebrow">CONNECT CLUB • PARCEIROS &amp; EMPRESAS</span>
            <h1 class="bzHeroTitle">Conecte sua empresa a clientes e colaboradores</h1>
            <p class="bzHeroSub">Cadastre ofertas da sua loja parceira ou gerencie o plano de benefícios da sua equipe em um só portal.</p>
          </div>
          <div class="bzAuthRight">
            ${soundBtnHtml()}
            <form class="bzForm" data-role-login="business" autocomplete="on">
              <header class="bzFormHead">
                <h2>Acesse sua conta</h2>
                <p>Entre com a conta autorizada da sua loja ou empresa.</p>
              </header>
              <p class="bzAuthError" hidden role="alert"></p>
              <div class="bzField">
                <label for="bzEmailInput">E-mail corporativo</label>
                <div class="bzInputBox">
                  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>
                  <input type="email" name="email" id="bzEmailInput" required placeholder="seuemail@empresa.com.br" value="${escapeHTML(rememberedEmail)}">
                </div>
              </div>
              <div class="bzField">
                <label for="bzPassInput">Senha</label>
                <div class="bzInputBox">
                  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
                  <input type="password" name="password" id="bzPassInput" required minlength="6" placeholder="Digite sua senha">
                  <button type="button" class="bzEyeBtn" data-toggle-pass="bzPassInput" aria-label="Mostrar senha" aria-pressed="false">
                    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
                  </button>
                </div>
              </div>
              <div class="bzRow">
                <label class="bzRemember"><input type="checkbox" name="remember" ${rememberedEmail?'checked':''}> Lembrar acesso</label>
                <a class="bzForgot" href="#recuperar-business">Esqueci minha senha</a>
              </div>
              <button type="submit" class="bzSubmit">Entrar no portal <span aria-hidden="true">→</span></button>
              <div class="bzSecurity">
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2 4 5v6c0 5.25 3.4 9.74 8 11 4.6-1.26 8-5.75 8-11V5l-8-3Z"/></svg>
                <span>Acesso exclusivo para lojas parceiras e empresas autorizadas.</span>
              </div>
              <div class="bzDivider">
                <p>Sua empresa ainda não participa?<br><a href="${sitePartnerHref}">Quero cadastrar minha loja</a></p>
              </div>
              <a class="bzBack" href="${siteHomeHref}">Voltar para o site</a>
            </form>
          </div>
        </section>
      </div>`
    }
    let rememberedAdmin = ''
    try { rememberedAdmin = localStorage.getItem('novaes.rememberAdminEmail') || '' } catch {}
    return `<div class="bzAuthWrap">
      <section class="bzAuthCard admAuthCard">
        <div class="admAuthLeft">
          ${particlesHtml()}
          <div class="admLogoRow">
            <img src="assets/logo-pin.png" alt="">
            <span><b>Novaes</b> <em>Connect</em></span>
          </div>
          <span class="admEyebrow">ADMINISTRAÇÃO • NOVAESWEB</span>
          <h1 class="admHeroTitle">Controle o Connect Club em um só lugar</h1>
          <p class="admHeroSub">Gerencie empresas parceiras, ofertas, categorias e associados com segurança.</p>
        </div>
        <div class="bzAuthRight">
          ${soundBtnHtml()}
          <form class="bzForm" data-role-login="admin" autocomplete="on">
            <header class="bzFormHead">
              <h2>Acesso administrativo</h2>
              <p>Entre com sua conta autorizada da NovaesWeb.</p>
            </header>
            <p class="bzAuthError" hidden role="alert"></p>
            <div class="bzField">
              <label for="admEmailInput">E-mail administrativo</label>
              <div class="bzInputBox admInputBox">
                <input type="email" name="email" id="admEmailInput" required placeholder="seuemail@novaesweb.com.br" value="${escapeHTML(rememberedAdmin)}">
              </div>
            </div>
            <div class="bzField">
              <label for="admPassInput">Senha</label>
              <div class="bzInputBox">
                <input type="password" name="password" id="admPassInput" required minlength="6" placeholder="Digite sua senha">
                <button type="button" class="bzEyeBtn" data-toggle-pass="admPassInput" aria-label="Mostrar senha" aria-pressed="false">
                  <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
                </button>
              </div>
            </div>
            <div class="bzRow">
              <label class="bzRemember"><input type="checkbox" name="remember" ${rememberedAdmin?'checked':''}> Lembrar acesso</label>
              <a class="bzForgot" href="#recuperar-admin">Esqueci minha senha</a>
            </div>
            <button type="submit" class="bzSubmit">Entrar no Admin</button>
            <div class="bzSecurity admSecurity">
              <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#7900ff" stroke-width="2"><path d="M12 2 4 5v6c0 5.25 3.4 9.74 8 11 4.6-1.26 8-5.75 8-11V5l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg>
              <span>Acesso exclusivo para administradores autorizados.</span>
            </div>
            <div class="bzDivider">
              <p class="admSupportLine">Problemas para acessar? <button type="button" class="admSupportBtn" data-admin-support>Fale com o suporte NovaesWeb</button></p>
            </div>
            <a class="admBack" href="${siteHomeHref}">← Voltar para o site</a>
          </form>
        </div>
      </section>
    </div>`
  }

  const photoUrl = src => src ? (src.startsWith('data:') ? src : `assets/${src}.jpg`) : ''
  const thumb = src => src ? `<img src="${photoUrl(src)}" alt="">` : `<span class="acai"></span>`
  const assetLabels = {
    '1574071318508-1cdbab80d002': 'Pizza artesanal',
    pizza2: 'Pizza forno a lenha',
    pizza3: 'Fatia de pizza',
    burger: 'Hambúrguer artesanal',
    burger2: 'Combo hambúrguer',
    '1534438327276-14e5300c3a48': 'Academia',
    '1585747860715-2ba37e788b70': 'Barbearia',
    pets: 'Pet shop',
    wash: 'Lava-rápido',
    coffee2: 'Cafeteria especial',
    cafe: 'Café e ambiente',
    lunch: 'Almoço caseiro',
    bistro: 'Prato bistrô',
    polar: 'Sorveteria',
    salon: 'Salão de beleza',
    market: 'Mercado / hortifrúti',
    bread: 'Padaria artesanal',
    '1606811971618-4486d14f3f99': 'Clínica odontológica',
    fashion: 'Loja de roupas',
    leisure: 'Cinema / lazer',
    travel: 'Viagens e passeios',
    car: 'Oficina mecânica',
    education: 'Educação / cursos',
    homegoods: 'Casa e decoração',
    spa: 'Estética e spa',
    service: 'Serviços locais',
    tech: 'Tecnologia'
  }
  const assetOptions = selected => platformConfig.defaultAssets.map(a =>
    `<option value="${a}" ${selected===a?'selected':''}>${assetLabels[a] || a}</option>`).join('')

  function readImageFile(input, cb) {
    const file = input.files?.[0]
    if (!file) return
    if (file.size > 1_200_000) {
      notice('Imagem muito grande', '<p>Escolha uma imagem menor que 1,2 MB para salvar na prévia local.</p>')
      input.value = ''
      return
    }
    const reader = new FileReader()
    reader.onload = () => cb(String(reader.result))
    reader.readAsDataURL(file)
  }

  function roleRecover(role) {
    const isAdmin = role === 'admin'
    return `<div class="pnAuthWrap">
      <section class="pnAuthCard ${isAdmin?'pnAuthAdmin':'pnAuthBiz'}">
        <div class="pnAuthBrand">
          <div class="pnAuthLogoBox"><img src="assets/logo-novaes.png" alt="Novaes Connect"></div>
          <span class="pnAuthBadge">RECUPERAÇÃO DE SENHA</span>
          <h1>Definir nova senha</h1>
          <p>Digite seu e-mail cadastrado. Se ele estiver na nossa base, enviaremos um link seguro para você criar uma nova senha.</p>
        </div>
        <form class="pnAuthForm" data-role-recover="${role}" autocomplete="on">
          <label>E-mail cadastrado
            <input type="email" name="email" required placeholder="${isAdmin?'admin@novaesweb.com.br':'lojista@sualoja.com.br'}">
          </label>
          <button type="submit" class="pnBtn pnAuthSubmit">Enviar link por e-mail</button>
          <a class="pnAuthBack" href="#${isAdmin?'login-admin':'login-business'}">← Voltar para o login</a>
        </form>
      </section>
    </div>`
  }

  function newPasswordScreen() {
    const hasToken = typeof supabaseAdapter !== 'undefined' && Boolean(supabaseAdapter.getRecoveryToken?.() || supabaseAdapter.getAuthSession?.()?.access_token)
    const isInvite = typeof supabaseAdapter !== 'undefined' && supabaseAdapter.getRecoveryType?.() === 'invite'
    return `<div class="pnAuthWrap">
      <section class="pnAuthCard pnAuthBiz">
        <div class="pnAuthBrand">
          <div class="pnAuthLogoBox"><img src="assets/logo-novaes.png" alt="Novaes Connect"></div>
          <span class="pnAuthBadge">${isInvite?'CONVITE BUSINESS · BEM-VINDO':'NOVA SENHA SEGURA'}</span>
          <h1>${isInvite?'Ative sua conta da loja':'Crie sua senha'}</h1>
          <p>${isInvite
            ? 'Sua loja foi convidada para o Novaes Connect Business. Crie uma senha pessoal abaixo para acessar seu painel exclusivo de promoções.'
            : 'Escolha uma senha com pelo menos 8 caracteres, com letra e número.'}</p>
        </div>
        <form class="pnAuthForm" id="newPasswordForm" autocomplete="new-password">
          ${!hasToken?'<p class="pnAuthNote">Abra esta página diretamente pelo link recebido no seu e-mail ou solicite um novo link.</p>':''}
          <label>Crie sua senha *
            <input type="password" name="password" required minlength="8" placeholder="Mínimo 8 caracteres, com letra e número">
          </label>
          <label>Confirmar senha *
            <input type="password" name="confirmPassword" required minlength="8" placeholder="Repita a senha">
          </label>
          <button type="submit" class="pnBtn pnAuthSubmit" ${!hasToken?'disabled':''}>${isInvite?'Salvar senha e ir para o Business':'Salvar nova senha'}</button>
          <a class="pnAuthBack" href="#login-business">Ir para login Business</a>
        </form>
      </section>
    </div>`
  }

  function adminStoreListHtml() {
    const st = platformConfig.state
    const term = normalize(adminSearch.trim())
    const companies = platformConfig.getCompanies()
    const filtered = companies.filter(c => {
      const paused = st.businessStatus[c.name] === 'paused'
      const deals = offers.filter(o => o.name === c.name)
      const activeCount = deals.filter(d => d.active !== false).length
      if (adminStatusFilter === 'active' && paused) return false
      if (adminStatusFilter === 'paused' && !paused) return false
      if (adminStatusFilter === 'empty' && activeCount > 0) return false
      if (adminStatusFilter === 'vip' && !getAdminStoreSetting(c.name).client_club_enabled) return false
      if (adminCatFilter !== 'Todos' && c.category !== adminCatFilter) return false
      return normalize(c.name + ' ' + c.category + ' ' + c.neighborhood).includes(term)
    })
    const visible = filtered.slice(0, adminLimit)
    if (!visible.length) return '<div class="pnCard"><p>Nenhuma loja encontrada com esses filtros.</p></div>'
    const items = visible.map(c => {
      const paused = st.businessStatus[c.name] === 'paused'
      const deals = offers.filter(o => o.name === c.name)
      const activeCount = deals.filter(d => d.active !== false).length
      const scfg = getAdminStoreSetting(c.name)
      const vipBadge = scfg.client_club_enabled ? `<span class="pnPill pnVipPill">VIP ${Number(scfg.client_club_seats||30)}</span>` : ''
      const directBadge = scfg.auto_approve ? `<span class="pnPill pnDirectPill">Direto</span>` : ''
      if (adminView === 'grid') {
        return `<button type="button" class="pnCard pnStoreTile" data-admin-open-store="${escapeHTML(c.name)}">
          <div class="pnTileImg">${thumb(c.photo)}<span class="pnPill ${paused?'pnPaused':'pnActive'}">${paused?'Pausada':'Ativa'}</span></div>
          <div class="pnTileBody">
            <strong>${escapeHTML(c.name)}</strong>
            <small>${escapeHTML(c.category)} · ${escapeHTML(c.neighborhood)}</small>
            <span class="pnTileCount">${activeCount}/${deals.length} promoções ativas ${vipBadge}${directBadge}</span>
          </div>
        </button>`
      }
      return `<div class="pnRow" role="button" tabindex="0" data-admin-open-store="${escapeHTML(c.name)}">
        <div class="pnRowThumb">${thumb(c.photo)}</div>
        <div class="pnRowInfo">
          <strong>${escapeHTML(c.name)} <span class="qrCodePill">#${typeof getStoreCode==='function'?getStoreCode(c.name):''}</span></strong>
          <small>${escapeHTML(c.category)} · ${escapeHTML(c.neighborhood)}</small>
        </div>
        ${vipBadge}${directBadge}
        <span class="pnRowCount">${activeCount}/${deals.length} ${activeCount===1?'ativa':'ativas'}</span>
        <span class="pnPill ${paused?'pnPaused':'pnActive'}">${paused?'Pausada':'Ativa'}</span>
        <button type="button" class="pnBtnToggle pnRowToggle ${paused?'isOn':'isOff'}" data-toggle-store="${escapeHTML(c.name)}" aria-label="${paused?'Ativar':'Pausar'} ${escapeHTML(c.name)}">${paused?'Ativar':'Pausar'}</button>
        <span class="pnRowArrow" aria-hidden="true">${icon('right')}</span>
      </div>`
    }).join('')
    const moreBtn = filtered.length > adminLimit
      ? `<button type="button" class="pnBtnGhost pnMoreBtn" data-admin-more>Mostrar mais (${filtered.length - adminLimit} restantes)</button>`
      : ''
    return `<div class="${adminView==='grid'?'pnStoreGrid':'pnRowList'}">${items}</div>${moreBtn}`
  }

  function adminStoreDetail(companyName) {
    const st = platformConfig.state
    const company = offers.find(o => o.name === companyName)
    if (!company) { adminSelectedStore = ''; return '' }
    const storeDeals = offers.filter(o => o.name === companyName)
    const paused = st.businessStatus[company.name] === 'paused'

    const storeSetting = getAdminStoreSetting(company.name)
    return `<div class="pnDetailBar">
      <button type="button" class="pnBtnGhost pnNoMargin" data-admin-close-store>← Voltar para lojas</button>
      <button type="button" class="pnBtnToggle ${paused?'isOff':'isOn'}" data-toggle-store="${escapeHTML(company.name)}">${paused?'Ativar loja':'Pausar loja'}</button>
    </div>
    <section class="pnCard pnHeroStore">
      <div class="pnThumb pnThumbXl">${thumb(company.photo)}</div>
      <div class="pnGrow">
        <span class="pnPill ${paused?'pnPaused':'pnActive'}">${paused?'Loja pausada':'Loja ativa'}</span>
        <span class="qrCodePill" style="margin-left:6px">Código #${typeof getStoreCode==='function'?getStoreCode(company.name):''}</span>
        <h2>${escapeHTML(company.name)}</h2>
        <p>${escapeHTML(company.category)} · ${escapeHTML(company.neighborhood)} · ${escapeHTML(company.address)}</p>
        <div class="pnImgControl pnCompactImg">
          <label>Trocar imagem principal
            <select data-admin-photo="${escapeHTML(company.name)}">${assetOptions(st.businessPhotos[company.name] || company.photo)}</select>
          </label>
          <label class="pnUploadBtn">Enviar foto<input type="file" accept="image/*" data-upload-store="${escapeHTML(company.name)}"></label>
        </div>
        <div class="pnOccEditor">
          <small>Ideal para (clique para marcar):</small>
          <div class="pnCatChips">
            ${occasionOptions.map(([k,lbl]) => `<button type="button" class="pnCatChip" data-toggle-store-occ="${escapeHTML(company.name)}" data-occ-key="${k}" aria-pressed="${(company.occasions||[]).includes(k)}">${lbl}</button>`).join('')}
          </div>
        </div>
      </div>
    </section>
    <form class="pnCard pnForm pnGovCard" id="adminStoreGovForm" data-gov-store="${escapeHTML(company.name)}">
      <div class="pnCardHead">
        <h2>Aprovação &amp; Módulo "Meus Clientes VIP"</h2>
        <span class="pnPill ${storeSetting.client_club_enabled?'pnActive':'pnPaused'}">${storeSetting.client_club_enabled?`Clientes liberado (${storeSetting.client_club_seats||30} vagas)`:'🔒 Meus Clientes travado'}</span>
      </div>
      <div class="pnGovChecks">
        <label class="pnSwitchRow">
          <span><strong>Publicação direta (sem fila de aprovação)</strong><small>Se desligado, toda promoção ou alteração desta loja cai primeiro em <b>Aprovações</b> para você revisar.</small></span>
          <span class="pnSwitch"><input type="checkbox" name="auto_approve" ${storeSetting.auto_approve?'checked':''}><i></i></span>
        </label>
        <label class="pnSwitchRow isVip">
          <span><strong>Liberar "Meus Clientes VIP" (Clube da loja)</strong><small>Quando ligado, a loja pode cadastrar os próprios clientes VIP com CPF validado e código único <code>VIP-XXXXXX</code>.</small></span>
          <span class="pnSwitch"><input type="checkbox" name="client_club_enabled" ${storeSetting.client_club_enabled?'checked':''}><i></i></span>
        </label>
      </div>
      <div class="pnGrid2" style="margin-top:10px">
        <label>Limite de clientes VIP nesta loja
          <input type="number" name="client_club_seats" min="0" max="5000" value="${Number(storeSetting.client_club_seats??30)}">
          <div class="pnSeatPresets" style="margin-top:6px"><span>Atalhos:</span>${[10,20,30,50,100].map(n => `<button type="button" data-gov-seat="${n}">${n}</button>`).join('')}</div>
        </label>
        <label>Plano vinculado
          <select name="client_club_plan_code">
            ${(partnerVipPlans.length?partnerVipPlans:[{code:'vip-30',name:'Plano Clientes VIP · Até 30 clientes'}]).map(pl => `<option value="${escapeHTML(pl.code)}" ${(storeSetting.client_club_plan_code||'vip-30')===pl.code?'selected':''}>${escapeHTML(pl.name)}</option>`).join('')}
          </select>
        </label>
      </div>
      ${(() => {
        const calc = calcVipMonthly(storeSetting.client_club_seats ?? 30)
        return `<div class="pnAutoCalcBox" data-vip-calc-preview>
          <span>💳 <strong>Fatura mensal calculada automaticamente:</strong> ${calc.qty} vagas × ${calc.unitLabel}</span>
          <strong>${calc.totalLabel}<small>/mês</small></strong>
        </div>`
      })()}
      <button type="submit" class="pnBtn pnBtnGreen">Salvar controles desta loja</button>
    </form>
    <section class="pnCard">
      <div class="pnCardHead"><h2>Acesso do Lojista (Business)</h2><span class="pnPill pnActive">Acesso seguro</span></div>
      <p>Peça para o dono da loja criar uma conta no site (<code>#cadastro</code>) e digite o e-mail dele abaixo para liberar o acesso ao painel <strong>Business</strong>.</p>
      <form class="pnInlineAdd" data-grant-biz="${escapeHTML(company.name)}">
        <input type="email" name="bizEmail" required placeholder="email-do-lojista@loja.com.br">
        <button type="submit" class="pnBtn pnNoMargin">Liberar acesso Business</button>
      </form>
      <small style="color:#6a5f7a">Link do portal do lojista: <code>https://novaes-parceiros.vercel.app/</code></small>
    </section>
    <h2 class="pnSectionH2">Promoções desta loja (${storeDeals.length})</h2>
    <p class="pnHint">🔒 Você pode <strong>trocar a imagem</strong> e <strong>ativar/desativar</strong> cada promoção. O texto, desconto e regras só podem ser alterados pelo lojista.</p>
    <div class="pnDealGrid">
      ${storeDeals.map(d => {
        const isOn = d.active !== false
        return `<article class="pnCard pnDealCard ${isOn?'':'pnDealOff'}">
          <div class="pnDealHead">
            <div class="pnThumb">${thumb(d.photo)}</div>
            <div class="pnGrow">
              <span class="pnPill ${isOn?'pnActive':'pnPaused'}">${isOn?'Promoção ativa':'Desativada'}</span>
              <h3>${d.discount}% OFF · ${escapeHTML(d.terms)}</h3>
              <small>${escapeHTML(d.products)}</small>
            </div>
          </div>
          <p class="pnDealRule">${escapeHTML(d.rule)}</p>
          <div class="pnDealFooter">
            <label class="pnUploadBtn">Trocar imagem<input type="file" accept="image/*" data-upload-offer="${d.id}"></label>
            <button type="button" class="pnBtnToggle ${isOn?'isOff':'isOn'}" data-toggle-offer="${d.id}">${isOn?'Desativar promoção':'Ativar promoção'}</button>
          </div>
        </article>`
      }).join('')}
    </div>`
  }

  // Rascunho do wizard interativo #seja-parceiro
  let leadStep = 1
  const emptyLeadDraft = () => ({
    businessName: '', category: 'Restaurantes', occasions: ['familia', 'amigos'],
    city: '', neighborhood: '', street: '', number: '', reference: '',
    ownerName: '', whatsapp: '', email: '', social: '',
    benefitIdea: '', notes: ''
  })
  let leadDraft = emptyLeadDraft()
  let newStoreOcc = ['familia', 'amigos']
  const weekDays = ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom']
  const limitOptions = [
    ['once', 'Uma vez por associado (uso único na loja)'],
    ['monthly', 'Uma vez por mês por associado']
  ]
  const limitLabelOf = (code, fallback) => (limitOptions.find(([k]) => k === code)?.[1]) || fallback || 'Uma vez por mês por associado'
  const inferLimitCode = o => o.usageLimit === 'once' || o.first || /Uma vez por associado$/i.test(o.limit || '') ? 'once' : 'monthly'
  let newOfferDays = [...weekDays]

  function formatWhatsapp(val) {
    const d = String(val || '').replace(/\D/g, '').slice(0, 11)
    if (d.length <= 2) return d
    if (d.length <= 6) return `(${d.slice(0,2)}) ${d.slice(2)}`
    if (d.length <= 10) return `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`
    return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`
  }

  function formatCpfInput(val) {
    const d = String(val || '').replace(/\D/g, '').slice(0, 11)
    if (d.length <= 3) return d
    if (d.length <= 6) return `${d.slice(0,3)}.${d.slice(3)}`
    if (d.length <= 9) return `${d.slice(0,3)}.${d.slice(3,6)}.${d.slice(6)}`
    return `${d.slice(0,3)}.${d.slice(3,6)}.${d.slice(6,9)}-${d.slice(9)}`
  }

  function isValidCpfJs(raw) {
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

  function buildEmpInviteMessage(companyName, empName, inviteCode) {
    const first = String(empName || '').trim().split(/\s+/)[0] || 'Colaborador'
    return `Olá, ${first}! A empresa *${companyName}* liberou seu benefício nominal no clube de descontos *Novaes Connect*.\n\nSua credencial individual de uso único (vinculada exclusivamente ao seu CPF):\n🔑 Código: *${inviteCode}*\n\nAtive agora confirmando seu CPF em:\nhttps://novaes-connect.vercel.app/?emp=${encodeURIComponent(inviteCode)}#ativar-empresa`
  }

  function buildEmpWaUrl(phone, msg) {
    const digits = String(phone || '').replace(/\D/g, '')
    if (digits.length >= 10) {
      const waNum = digits.startsWith('55') ? digits : '55' + digits
      return `https://wa.me/${waNum}?text=${encodeURIComponent(msg)}`
    }
    return `https://wa.me/?text=${encodeURIComponent(msg)}`
  }

  function partnerSignup() {
    if (!leadDraft.city) leadDraft.city = city === nationwide ? 'Nova Santa Rita, RS' : city
    const catOpts = Object.keys(categories).map(cat =>
      `<option ${leadDraft.category===cat?'selected':''}>${escapeHTML(cat)}</option>`).join('')
    const quickCats = ['Restaurantes','Pizzarias','Hamburguerias','Cafeterias','Barbearias','Academias','Pet shops','Salões de beleza']
      .filter(c => categories[c])
    const benefitIdeas = ['15% de desconto','20% de desconto','30% na primeira compra','Compre 1 e leve 2','Brinde especial']

    if (leadSent) {
      return `<div class="pnPartnerPage">
        <section class="pnCard pnLeadSuccess">
          <div class="pnSuccessIcon">✓</div>
          <span class="pnEyebrow">${leadRemote?"SOLICITAÇÃO RECEBIDA":"RASCUNHO LOCAL"}</span>
          <h1>${leadRemote?'Cadastro enviado para análise':'Cadastro sem confirmação de envio'}</h1>
          <p>${leadRemote?'Aguarde a análise da NovaesWeb.':'O servidor não confirmou o recebimento. Verifique sua conexão.'}</p>
          <ol class="pnOnboardList">
            <li>A NovaesWeb analisa o cadastro da loja.</li>
            <li>Se aprovado, você recebe o convite no e-mail informado.</li>
            <li>Crie a senha e entre no portal do lojista.</li>
            <li>Aceite as regras e publique a primeira oferta.</li>
            <li>No caixa, valide o código de 6 dígitos do cliente.</li>
          </ol>
          <div class="pnActionsCenter">
            <a class="pnBtn pnNoMargin" href="#inicio">Voltar para o início</a>
            <button type="button" class="pnBtnGhost pnNoMargin" data-lead-again>Cadastrar outra empresa</button>
          </div>
        </section>
      </div>`
    }

    const stepsMeta = [
      [1, 'Empresa'],
      [2, 'Contato'],
      [3, 'Envio']
    ]
    const progressPct = Math.round(((leadStep - 1) / 2) * 100)
    const stepper = `<div class="pnStepper" aria-label="Etapas do cadastro">
      <div class="pnStepTrack"><i style="width:${progressPct}%"></i></div>
      ${stepsMeta.map(([num, lbl]) => `
        <button type="button" class="pnStepDot ${leadStep===num?'isActive':leadStep>num?'isDone':''}" data-lead-goto="${num}">
          <b>${leadStep>num?'✓':num}</b><span>${lbl}</span>
        </button>`).join('')}
    </div>`

    let stepBody = ''
    if (leadStep === 1) {
      stepBody = `<div class="pnWizPane">
        <h2>Qual é o nome da sua empresa?</h2>
        <p class="pnWizSub">Escolha a categoria para ajudarmos os clientes da sua cidade a encontrar você.</p>
        <label>Nome comercial da empresa *
          <input type="text" name="businessName" required minlength="2" placeholder="Ex.: Padaria do Sol" value="${escapeHTML(leadDraft.businessName)}">
        </label>
        <label>Categoria principal *</label>
        <div class="pnCatChips">
          ${quickCats.map(cat => `<button type="button" class="pnCatChip" data-pick-cat="${escapeHTML(cat)}" aria-pressed="${leadDraft.category===cat}">${escapeHTML(cat)}</button>`).join('')}
        </div>
        <label>Ou escolha outra categoria
          <select name="category">${catOpts}</select>
        </label>
        <label>Ideal para (marque uma ou mais opções)</label>
        <div class="pnCatChips">
          ${occasionOptions.map(([k,lbl]) => `<button type="button" class="pnCatChip" data-draft-occ="${k}" aria-pressed="${leadDraft.occasions.includes(k)}">${lbl}</button>`).join('')}
        </div>
        <div class="pnWizNav">
          <span></span>
          <button type="button" class="pnBtn pnNoMargin" data-lead-next="2">Continuar para endereço ${icon('right')}</button>
        </div>
      </div>`
    } else if (leadStep === 2) {
      stepBody = `<div class="pnWizPane">
        <h2>Onde fica sua empresa e como falamos com você?</h2>
        <p class="pnWizSub">O endereço completo ajuda nossa equipe a visitar sua loja ou confirmar sua localização no mapa.</p>
        <div class="pnGridAddr">
          <label>Rua / Avenida *<input type="text" name="street" required placeholder="Ex.: Av. das Flores" value="${escapeHTML(leadDraft.street)}"></label>
          <label>Número *<input type="text" name="number" required placeholder="Ex.: 120" value="${escapeHTML(leadDraft.number)}"></label>
        </div>
        <div class="pnGrid2">
          <label>Bairro *<input type="text" name="neighborhood" required placeholder="Ex.: Centro" value="${escapeHTML(leadDraft.neighborhood)}"></label>
          <label>Cidade *<input type="text" name="city" required value="${escapeHTML(leadDraft.city)}"></label>
        </div>
        <label>Complemento / Ponto de referência (opcional)
          <input type="text" name="reference" placeholder="Ex.: Sala 2, em frente à praça" value="${escapeHTML(leadDraft.reference)}">
        </label>
        <div class="pnGrid2">
          <label>Seu nome (responsável) *<input type="text" name="ownerName" required minlength="2" placeholder="Ex.: João Silva" value="${escapeHTML(leadDraft.ownerName)}"></label>
          <label>WhatsApp com DDD *<input type="tel" name="whatsapp" required placeholder="(51) 99999-9999" value="${escapeHTML(formatWhatsapp(leadDraft.whatsapp))}"></label>
        </div>
        <div class="pnWizNav">
          <button type="button" class="pnBtnGhost pnNoMargin" data-lead-goto="1">← Voltar</button>
          <button type="button" class="pnBtn pnNoMargin" data-lead-next="3">Revisar e enviar ${icon('right')}</button>
        </div>
      </div>`
    } else {
      const fullAddr = [leadDraft.street, leadDraft.number].filter(Boolean).join(', ')
      stepBody = `<div class="pnWizPane">
        <h2>Revise sua solicitação</h2><details><summary>Adicionar oferta e informações opcionais</summary>
        <p class="pnWizSub">Você poderá mudar ou pausar suas promoções quando quiser no painel do lojista.</p>
        <label>Sugestões rápidas</label>
        <div class="pnCatChips">
          ${benefitIdeas.map(idea => `<button type="button" class="pnCatChip" data-pick-idea="${escapeHTML(idea)}" aria-pressed="${leadDraft.benefitIdea===idea}">${escapeHTML(idea)}</button>`).join('')}
        </div>
        <label>Descreva o benefício (opcional)
          <input type="text" name="benefitIdea" placeholder="Ex.: 20% de desconto na primeira compra" value="${escapeHTML(leadDraft.benefitIdea)}">
        </label>
        <div class="pnGrid2">
          <label>E-mail (opcional)<input type="email" name="email" placeholder="contato@sualoja.com.br" value="${escapeHTML(leadDraft.email)}"></label>
          <label>Instagram ou site (opcional)<input type="text" name="social" placeholder="@sualoja ou sualoja.com.br" value="${escapeHTML(leadDraft.social)}"></label>
        </div>
        <label>Melhor horário para contato / observações (opcional)
          <textarea name="notes" rows="2" placeholder="Ex.: Prefiro falar no WhatsApp à tarde.">${escapeHTML(leadDraft.notes)}</textarea>
        </label>
        </details><div class="pnWizSummary">
          <span class="pnEyebrow">RESUMO DO ENVIO</span>
          <strong>${escapeHTML(leadDraft.businessName||'Sua empresa')}</strong>
          <small>${escapeHTML(leadDraft.category)} · ${escapeHTML(fullAddr||'Endereço')} — ${escapeHTML(leadDraft.neighborhood||'Bairro')}, ${escapeHTML(leadDraft.city)}</small>
          <small>Responsável: ${escapeHTML(leadDraft.ownerName||'—')} · WhatsApp: ${escapeHTML(formatWhatsapp(leadDraft.whatsapp)||'—')}</small>
        </div>
        <div class="pnWizNav">
          <button type="button" class="pnBtnGhost pnNoMargin" data-lead-goto="2">← Voltar</button>
          <button class="pnBtn" type="submit">Enviar cadastro agora</button>
        </div>
        <p class="pnLeadPrivacy">Gratuito e sem CPF. Ao enviar, você concorda com as <a href="#regras-parceria" style="color:#7900ff;text-decoration:underline">Regras da Parceria</a>, <a href="#termos" style="color:#7900ff;text-decoration:underline">Termos de Uso</a> e <a href="#privacidade" style="color:#7900ff;text-decoration:underline">Política de Privacidade</a>.</p>
      </div>`
    }

    return `<div class="pnPartnerPage">
      <div class="pnHead">
        <div>
          <span class="pnEyebrow">SEJA PARCEIRO · GRATUITO</span>
          <h1>Cadastrar minha empresa</h1>
        </div>
        <a class="pnBack" href="#perfil">Voltar</a>
      </div>
      <div class="pnDoorGrid">
        <a class="pnDoor isOn" href="#seja-parceiro"><strong>🏪 Sou loja</strong><span>Quero colocar minha loja no clube</span></a>
        <a class="pnDoor" href="#beneficio-empresa"><strong>🏢 Sou empresa</strong><span>Quero dar benefício aos meus funcionários</span></a>
      </div>
      <section class="pnCard pnOnboardCard">
        <h2>Como a loja entra no clube</h2>
        <ol class="pnOnboardList">
          <li><strong>Envie o cadastro abaixo</strong> com nome da loja, cidade e WhatsApp.</li>
          <li><strong>Aguarde a análise</strong> da NovaesWeb.</li>
          <li><strong>Ative o acesso</strong> e publique sua oferta.</li>
          <li><strong>Valide o QR</strong> direto no caixa.</li>
        </ol>
      </section>
      <section class="pnPartnerHero">
        <div>
          <span class="pnHeroFreePill">100% GRATUITO PARA LOJAS</span>
          <h2>Coloque sua loja no ar sem pagar nada e atraia mais clientes!</h2>
          <p>Você <strong>não paga mensalidade nem taxa para participar</strong>. Sua loja ganha divulgação local no Novaes Connect e só oferece o benefício que escolher.</p>
        </div>
        <div class="pnPartnerPerks">
          <span>✓ Zero custo para entrar</span>
          <span>✓ Marketing local no app</span>
          <span>✓ Mais clientes no seu balcão</span>
          <span>✓ Controle total das promoções</span>
        </div>
      </section>
      <form class="pnCard pnForm" id="storeSignupForm">
        <div class="pnCardHead">
          <h2>Quero colocar minha loja no clube</h2>
          <span class="pnPill pnActive">Grátis · Cadastro de Loja</span>
        </div>
        <p>Preencha abaixo que a equipe NovaesWeb entra em contato pelo WhatsApp para ativar sua loja.</p>
        <div class="pnGrid2">
          <label>Nome da loja *<input name="businessName" required minlength="2" placeholder="Ex.: Pizzaria da Praça"></label>
          <label>Categoria<select name="category">${Object.keys(categories).map(cat => `<option>${escapeHTML(cat)}</option>`).join('')}</select></label>
        </div>
        <div class="pnGrid2">
          <label>Nome do responsável *<input name="ownerName" required minlength="2" placeholder="Ex.: Carlos Souza"></label>
          <label>WhatsApp *<input name="whatsapp" required minlength="8" placeholder="(51) 99999-9999"></label>
        </div>
        <div class="pnGrid2">
          <label>Cidade *<input name="city" required value="Nova Santa Rita, RS"></label>
          <label>Bairro *<input name="neighborhood" required placeholder="Ex.: Centro"></label>
        </div>
        <label>Ideia de desconto / benefício (opcional)<input name="benefitIdea" placeholder="Ex.: 20% OFF no combo família"></label>
        <label>Observação (opcional)<textarea name="notes" rows="2" placeholder="Instagram, horário de atendimento ou dúvida"></textarea></label>
        <button class="pnBtn pnBtnWide" type="submit">Enviar cadastro da minha loja</button>
      </form>
      <section class="pnCard">
        <div class="pnCardHead">
          <h2>Indique uma empresa e ganhe desconto</h2>
          <span class="pnPill" style="background:#faf5ff;color:#6d00f5;border:1px solid #d8b4fe">Recompensa mensal</span>
        </div>
        <p>Não é dono da loja? Indique a empresa onde você trabalha ou uma loja da sua cidade — <strong>se ela aceitar entrar, você ganha desconto todo mês!</strong></p>
        <form class="pnForm" id="companyReferForm">
          <label>Seu nome completo *<input name="ownerName" required minlength="2" value="${escapeHTML(typeof supabaseAdapter!=='undefined'?(supabaseAdapter.getAuthSession?.()?.user?.user_metadata?.full_name||''):'')}" placeholder="Ex.: João Silva"></label>
          <div class="pnGrid2">
            <label>Seu WhatsApp *<input name="whatsapp" required minlength="8" placeholder="(51) 99999-9999"></label>
            <label>Seu e-mail (para o desconto)<input type="email" name="email" value="${escapeHTML(typeof supabaseAdapter!=='undefined'?(supabaseAdapter.getAuthSession?.()?.user?.email||''):'')}" placeholder="voce@email.com"></label>
          </div>
          <label>Nome da empresa indicada *<input name="businessName" required minlength="2" placeholder="Ex.: Empresa onde você trabalha ou loja"></label>
          <label>Cidade (opcional)<input name="city" placeholder="Ex.: Nova Santa Rita, RS"></label>
          <label>Tipo de indicação
            <select name="kind">
              <option value="empresa">Empresa onde eu trabalho (benefício RH)</option>
              <option value="loja">Loja ou restaurante da minha cidade</option>
            </select>
          </label>
          <label>Observação (opcional)<textarea name="notes" rows="2" placeholder="Ex.: Contato do RH, endereço ou por que recomenda essa empresa"></textarea></label>
          <button class="pnBtn pnBtnGhost pnBtnWide" type="submit">Enviar indicação</button>
        </form>
      </section>
    </div>`
  }

  function companyBenefitSignup() {
    if (!publicCorpSite.loaded) setTimeout(loadPublicCorpSite, 40)
    const showCorpPlans = !!publicCorpSite.show_plans_on_site
    return `<div class="pnPartnerPage">
      <div class="pnHead">
        <div>
          <span class="pnEyebrow">BENEFÍCIO PARA FUNCIONÁRIOS</span>
          <h1>Sou empresa</h1>
        </div>
        <a class="pnBack" href="#perfil">Voltar</a>
      </div>
      <div class="pnDoorGrid">
        <a class="pnDoor" href="#seja-parceiro"><strong>🏪 Sou loja</strong><span>Quero colocar minha loja no clube</span></a>
        <a class="pnDoor isOn" href="#beneficio-empresa"><strong>🏢 Sou empresa</strong><span>Quero dar benefício aos meus funcionários</span></a>
      </div>
      <section class="pnPartnerHero">
        <div>
          <span class="pnHeroFreePill">BENEFÍCIO CORPORATIVO PARA FUNCIONÁRIOS</span>
          <h2>Ofereça o Novaes Connect para toda sua equipe sem código!</h2>
          <p>Você cadastra Nome, CPF e E-mail no painel da empresa — o funcionário só escolhe sua empresa, confirma CPF e e-mail e já usa!</p>
        </div>
      </section>
      <div class="pnSplit2">
        <section class="pnCard">
          <h2>A empresa paga as vagas</h2>
          ${showCorpPlans
            ? `<p>Pacotes atuais: 10 vagas por R$ 89,90, 30 por R$ 219,90 e 100 por R$ 599,00. O RH inclui e remove funcionários no painel.</p>
          <a class="pnBtn" href="#carteira">Ver planos empresariais</a>`
            : `<p>A NovaesWeb cria a conta da empresa e define o limite de funcionários, por exemplo 30 vagas. O RH não consegue passar desse número. Se precisar de mais, o limite é aumentado depois.</p>`}
        </section>
        <section class="pnCard">
          <h2>Convênio com 20% para o funcionário</h2>
          <p>A empresa não assume a mensalidade de todo mundo. O RH cadastra Nome, CPF e E-mail do colaborador e ele assina com 20% de desconto.</p>
        </section>
      </div>
      <form class="pnCard pnForm" id="companyBenefitForm">
        <div class="pnCardHead">
          <h2>Quero dar benefício aos meus funcionários</h2>
          <span class="pnPill" style="background:#e0f2fe;color:#075985">Benefício Empresarial (RH)</span>
        </div>
        <label>Nome da empresa *<input name="businessName" required minlength="2" placeholder="Ex.: Metalúrgica Sul"></label>
        <div class="pnGrid2">
          <label>Responsável (RH / Gestor) *<input name="ownerName" required minlength="2" placeholder="Ex.: Mariana Costa"></label>
          <label>WhatsApp *<input name="whatsapp" required minlength="8" placeholder="(51) 99999-9999"></label>
        </div>
        <div class="pnGrid2">
          <label>Cidade *<input name="city" required value="Nova Santa Rita, RS"></label>
          <label>Quantos funcionários?<input name="notes" placeholder="Ex.: 25 pessoas"></label>
        </div>
        <label>Modelo
          <select name="kind">
            <option value="vagas">A empresa paga as vagas</option>
            <option value="convenio">Convênio: funcionário paga com 20% OFF</option>
          </select>
        </label>
        <button class="pnBtn pnBtnWide" type="submit">Solicitar plano para minha empresa</button>
      </form>
    </div>`
  }

  function admin() {
    const sess = getSession()
    if (!sess || sess.role !== 'admin') return roleLogin('admin')
    if (!adminApprovalsLoaded && !adminApprovalsLoading && typeof supabaseAdapter !== 'undefined' && supabaseAdapter.getAuthSession?.()) {
      setTimeout(() => loadAdminApprovals(true), 80)
    }
    const st = platformConfig.state
    const companies = platformConfig.getCompanies()
    const totalRefs = st.referrals.reduce((s, r) => s + r.count, 0)
    const newLeadsCount = st.leads.filter(l => l.status === 'new').length
    const newFbCount = st.feedbacks.filter(f => f.status === 'new').length
    const activeOffers = offers.filter(o => !o.hiddenByAdmin && o.active !== false).length
    const pendingApvCount = adminApprovals.filter(s => s.status === 'pending').length
    const navGroups = [
      {
        label: 'Operação',
        items: [
          ['stores', 'Lojas', 'grid', companies.length, ''],
          ['approvals', 'Aprovações', 'shield', pendingApvCount || (adminApprovalsLoaded ? '0' : ''), pendingApvCount ? 'isAlert' : ''],
          ['newStore', 'Nova loja', 'tag', '', ''],
          ['leads', 'Leads', 'bell', newLeadsCount || st.leads.length, newLeadsCount ? 'isAlert' : '']
        ]
      },
      {
        label: 'Pessoas & Empresas',
        items: [
          ['members', 'Associados', 'users', adminMembersLoaded ? adminMembers.length : '', ''],
          ['corporate', 'Empresarial', 'users', adminCorpLoaded ? adminCorpCompanies.length : '', ''],
          ['bizAccounts', 'Acessos Business', 'users', bizAccountsLoaded ? bizAccounts.length : '', '']
        ]
      },
      {
        label: 'Financeiro',
        isFinance: true,
        items: [
          ['finance', 'Financeiro', 'wallet', '', 'isGreen'],
          ['referrals', 'Indicações', 'gift', totalRefs || '', '']
        ]
      },
      {
        label: 'Comunicação & Segurança',
        items: [
          ['push', 'Push / Avisos', 'bell', pushStatus.vapid_configured ? 'ON' : '', pushStatus.vapid_configured ? 'isGreen' : ''],
          ['feedback', 'Feedbacks', 'heart', newFbCount || st.feedbacks.length, newFbCount ? 'isAlert' : ''],
          ['lgpd', 'LGPD & Auditoria', 'shield', '', '']
        ]
      },
      {
        label: 'Configurações',
        items: [
          ['settings', 'Planos e banner', 'gift', '', '']
        ]
      }
    ]
    const navItems = navGroups.flatMap(g => g.items)
    const groupedNavHtml = navGroups.map(g => `
      <div class="pnNavGroup${g.isFinance ? ' isFinance' : ''}">
        <span class="pnNavGroupLabel">${g.label}${g.label === 'Comunicação & Segurança' && pushStatus.vapid_configured ? '<i class="pnNavDotOk" title="Web Push / VAPID ativo"></i>' : ''}</span>
        ${g.items.map(([id, label, sym, badge, badgeCls]) =>
          `<button type="button" data-admin-tab="${id}" aria-pressed="${adminTab===id}">${icon(sym)}<span class="pnNavTxt">${label}</span>${badge!==''&&badge!==undefined?`<b class="pnNavCount ${badgeCls||''}">${badge}</b>`:''}</button>`
        ).join('')}
      </div>`).join('')
    const tabsHtml = navItems.map(([id, label, sym, badge]) =>
      `<button type="button" data-admin-tab="${id}" aria-pressed="${adminTab===id}">${icon(sym)}<span>${label}${badge!==''&&badge!==undefined?` (${badge})`:''}</span></button>`).join('')

    let body = ''
    if (adminTab === 'stores') {
      if (adminSelectedStore) {
        body = adminStoreDetail(adminSelectedStore)
      } else {
        const filterChips = [
          ['all','Todas'],
          ['active','Ativas'],
          ['paused','Pausadas'],
          ['empty','Sem ativa'],
          ['vip',`VIP liberado (${Object.values(adminStoreSettingsMap).filter(x=>x.client_club_enabled).length})`]
        ].map(([id,label]) => `<button type="button" data-admin-status="${id}" aria-pressed="${adminStatusFilter===id}">${label}</button>`).join('')
        body = `<div class="pnStats">
          <div class="pnCard pnStatCard"><small>Lojas conectadas</small><strong>${companies.length}</strong></div>
          <div class="pnCard pnStatCard"><small>Promoções ativas</small><strong class="pnGreen">${activeOffers}</strong></div>
          <div class="pnCard pnStatCard"><small>Indicações</small><strong>${totalRefs}</strong></div>
          <div class="pnCard pnStatCard"><small>Plano mensal</small><strong class="pnGreen">${money(st.monthlyCents/100)}</strong></div>
        </div>
        <div class="pnSearchRow">
          <label class="pnSearchBox">${icon('search')}<input type="search" id="adminStoreSearch" placeholder="Pesquisar loja por nome, categoria ou bairro..." value="${escapeHTML(adminSearch)}"></label>
          <select id="adminCatFilter" class="pnInlineSelect" aria-label="Filtrar por categoria">${['Todos',...Object.keys(categories)].map(cat => `<option ${cat===adminCatFilter?'selected':''}>${escapeHTML(cat)}</option>`).join('')}</select>
          <button type="button" class="pnViewBtn" data-admin-view-toggle>${adminView==='list'?icon('grid')+' Grade':'☰ Lista'}</button>
          <button type="button" class="pnBtn pnNoMargin" data-admin-tab="newStore">+ Nova loja</button>
        </div>
        <div class="pnFilterBar">${filterChips}</div>
        <div id="adminStoreGrid">${adminStoreListHtml()}</div>`
      }
    } else if (adminTab === 'approvals') {
      if (!adminApprovalsLoaded && !adminApprovalsLoading) setTimeout(() => loadAdminApprovals(false), 30)
      const q = normalize(adminApprovalSearch.trim())
      const cntPending = adminApprovals.filter(s => s.status === 'pending').length
      const cntChanges = adminApprovals.filter(s => s.status === 'changes_requested').length
      const cntApproved = adminApprovals.filter(s => s.status === 'approved').length
      const cntRejected = adminApprovals.filter(s => s.status === 'rejected').length
      const filteredSubs = adminApprovals.filter(s => {
        if (adminApprovalFilter !== 'all' && s.status !== adminApprovalFilter) return false
        if (!q) return true
        const p = s.payload || {}
        return normalize(`${s.business_name} ${p.terms||''} ${p.products||''} ${p.rule||''} ${s.submitted_by_email||''}`).includes(q)
      })
      const apvChips = [
        ['pending', `Pendentes (${cntPending})`],
        ['changes_requested', `Ajustes pedidos (${cntChanges})`],
        ['approved', `Aprovadas (${cntApproved})`],
        ['rejected', `Recusadas (${cntRejected})`],
        ['all', `Todas (${adminApprovals.length})`]
      ].map(([id, lbl]) => `<button type="button" data-apv-filter="${id}" aria-pressed="${adminApprovalFilter===id}">${lbl}</button>`).join('')
      const fmtDays = arr => Array.isArray(arr) && arr.length ? arr.join(', ') : 'Todos os dias'
      const diffRow = (lbl, oldVal, newVal) => {
        const a = String(oldVal ?? '').trim()
        const b = String(newVal ?? '').trim()
        if (a === b) return ''
        return `<div class="pnDiffLine"><b>${lbl}:</b> <span class="pnDiffOld">${escapeHTML(a || '—')}</span> <span class="pnDiffArr">→</span> <span class="pnDiffNew">${escapeHTML(b || '—')}</span></div>`
      }
      body = `<div class="pnStats">
        <div class="pnCard pnStatCard"><small>Pendentes de revisão</small><strong style="color:${cntPending?'#b45309':'#0f172a'}">${cntPending}</strong></div>
        <div class="pnCard pnStatCard"><small>Ajustes solicitados</small><strong>${cntChanges}</strong></div>
        <div class="pnCard pnStatCard"><small>Aprovadas no app</small><strong class="pnGreen">${cntApproved}</strong></div>
        <div class="pnCard pnStatCard"><small>Recusadas</small><strong>${cntRejected}</strong></div>
      </div>
      <section class="pnCard">
        <div class="pnCardHead">
          <h2>Fila de Aprovação de Promoções</h2>
          <button type="button" class="pnBtnGhost pnNoMargin" data-refresh-approvals>${adminApprovalsLoaded?'Atualizar fila':'Carregar fila'}</button>
        </div>
        <p class="pnHint">Tudo que uma loja publicar ou alterar aparece aqui antes de ir ao ar. Você pode <strong>Aprovar</strong>, <strong>Pedir ajustes</strong> (escolhendo o que o lojista deve trocar) ou <strong>Recusar</strong>.</p>
        <div class="pnSearchRow" style="margin:12px 0 10px">
          <label class="pnSearchBox">${icon('search')}<input type="search" id="adminApprovalSearch" placeholder="Pesquisar loja (ex.: Pizza Fogo), título ou e-mail…" value="${escapeHTML(adminApprovalSearch)}"></label>
        </div>
        <div class="pnFilterBar" style="margin-bottom:14px">${apvChips}</div>
        ${filteredSubs.length ? `<div class="pnApvList">${filteredSubs.map(sub => {
          const p = sub.payload || {}
          const prev = sub.previous_payload || null
          const meta = approvalStatusMeta(sub.status)
          const storeCfg = getAdminStoreSetting(sub.business_name)
          const dt = sub.updated_at || sub.created_at
          const dateStr = dt ? new Date(dt).toLocaleString('pt-BR', { dateStyle:'short', timeStyle:'short' }) : ''
          const photoSrc = p.photo || offers.find(o => o.name.toLowerCase()===String(sub.business_name||'').toLowerCase())?.photo || ''
          const isEdit = sub.action_type === 'edit' && prev
          return `<article class="pnApvCard is-${escapeHTML(sub.status)}" data-apv-id="${escapeHTML(sub.id)}">
            <div class="pnApvHead">
              <div class="pnThumb pnApvThumb">${thumb(photoSrc)}</div>
              <div class="pnGrow">
                <div class="pnApvBadges">
                  <span class="pnPill ${meta.cls}">${meta.icon} ${meta.label}</span>
                  <span class="pnChip">${sub.action_type==='edit'?'Edição de promoção':'Nova promoção'}</span>
                  ${storeCfg.auto_approve?'<span class="pnChip" style="background:#dcfce7;color:#166534">Publicação direta ON</span>':''}
                </div>
                <h3>${escapeHTML(sub.business_name)} · <strong>${Number(p.discount||0)}% OFF</strong> ${escapeHTML(p.terms||'')}</h3>
                <small>Enviado por ${escapeHTML(sub.submitted_by_email||'lojista')} · ${escapeHTML(dateStr)}</small>
              </div>
            </div>
            <div class="pnApvBody">
              <div class="pnApvGrid">
                <div><small>Produtos participantes</small><b>${escapeHTML(p.products || '—')}</b></div>
                <div><small>Compra mínima</small><b>${Number(p.min||0)>0 ? money(Number(p.min)) : 'Sem mínimo'}</b></div>
                <div><small>Limite por cliente</small><b>${escapeHTML(limitLabelOf(p.usageLimit, p.limit))}</b></div>
                <div><small>Dias / horário</small><b>${escapeHTML(fmtDays(p.allowedDays))}${(p.allowedStart&&p.allowedEnd)?` · ${escapeHTML(p.allowedStart)}–${escapeHTML(p.allowedEnd)}`:''}</b></div>
              </div>
              <p class="pnApvRule"><strong>Regras:</strong> ${escapeHTML(p.rule || '—')}</p>
              ${isEdit ? `<div class="pnDiffBox">
                <strong>Alterações pedidas (Antes → Depois):</strong>
                ${diffRow('Desconto', `${prev.discount||0}%`, `${p.discount||0}%`)}
                ${diffRow('Benefício', prev.terms, p.terms)}
                ${diffRow('Produtos', prev.products, p.products)}
                ${diffRow('Regras', prev.rule, p.rule)}
                ${diffRow('Mínimo', money(Number(prev.min||0)), money(Number(p.min||0)))}
                ${diffRow('Dias', fmtDays(prev.allowedDays), fmtDays(p.allowedDays))}
                ${diffRow('Horário', prev.allowedStart?`${prev.allowedStart}-${prev.allowedEnd}`:'Livre', p.allowedStart?`${p.allowedStart}-${p.allowedEnd}`:'Livre')}
              </div>` : ''}
              ${sub.admin_feedback || (Array.isArray(sub.feedback_tags) && sub.feedback_tags.length) ? `<div class="pnApvFeedback">
                <strong>Último retorno enviado ao lojista:</strong>
                ${Array.isArray(sub.feedback_tags)&&sub.feedback_tags.length?`<div class="pnChips" style="margin:6px 0">${sub.feedback_tags.map(t=>`<span class="pnChip">${escapeHTML(t)}</span>`).join('')}</div>`:''}
                ${sub.admin_feedback?`<p>${escapeHTML(sub.admin_feedback)}</p>`:''}
              </div>`:''}
            </div>
            <div class="pnApvActions">
              ${sub.status !== 'approved' ? `<button type="button" class="pnBtn pnBtnGreen pnNoMargin" data-apv-approve="${escapeHTML(sub.id)}">✓ Aprovar e publicar</button>` : ''}
              <button type="button" class="pnBtnGhost pnNoMargin" data-apv-request-changes="${escapeHTML(sub.id)}">✏️ Pedir ajustes</button>
              ${sub.status !== 'rejected' ? `<button type="button" class="pnBtnDanger pnNoMargin" data-apv-reject="${escapeHTML(sub.id)}">✕ Recusar</button>` : ''}
              <button type="button" class="pnBtnGhost pnNoMargin pnBtnXs" style="margin-left:auto" data-admin-open-store="${escapeHTML(sub.business_name)}">Abrir loja</button>
            </div>
          </article>`
        }).join('')}</div>` : `<p class="pnHint">${adminApprovalsLoaded?'Nenhuma publicação encontrada neste filtro. Quando uma loja criar ou editar uma promoção, ela aparece aqui!':'Clique em "Carregar fila" para consultar as publicações.'}</p>`}
      </section>`
    } else if (adminTab === 'members') {
      const q = normalize(adminMemberSearch.trim())
      const daysSince = iso => {
        if (!iso) return null
        const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
        return Math.max(0, diff)
      }
      const agoLabel = iso => {
        const d = daysSince(iso)
        if (d === null) return 'nunca entrou'
        if (d === 0) return 'hoje'
        if (d === 1) return 'ontem'
        return `há ${d} dias`
      }
      const activeCount = adminMembers.filter(m => m.is_active_subscriber && !m.is_permanent).length
      const permCount = adminMembers.filter(m => m.is_permanent).length
      const usedFreeCount = adminMembers.filter(m => !m.is_active_subscriber && m.free_coupon_used).length
      const freeCount = adminMembers.filter(m => !m.is_active_subscriber && !m.free_coupon_used && m.sub_status === 'free').length
      const inactiveCount = adminMembers.filter(m => !m.is_active_subscriber && (m.sub_status === 'cancelled' || m.sub_status === 'expired')).length
      const filtered = adminMembers.filter(m => {
        if (adminMemberFilter === 'active' && !(m.is_active_subscriber && !m.is_permanent)) return false
        if (adminMemberFilter === 'permanent' && !m.is_permanent) return false
        if (adminMemberFilter === 'used_free' && !(!m.is_active_subscriber && m.free_coupon_used)) return false
        if (adminMemberFilter === 'free' && !(!m.is_active_subscriber && !m.free_coupon_used && m.sub_status === 'free')) return false
        if (adminMemberFilter === 'inactive' && !(!m.is_active_subscriber && (m.sub_status === 'cancelled' || m.sub_status === 'expired'))) return false
        if (q && !normalize(`${m.full_name} ${m.email} ${m.city} ${m.phone}`).includes(q)) return false
        return true
      })
      const chips = [
        ['all', `Todos (${adminMembers.length})`],
        ['active', `Assinantes (${activeCount})`],
        ['permanent', `Permanentes (${permCount})`],
        ['used_free', `Usou grátis (${usedFreeCount})`],
        ['free', `Gratuitos (${freeCount})`],
        ['inactive', `Cancelados (${inactiveCount})`]
      ].map(([id, lbl]) => `<button type="button" data-member-filter="${id}" aria-pressed="${adminMemberFilter===id}">${lbl}</button>`).join('')
      const planLabel = code => code === 'individual_annual' ? 'Anual' : code === 'test_pix_5' ? 'Teste R$ 5' : 'Mensal'
      const initials = n => String(n||'NC').trim().split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase()
      body = `<div class="pnStats">
        <div class="pnCard pnStatCard"><small>Total cadastrados</small><strong>${adminMembers.length}</strong></div>
        <div class="pnCard pnStatCard pnStatAccent"><small>Assinantes ativos</small><strong class="pnGreen">${activeCount}</strong><span>${permCount} permanente${permCount===1?'':'s'}</span></div>
        <div class="pnCard pnStatCard"><small>Usou grátis · Não pagou</small><strong style="color:#b86b00">${usedFreeCount}</strong><span>potencial de conversão</span></div>
        <div class="pnCard pnStatCard"><small>Contas gratuitas</small><strong>${freeCount}</strong><span>${inactiveCount} cancelado${inactiveCount===1?'':'s'}/vencido${inactiveCount===1?'':'s'}</span></div>
      </div>
      <section class="pnCard">
        <div class="pnCardHead">
          <h2>Controle completo de associados</h2>
          <button type="button" class="pnBtnGhost pnNoMargin" data-refresh-members>${adminMembersLoaded?'Atualizar lista':'Carregar dados'}</button>
        </div>
        <div class="pnToolbar" style="margin:10px 0 12px;flex-direction:column;align-items:stretch">
          <input type="search" id="adminMemberSearch" placeholder="Buscar por nome, e-mail, cidade ou telefone…" value="${escapeHTML(adminMemberSearch)}" style="width:100%">
          <div class="pnChips" style="margin:6px 0 0">${chips}</div>
        </div>
        ${filtered.length ? `<div class="pnMemList">${filtered.map(m => {
          const isAct = !!m.is_active_subscriber
          const isPerm = !!m.is_permanent
          const endStr = m.current_period_end ? new Date(m.current_period_end).toLocaleDateString('pt-BR') : ''
          const statusBadge = isPerm
            ? `<span class="pnPill pnMemPerm">★ VIP Permanente</span>`
            : isAct
              ? (m.cancel_at_period_end ? `<span class="pnPill pnPaused">Cancela em ${endStr}</span>` : `<span class="pnPill pnActive">● Ativo · ${planLabel(m.plan_code)}</span>`)
              : m.sub_status === 'pending'
                ? `<span class="pnPill pnLeadNew">Pagamento pendente</span>`
                : m.free_coupon_used
                  ? `<span class="pnPill pnMemUsed">Usou grátis · Não pagou</span>`
                  : m.sub_status === 'cancelled' || m.sub_status === 'expired'
                    ? `<span class="pnPill pnPaused">${m.sub_status==='expired'?'Vencido':'Cancelado'}</span>`
                    : `<span class="pnPill">Gratuito · 1 cupom livre</span>`
          const avHtml = m.avatar_url
            ? `<img class="pnMemAvatar" src="${escapeHTML(m.avatar_url)}" alt="">`
            : `<span class="pnMemAvatar">${escapeHTML(initials(m.full_name||m.email))}</span>`
          return `<article class="pnMemCard">
            <div class="pnMemHead">
              ${avHtml}
              <div class="pnGrow">
                <strong>${escapeHTML(m.full_name || 'Sem nome')}</strong>
                <small>${escapeHTML(m.email)}${m.phone?' · '+escapeHTML(m.phone):''}${m.city?' · '+escapeHTML(m.city):''}</small>
              </div>
              <div class="pnMemBadges">
                ${statusBadge}
                ${m.deletion_scheduled_for?'<span class="pnPill pnPaused">Exclusão agendada</span>':''}
              </div>
            </div>
            <div class="pnMemGrid">
              <div><small>Tempo no app</small><b>${daysSince(m.created_at)===0?'Entrou hoje':`${daysSince(m.created_at)} dias`}</b></div>
              <div><small>Último acesso</small><b>${agoLabel(m.last_sign_in_at)}</b></div>
              <div><small>Validade</small><b>${isPerm?'Vitalício':endStr||'Sem plano'}</b></div>
              <div><small>Cupons / Economia</small><b>${m.redemptions_count||0} · ${money((m.saved_cents||0)/100)}</b></div>
            </div>
            <div class="pnMemActions">
              <button type="button" class="pnBtnGhost pnBtnXs pnNoMargin" data-member-edit="${escapeHTML(m.user_id)}">Editar</button>
              <button type="button" class="pnBtnGhost pnBtnXs pnNoMargin" data-member-action="grant_days" data-member-id="${escapeHTML(m.user_id)}">+30 dias</button>
              ${!isPerm?`<button type="button" class="pnBtnGhost pnBtnXs pnNoMargin" data-member-action="make_permanent" data-member-id="${escapeHTML(m.user_id)}">Tornar Permanente</button>`:''}
              ${isAct && !m.cancel_at_period_end && !isPerm?`<button type="button" class="pnBtnGhost pnBtnXs pnNoMargin" data-member-action="cancel_end" data-member-id="${escapeHTML(m.user_id)}">Cancelar no fim</button>`:''}
              ${isAct || m.sub_status==='pending'?`<button type="button" class="pnBtnDanger pnBtnXs pnNoMargin" data-member-action="cancel_now" data-member-id="${escapeHTML(m.user_id)}">Cancelar agora</button>`:''}
              <button type="button" class="pnBtnDanger pnBtnXs pnNoMargin" data-member-action="delete_user" data-member-id="${escapeHTML(m.user_id)}">Excluir</button>
            </div>
          </article>`
        }).join('')}</div>` : `<p class="pnHint">${adminMembersLoaded?'Nenhum cliente encontrado para este filtro.':'Clique em "Carregar dados" para listar todos os clientes, assinantes, gratuitos e permanentes.'}</p>`}
      </section>`
    } else if (adminTab === 'bizAccounts') {
      if (!bizAccountsLoaded && !bizAccountsLoading && supabaseAdapter?.getAuthSession?.()) {
        bizAccountsLoading = true
        setTimeout(() => {
          Promise.all([
            supabaseAdapter.manageMerchant({ action: 'list' }),
            supabaseAdapter.listRuleAcceptances().catch(() => [])
          ]).then(([res, acceptances]) => {
            bizAccountsLoading = false
            bizAccounts = Array.isArray(res?.accounts) ? res.accounts : []
            ruleAcceptMap = Object.fromEntries((Array.isArray(acceptances) ? acceptances : []).map(a => [a.user_id, a.version]))
            bizAccountsError = ''
            bizAccountsLoaded = true
            render()
          }).catch(err => {
            bizAccountsLoading = false
            bizAccountsLoaded = true
            bizAccountsError = safeUiError(err)
            render()
          })
        }, 40)
      }
      if (!adminCorpLoaded && !adminCorpLoading && supabaseAdapter?.getAuthSession?.()) {
        setTimeout(() => loadAdminCorporate(true), 60)
      }
      const isCorpMode = adminBizCreateType === 'corporate'
      const storeOpts = companies.map(c => `<option value="${escapeHTML(c.name)}">${escapeHTML(c.name)}</option>`).join('')
      const seatPresets = [10, 20, 30, 50, 100].map(n =>
        `<button type="button" class="${Number(adminBizCorpSeats)===n?'isOn':''}" data-seat-preset="${n}">${n} vagas</button>`
      ).join('')
      body = `<div class="pnSplit2">
        <form class="pnCard pnForm pnNoMargin" id="adminCreateBizForm">
          <div class="pnCardHead">
            <h2>${isCorpMode ? 'Criar conta Empresarial' : 'Criar login do lojista'}</h2>
            <span class="pnPill pnActive">Exclusivo Admin</span>
          </div>
          <div class="pnTypeSwitch" role="tablist" aria-label="Tipo de conta no Portal Parceiros">
            <button type="button" data-biz-create-type="merchant" aria-pressed="${!isCorpMode}">🏪 Lojista Parceiro</button>
            <button type="button" data-biz-create-type="corporate" aria-pressed="${isCorpMode}">🏢 Empresarial</button>
          </div>
          ${isCorpMode ? `
            <p>A empresa entra em <code>https://novaes-parceiros.vercel.app/</code> e vê <strong>somente o Painel Empresarial</strong>, travado no limite de funcionários definido abaixo.</p>
            <label>Nome da empresa contratante *<input type="text" name="companyName" required minlength="2" placeholder="Ex.: Construtora Silva Ltda"></label>
            <div class="pnSeatLimitBox">
              <label>Limite de funcionários desta conta *
                <input type="number" name="maxSeats" id="adminCorpSeatsInput" min="1" max="5000" required value="${Number(adminBizCorpSeats)||30}">
              </label>
              <p>Exemplo: se a empresa tem 30 pessoas, coloque 30. O RH não consegue adicionar além desse número. Se depois precisar de mais, você aumenta o limite aqui no Admin.</p>
              <div class="pnSeatPresets"><span>Atalhos:</span>${seatPresets}</div>
            </div>
            <div class="pnGrid2">
              <label>Nome do responsável (RH / Gestor) *<input type="text" name="fullName" required placeholder="Ex.: Mariana Costa"></label>
              <label>Validade do plano
                <select name="days">
                  <option value="30">30 dias (Mensal)</option>
                  <option value="365">365 dias (Anual)</option>
                  <option value="0">Permanente / Cortesia</option>
                </select>
              </label>
            </div>
            <label>E-mail de acesso *<input type="email" name="email" required placeholder="rh@empresa.com.br"></label>
            <div class="pnFeatBox">
              <strong>Funções ativas no menu desta empresa</strong>
              <label class="acCheck"><input type="checkbox" name="feat_employees" checked> Funcionários por CPF (cadastrar Nome, CPF e E-mail — sem código — e desligar)</label>
              <label class="acCheck"><input type="checkbox" name="feat_bulk" checked> Importação em lista (colar planilha de funcionários com CPF)</label>
              <label class="acCheck"><input type="checkbox" name="feat_plan" checked> Meu Plano (visualizar pacote, validade e limite de vagas)</label>
            </div>
          ` : `
            <p>Os lojistas <strong>não têm cadastro público</strong>. Crie o acesso aqui — eles entram em <code>https://novaes-parceiros.vercel.app/</code> vendo apenas as funções da loja.</p>
            <label>Nome do responsável *<input type="text" name="fullName" required placeholder="Ex.: Carlos Souza"></label>
            <label>Loja vinculada<select name="storeName">${storeOpts}</select></label>
            <label>E-mail de acesso *<input type="email" name="email" required placeholder="loja@sualoja.com.br"></label>
          `}
          <label class="acCheck"><input type="checkbox" name="sendInvite" ${adminBizSendInvite?'checked':''}> Enviar link por e-mail para o cliente criar a própria senha</label>
          <label id="adminBizPassWrap" style="display:${adminBizSendInvite?'none':'block'}">Senha inicial ${adminBizSendInvite?'(opcional)':'*'}<input type="text" name="password" minlength="6" ${adminBizSendInvite?'':'required'} placeholder="Mínimo de 6 caracteres"></label>
          <button type="submit" class="pnBtn pnBtnWide">${isCorpMode ? 'Criar login Empresarial' : 'Criar login do Lojista'}</button>
          <p class="pnHint" style="margin-top:12px">Segurança: o convite é processado no servidor, sem expor chaves sensíveis.</p>
        </form>
        <section class="pnCard pnNoMargin">
          <div class="pnCardHead">
            <h2>Logins criados (${bizAccounts.length})</h2>
            <button type="button" class="pnBtnGhost pnBtnXs pnNoMargin" data-refresh-biz-accounts>Atualizar</button>
          </div>
          ${bizAccountsError?`<p class="pnHint"><strong>Aviso:</strong> ${escapeHTML(bizAccountsError)}</p>`:''}
          <div class="pnLeadList">
            ${bizAccounts.length ? bizAccounts.map(acc => {
              const isCorp = acc.account_type === 'corporate' || (acc.company_id && !acc.store_name)
              const isBoth = acc.account_type === 'both' || (acc.company_id && acc.store_name)
              const accepted = ruleAcceptMap[acc.user_id]
              const stCfg = acc.store_name ? getAdminStoreSetting(acc.store_name) : null
              return `<article class="pnFbMine${justCreatedId && justCreatedId===acc.user_id ? ' admJustCreated' : ''}">
              <div class="pnLeadTitleRow">
                <strong>${escapeHTML(acc.full_name||acc.email)}</strong>
                ${isCorp || isBoth ? `<span class="pnPill pnActive" style="background:#efe4ff;color:#4f00a8">🏢 ${escapeHTML(acc.company_name||'Empresarial')} · ${Number(acc.seats_used)||0}/${Number(acc.max_seats)||0} vagas</span>` : ''}
                ${!isCorp ? `<span class="pnPill pnActive">🏪 ${escapeHTML(acc.store_name||'Business')}</span>` : ''}
                ${!isCorp && stCfg ? `<span class="pnPill ${stCfg.client_club_enabled?'pnVipPill':'pnPaused'}">${stCfg.client_club_enabled?`✓ VIP ${Number(stCfg.client_club_seats||30)} vagas`:'🔒 VIP travado'}</span>` : ''}
                ${!isCorp && stCfg?.auto_approve ? `<span class="pnPill pnDirectPill">Publicação direta</span>` : ''}
                ${!isCorp ? `<span class="pnPill ${accepted?'pnActive':'pnLeadContact'}">${accepted?`✓ Regras v${escapeHTML(accepted)}`:'Aguardando aceite'}</span>` : ''}
              </div>
              <small>${escapeHTML(acc.email)}${isCorp || isBoth ? ' · Acesso sem código: Empresa + CPF + E-mail' : ''}</small>
              <form class="pnFbReplyForm" data-biz-pass="${escapeHTML(acc.user_id)}">
                <input type="text" name="newPassword" minlength="6" required placeholder="Nova senha (mín. 6)">
                <button type="submit" class="pnBtnGhost pnNoMargin pnBtnXs">Trocar senha</button>
                ${!isCorp && acc.store_name ? `<button type="button" class="pnBtn pnBtnGreen pnNoMargin pnBtnXs" data-open-gov-modal="${escapeHTML(acc.store_name)}">${stCfg?.client_club_enabled?'Gerenciar VIP':'Liberar VIP'}</button>` : ''}
                ${acc.company_id ? `<button type="button" class="pnBtnGhost pnNoMargin pnBtnXs" data-admin-corp-edit="${escapeHTML(acc.company_id)}">Vagas e menu</button>` : ''}
                <button type="button" class="pnBtnGhost pnNoMargin pnBtnXs" data-biz-send-reset="${escapeHTML(acc.email)}">Enviar e-mail</button>
                <button type="button" class="pnBtnDanger pnNoMargin pnBtnXs" data-biz-del="${escapeHTML(acc.user_id)}">Excluir</button>
              </form>
            </article>`
            }).join('') : '<p>Nenhum login carregado ainda. Clique em <strong>Atualizar</strong> para consultar os logins.</p>'}
          </div>
        </section>
      </div>`
    } else if (adminTab === 'feedback') {
      const fbLabels = { new:'Novo', reviewing:'Em análise', done:'Implementado' }
      const fbClasses = { new:'pnLeadNew', reviewing:'pnLeadContact', done:'pnActive' }
      const total = st.feedbacks.length
      const cntNew = st.feedbacks.filter(f => f.status === 'new').length
      const cntRev = st.feedbacks.filter(f => f.status === 'reviewing').length
      const cntDone = st.feedbacks.filter(f => f.status === 'done').length
      const list = fbFilter === 'all' ? st.feedbacks : st.feedbacks.filter(f => f.status === fbFilter)
      const chips = [['all','Todos'],['new','Novos'],['reviewing','Em análise'],['done','Implementados']]
        .map(([id,lbl]) => `<button type="button" data-fb-filter="${id}" aria-pressed="${fbFilter===id}">${lbl}</button>`).join('')
      body = `<div class="pnStats">
        <div class="pnCard pnStatCard"><small>Total recebidos</small><strong>${total}</strong></div>
        <div class="pnCard pnStatCard pnStatAccent"><small>Novos</small><strong class="pnLeadNewTxt">${cntNew}</strong></div>
        <div class="pnCard pnStatCard"><small>Em análise</small><strong>${cntRev}</strong></div>
        <div class="pnCard pnStatCard"><small>Implementados</small><strong class="pnGreen">${cntDone}</strong></div>
      </div>
      <p class="pnHint">🔒 Canal 100% privado entre os lojistas e a NovaesWeb. Estes comentários <strong>nunca aparecem no site público</strong>.</p>
      <div class="pnFilterBar">${chips}</div>
      <div class="pnLeadList">
        ${list.map(f => {
          const when = f.createdAt ? new Date(f.createdAt).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : ''
          return `<article class="pnCard pnLeadCard">
            <div class="pnLeadHead">
              <div>
                <div class="pnLeadTitleRow">
                  <h3>${escapeHTML(f.storeName)}</h3>
                  <span class="pnPill ${fbClasses[f.status]||'pnActive'}">${fbLabels[f.status]||f.status}</span>
                  <span class="pnChip">${escapeHTML(f.topic)}</span>
                </div>
                <small>${'★'.repeat(f.rating||5)}${'☆'.repeat(5-(f.rating||5))} · ${when}${f.authorEmail?' · '+escapeHTML(f.authorEmail):''}</small>
              </div>
              <select class="pnLeadSelect" data-fb-status="${escapeHTML(f.id)}" aria-label="Status do feedback">
                ${Object.entries(fbLabels).map(([k,lbl]) => `<option value="${k}" ${f.status===k?'selected':''}>${lbl}</option>`).join('')}
              </select>
            </div>
            <p class="pnFbMsg">${escapeHTML(f.message)}</p>
            <form class="pnFbReplyForm" data-fb-reply="${escapeHTML(f.id)}">
              <input type="text" name="reply" placeholder="Responder em particular para o lojista..." value="${escapeHTML(f.adminReply||'')}">
              <button type="submit" class="pnBtnGhost pnNoMargin">Salvar resposta</button>
              <button type="button" class="pnBtnDanger pnNoMargin pnBtnXs" data-fb-delete="${escapeHTML(f.id)}">Excluir</button>
            </form>
          </article>`
        }).join('') || '<div class="pnCard"><p>Nenhum comentário nessa etapa.</p></div>'}
      </div>`
    } else if (adminTab === 'leads') {
      const statusLabels = { new:'Novo', contacted:'Em contato', approved:'Aprovado', rejected:'Recusado' }
      const statusClasses = { new:'pnLeadNew', contacted:'pnLeadContact', approved:'pnActive', rejected:'pnPaused' }
      const leadKindOf = l => {
        const txt = `${l.category||''} ${l.notes||''} ${l.benefitIdea||''}`.toLowerCase()
        if (/indica[cç][aã]o|sugest[aã]o/.test(txt)) return 'referral'
        if (/benef[ií]cio empresarial|rh|funcion[aá]rio|conv[eê]nio/.test(txt)) return 'corporate'
        return 'store'
      }
      const kindBadge = {
        store: '<span class="pnPill" style="background:#f3ecff;color:#5c0099;border:1px solid #d8b4fe">🏪 Quer colocar a loja</span>',
        corporate: '<span class="pnPill" style="background:#e0f2fe;color:#075985;border:1px solid #bae6fd">🏢 Benefício funcionários</span>',
        referral: '<span class="pnPill" style="background:#dcfce7;color:#166534;border:1px solid #86efac">🎁 Indicação de cliente</span>'
      }
      const total = st.leads.length
      const cntStore = st.leads.filter(l => leadKindOf(l) === 'store').length
      const cntCorp = st.leads.filter(l => leadKindOf(l) === 'corporate').length
      const cntRef = st.leads.filter(l => leadKindOf(l) === 'referral').length
      const filtered = leadFilter === 'all'
        ? st.leads
        : ['store','corporate','referral'].includes(leadFilter)
          ? st.leads.filter(l => leadKindOf(l) === leadFilter)
          : st.leads.filter(l => l.status === leadFilter)
      const chips = [
        ['all', `Todos (${total})`],
        ['store', `🏪 Lojas (${cntStore})`],
        ['corporate', `🏢 Empresas RH (${cntCorp})`],
        ['referral', `🎁 Indicações (${cntRef})`],
        ['new', 'Novos'],
        ['approved', 'Aprovados']
      ].map(([id,label]) => `<button type="button" data-lead-filter="${id}" aria-pressed="${leadFilter===id}">${label}</button>`).join('')
      body = `<div class="pnStats">
        <div class="pnCard pnStatCard"><small>Total recebidos</small><strong>${total}</strong></div>
        <div class="pnCard pnStatCard"><small>Lojas (entrar no clube)</small><strong style="color:#6d00f5">${cntStore}</strong></div>
        <div class="pnCard pnStatCard"><small>Empresas (funcionários)</small><strong style="color:#0369a1">${cntCorp}</strong></div>
        <div class="pnCard pnStatCard pnStatAccent"><small>Indicações de clientes</small><strong class="pnGreen">${cntRef}</strong></div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
        <div class="pnFilterBar" style="margin:0">${chips}</div>
        <button type="button" class="pnBtnGhost pnBtnXs pnNoMargin" data-refresh-leads>Atualizar leads</button>
      </div>
      <div class="pnLeadList">
        ${filtered.map(l => {
          const lKind = leadKindOf(l)
          const digits = String(l.whatsapp || '').replace(/\D/g, '')
          const waNum = digits.startsWith('55') ? digits : '55' + digits
          const waText = encodeURIComponent(`Olá ${l.ownerName || ''}! Recebemos o cadastro da empresa ${l.businessName} no Novaes Connect e gostaríamos de conversar sobre a parceria.`)
          const waUrl = `https://wa.me/${waNum}?text=${waText}`
          const fullAddr = l.street ? [l.number ? `${l.street}, ${l.number}` : l.street, l.neighborhood, l.city].filter(Boolean).join(' · ') : ''
          const mapsUrl = fullAddr ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddr)}` : ''
          const when = l.createdAt ? new Date(l.createdAt).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : ''
          return `<article class="pnCard pnLeadCard">
            <div class="pnLeadHead">
              <div>
                <div class="pnLeadTitleRow">
                  <h3>${escapeHTML(l.businessName)}</h3>
                  <span class="pnPill ${statusClasses[l.status]||'pnActive'}">${statusLabels[l.status]||l.status}</span>
                  ${kindBadge[lKind]}
                </div>
                <small>${escapeHTML(l.category)} · ${escapeHTML(l.neighborhood)} · ${escapeHTML(l.city)}${when?' · '+when:''}</small>
              </div>
              <select class="pnLeadSelect" data-lead-status="${escapeHTML(l.id)}" aria-label="Status do lead">
                ${Object.entries(statusLabels).map(([k,lbl]) => `<option value="${k}" ${l.status===k?'selected':''}>${lbl}</option>`).join('')}
              </select>
            </div>
            <dl class="pnLeadMeta">
              <div><dt>Responsável</dt><dd>${escapeHTML(l.ownerName||'—')}</dd></div>
              <div><dt>WhatsApp</dt><dd>${escapeHTML(formatWhatsapp(digits)||'—')}</dd></div>
              <div><dt>Endereço</dt><dd>${escapeHTML([l.street,l.number].filter(Boolean).join(', ')||'Não informado')}${l.reference?'<br><small>'+escapeHTML(l.reference)+'</small>':''}</dd></div>
              ${l.email?`<div><dt>E-mail</dt><dd>${escapeHTML(l.email)}</dd></div>`:''}
              ${l.social?`<div><dt>Instagram / Site</dt><dd>${escapeHTML(l.social)}</dd></div>`:''}
            </dl>
            ${l.benefitIdea?`<p class="pnLeadIdea"><b>Ideia de benefício:</b> ${escapeHTML(l.benefitIdea)}</p>`:''}
            ${Array.isArray(l.occasions)&&l.occasions.length?`<div class="occTags" style="margin-top:8px">${l.occasions.map(k=>`<span>${occasionLabels[k]||k}</span>`).join('')}</div>`:''}
            ${l.notes?`<p class="pnLeadNote"><b>Obs.:</b> ${escapeHTML(l.notes)}</p>`:''}
            <div class="pnLeadActions">
              ${digits?`<a class="pnWaBtn" href="${waUrl}" target="_blank" rel="noopener noreferrer">Chamar no WhatsApp</a>`:''}
              ${mapsUrl?`<a class="pnBtnGhost pnNoMargin" href="${mapsUrl}" target="_blank" rel="noopener noreferrer">Ver no Maps</a>`:''}
              ${l.status!=='approved'?`<button type="button" class="pnBtn pnBtnGreen pnNoMargin pnBtnXs" data-lead-reward="${escapeHTML(l.id)}">✓ Aceitar e dar desconto</button>`:'<span class="pnGreen" style="font-size:13px;font-weight:700">✓ Aceita / Desconto liberado</span>'}
              ${l.status!=='approved'?`<button type="button" class="pnBtnGhost pnNoMargin" data-lead-approve="${escapeHTML(l.id)}">Aprovar e adicionar às lojas</button>`:''}
              <button type="button" class="pnBtnDanger pnNoMargin pnBtnXs" data-lead-delete="${escapeHTML(l.id)}">Excluir</button>
            </div>
          </article>`
        }).join('') || '<div class="pnCard"><p>Nenhum lead encontrado nessa etapa.</p></div>'}
      </div>`
    } else if (adminTab === 'newStore') {
      const catOpts = Object.keys(categories).map(cat => `<option>${escapeHTML(cat)}</option>`).join('')
      body = `<div class="pnSplit2">
        <form class="pnCard pnForm pnNoMargin" id="adminNewStoreForm">
          <div class="pnCardHead"><h2>Dados da nova loja</h2><span class="pnPill pnActive">Cadastro rápido</span></div>
          <p>Depois de cadastrada, o lojista define as promoções e regras pelo painel Business.</p>
          <div class="pnGrid2">
            <label>Nome da loja<input type="text" name="name" required placeholder="Ex.: Padaria do Sol"></label>
            <label>Categoria<select name="category">${catOpts}</select></label>
          </div>
          <div class="pnGrid2">
            <label>Cidade e UF<input name="city" required value="${escapeHTML(city===nationwide?'Nova Santa Rita, RS':city)}"></label>
            <label>Bairro<input type="text" name="neighborhood" required placeholder="Ex.: Centro"></label>
            <label>Endereço<input type="text" name="address" placeholder="Ex.: Rua Principal, 50"></label>
          </div>
          <div class="pnGrid2">
            <label>Abre às (hora)<input type="number" name="openHour" min="0" max="23" value="9"></label>
            <label>Fecha às (hora)<input type="number" name="closeHour" min="0" max="23" value="19"></label>
          </div>
          <label>Descrição<textarea name="description" rows="2" placeholder="Conte um pouco sobre a loja..."></textarea></label>
          <label>Ideal para (marque uma ou mais opções)</label>
          <div class="pnCatChips">
            ${occasionOptions.map(([k,lbl]) => `<button type="button" class="pnCatChip" data-newstore-occ="${k}" aria-pressed="${newStoreOcc.includes(k)}">${lbl}</button>`).join('')}
          </div>
          <div class="pnImgRowInline">
            <label>Imagem de capa<select name="photo">${assetOptions('service')}</select></label>
            <label class="pnUploadBtn">Enviar foto<input type="file" accept="image/*" id="adminNewStorePhoto"></label>
          </div>
          <button class="pnBtn pnBtnWide" type="submit">Cadastrar loja parceira</button>
        </form>
        <aside class="pnCard pnPreviewBox pnNoMargin">
          <span class="pnEyebrow">COMO VAI APARECER</span>
          <div class="pnMiniStore">
            <div class="pnMiniImg">${thumb(pendingNewStorePhoto || 'service')}<span class="pnPill pnPaused">Aguardando oferta</span></div>
            <div class="pnMiniBody">
              <strong id="prevStoreName">Nome da loja</strong>
              <small id="prevStoreMeta">Categoria · Bairro</small>
              <span class="pnTileCount">0/0 promoções ativas</span>
            </div>
          </div>
          <p class="pnMiniNote">Assim que você cadastrar, a loja já aparece na lista e você pode vincular o acesso do lojista na aba Business.</p>
        </aside>
      </div>`
    } else if (adminTab === 'finance') {
      if (!adminBillingLoaded && typeof supabaseAdapter !== 'undefined' && supabaseAdapter.getAuthSession?.()) {
        setTimeout(() => {
          if (!adminBillingLoaded) {
            supabaseAdapter.getAdminBillingOverview().then(r => { if (r?.ok) { adminBilling = r; adminBillingLoaded = true; render() } }).catch(() => {})
          }
          if (!adminPartnerInvoicesLoaded && !adminPartnerInvoicesLoading) loadAdminPartnerInvoices(false)
        }, 40)
      } else if (!adminPartnerInvoicesLoaded && !adminPartnerInvoicesLoading) {
        setTimeout(() => loadAdminPartnerInvoices(false), 40)
      }
      const b = adminBilling || { confirmed_cents: 0, pending_cents: 0, overdue_cents: 0, refunded_cents: 0, active_subscriptions: 0, partner_sales_cents: 0, partner_discounts_cents: 0, payments: [] }
      const isFreshPending = row => {
        if (row.status !== 'pending') return false
        const exp = row.expires_at ? new Date(row.expires_at).getTime() : (row.created_at ? new Date(row.created_at).getTime() + 5 * 60000 : Date.now() + 5 * 60000)
        return exp > Date.now()
      }
      const normStatus = s => (s === 'confirmed' || s === 'paid') ? 'paid' : s
      const allRecords = []
      ;(Array.isArray(b.payments) ? b.payments : []).forEach(p => {
        if (p.status === 'expired') return
        if (p.status === 'pending' && !isFreshPending(p)) return
        allRecords.push({
          id: p.id,
          source: 'consumer',
          payer_key: 'user:' + (p.user_id || p.user_email || p.id),
          payer_name: p.user_name || p.user_email || 'Cliente',
          payer_email: p.user_email || '',
          kind_label: 'Plano Individual',
          detail: p.plan_code || 'Mensal',
          billing_month: (p.paid_at || p.created_at || '').slice(0, 7),
          billing_type: p.billing_type || 'PIX',
          amount_cents: Number(p.amount_cents || 0),
          status: normStatus(p.status),
          asaas_payment_id: p.asaas_payment_id || '',
          invoice_url: p.invoice_url || '',
          created_at: p.created_at,
          paid_at: p.paid_at
        })
      })
      ;(Array.isArray(adminPartnerInvoices) ? adminPartnerInvoices : []).forEach(inv => {
        if (inv.status === 'expired') return
        if (inv.status === 'pending' && !isFreshPending(inv)) return
        const isVip = inv.invoice_type === 'store_vip'
        allRecords.push({
          id: inv.id,
          source: isVip ? 'store_vip' : 'corporate',
          payer_key: isVip ? ('vip:' + (inv.store_name||'').toLowerCase()) : ('corp:' + (inv.company_id||inv.id)),
          payer_name: isVip ? (inv.store_name || 'Loja VIP') : 'Empresa (RH)',
          payer_email: '',
          kind_label: isVip ? 'Loja · Meus Clientes VIP' : 'Empresa · Plano RH',
          detail: `${Number(inv.seats_count||0)} vagas × ${money((inv.unit_price_cents||0)/100)}`,
          billing_month: inv.billing_month || (inv.paid_at || inv.created_at || '').slice(0, 7),
          billing_type: inv.billing_type || 'PIX',
          amount_cents: Number(inv.amount_cents || 0),
          status: normStatus(inv.status),
          asaas_payment_id: inv.asaas_payment_id || '',
          invoice_url: inv.asaas_invoice_url || '',
          created_at: inv.created_at,
          paid_at: inv.paid_at
        })
      })
      // Agrupa por pagador (quantos pagamentos pagos + total pago + histórico mês a mês)
      const q = normalize(finSearch.trim())
      const filteredRecs = allRecords.filter(r => {
        if (finHideOverdue && r.status === 'overdue' && finFilter !== 'overdue') return false
        if (finFilter === 'overdue' && r.status !== 'overdue') return false
        if (!['all','overdue'].includes(finFilter) && r.source !== finFilter) return false
        if (!q) return true
        return normalize(`${r.payer_name} ${r.payer_email} ${r.kind_label} ${r.billing_month} ${r.asaas_payment_id}`).includes(q)
      })
      const groupsMap = new Map()
      filteredRecs.forEach(r => {
        if (!groupsMap.has(r.payer_key)) {
          groupsMap.set(r.payer_key, {
            key: r.payer_key,
            source: r.source,
            name: r.payer_name,
            email: r.payer_email,
            kind: r.kind_label,
            paid_count: 0,
            paid_total_cents: 0,
            pending_count: 0,
            items: []
          })
        }
        const g = groupsMap.get(r.payer_key)
        g.items.push(r)
        if (r.status === 'paid') { g.paid_count += 1; g.paid_total_cents += r.amount_cents }
        if (r.status === 'pending') g.pending_count += 1
      })
      const groups = [...groupsMap.values()].sort((a, b2) => b2.paid_total_cents - a.paid_total_cents || b2.items.length - a.items.length)
      const partnerPaidCents = adminPartnerInvoices.filter(i => i.status === 'paid').reduce((s, i) => s + Number(i.amount_cents || 0), 0)
      const partnerPendingCents = adminPartnerInvoices.filter(isFreshPending).reduce((s, i) => s + Number(i.amount_cents || 0), 0)
      const cntOverdue = allRecords.filter(r => r.status === 'overdue').length
      const finChips = [
        ['all', `Todos ativos (${allRecords.filter(r=>!finHideOverdue||r.status!=='overdue').length})`],
        ['corporate', `Empresas (${allRecords.filter(r=>r.source==='corporate').length})`],
        ['store_vip', `Lojas VIP (${allRecords.filter(r=>r.source==='store_vip').length})`],
        ['consumer', `Clientes (${allRecords.filter(r=>r.source==='consumer'&&(!finHideOverdue||r.status!=='overdue')).length})`],
        ...(cntOverdue ? [['overdue', `Vencidas (${cntOverdue})`]] : [])
      ].map(([id, lbl]) => `<button type="button" data-fin-filter="${id}" aria-pressed="${finFilter===id}">${lbl}</button>`).join('')
      body = `<div class="pnStats">
        <div class="pnCard pnStatCard pnStatAccent"><small>Receita NovaesWeb (Asaas)</small><strong class="pnGreen">${money(((b.confirmed_cents||0)+partnerPaidCents)/100)}</strong><span>${b.active_subscriptions||0} assinantes ativos</span></div>
        <div class="pnCard pnStatCard"><small>Pendente ativo (&lt; 5 min)</small><strong>${money(((b.pending_cents||0)+partnerPendingCents)/100)}</strong><span>expirados somem automaticamente</span></div>
        <div class="pnCard pnStatCard"><small>Vendas nas lojas parceiras</small><strong>${money((b.partner_sales_cents||0)/100)}</strong><span>100% pertence aos lojistas</span></div>
        <div class="pnCard pnStatCard"><small>Economia dos clientes</small><strong class="pnGreen">${money((b.partner_discounts_cents||0)/100)}</strong><span>estornos: ${money((b.refunded_cents||0)/100)}</span></div>
      </div>
      <section class="pnCard">
        <div class="pnCardHead">
          <h2>Pagamentos organizados por Pagador</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="pnBtnGhost pnBtnXs pnNoMargin" data-refresh-billing>${adminBillingLoaded?'Atualizar':'Carregar'}</button>
            <button type="button" class="pnBtnGhost pnBtnXs pnNoMargin" data-refresh-partner-invs>Atualizar faturas</button>
          </div>
        </div>
        <p class="pnHint">Clique em qualquer empresa, loja ou cliente para ver todos os meses pagos e abrir a <strong>Fatura / Comprovante oficial</strong> puxada do banco. Cobranças não pagas expiram em <strong>5 minutos</strong> e somem daqui.</p>
        <div class="pnSearchRow" style="margin:12px 0 10px">
          <label class="pnSearchBox">${icon('search')}<input type="search" id="adminFinSearch" placeholder="Pesquisar empresa, loja, cliente, e-mail ou mês (2026-12)…" value="${escapeHTML(finSearch)}"></label>
        </div>
        <div class="pnFilterBar" style="margin-bottom:14px">${finChips}</div>
        ${groups.length ? `<div class="pnFinGroups">${groups.map(g => {
          const ico = g.source === 'corporate' ? '🏢' : g.source === 'store_vip' ? '🏪' : '👤'
          const last = g.items[0]
          const lastMonth = last ? fmtMonthBr(last.billing_month || last.created_at) : '—'
          return `<details class="pnFinGroup">
            <summary class="pnFinGroupHead">
              <div class="pnGrow">
                <strong>${ico} ${escapeHTML(g.name)}</strong>
                <small>${escapeHTML(g.kind)}${g.email?` · ${escapeHTML(g.email)}`:''} · Último: ${escapeHTML(lastMonth)}</small>
              </div>
              <span class="pnPill pnActive">${g.paid_count} ${g.paid_count===1?'pagamento':'pagamentos'}</span>
              ${g.pending_count ? `<span class="pnPill pnLeadNew">${g.pending_count} pendente</span>` : ''}
              <b class="pnGreen" style="font-size:15px">${money(g.paid_total_cents/100)}</b>
            </summary>
            <div class="pnFinGroupBody">
              ${g.items.sort((x,y) => String(y.created_at||'').localeCompare(String(x.created_at||''))).map(r => {
                const isPaid = r.status === 'paid'
                const recJson = escapeHTML(JSON.stringify(r))
                return `<button type="button" class="pnFinItemRow" data-open-receipt='${recJson}'>
                  <div class="pnGrow" style="text-align:left">
                    <strong>${escapeHTML(fmtMonthBr(r.billing_month || r.created_at))} · ${r.billing_type==='CREDIT_CARD'?'Cartão':'Pix'}</strong>
                    <small>${escapeHTML(r.detail)} · ${new Date(r.paid_at||r.created_at).toLocaleString('pt-BR')}</small>
                  </div>
                  <b>${money(r.amount_cents/100)}</b>
                  <span class="pnPill ${isPaid?'pnActive':r.status==='overdue'?'pnPaused':'pnLeadNew'}">${isPaid?'✓ Pago':r.status==='overdue'?'Vencida':'Aguardando'}</span>
                  <span class="pnFinViewCta">Ver fatura →</span>
                </button>`
              }).join('')}
            </div>
          </details>`
        }).join('')}</div>` : `<p class="pnHint">${adminBillingLoaded || adminPartnerInvoicesLoaded ? 'Nenhum pagamento ativo encontrado neste filtro.' : 'Carregando pagamentos do banco…'}</p>`}
      </section>
      <section class="pnCard">
        <div class="pnCardHead"><h2>Planos e Asaas</h2><button type="button" class="pnBtnGhost pnBtnXs pnNoMargin" data-admin-tab="settings">Editar</button></div>
        <div class="pnGrid2">
          <div class="pnPlanRow"><div><strong>Individual Mensal</strong><small>Recorrência via Asaas</small></div><b class="pnGreen">${money(st.monthlyCents/100)}/mês</b></div>
          <div class="pnPlanRow"><div><strong>Individual Anual</strong><small>1 mês de economia</small></div><b>${money(st.annualCents/100)}/ano</b></div>
        </div>
        <p class="pnHint" style="margin-top:10px;margin-bottom:0"><strong>Webhook Asaas:</strong> <code style="word-break:break-all;font-size:11px">https://dlwmieuyezqnwdqvajrb.supabase.co/functions/v1/asaas-webhook</code></p>
      </section>`
    } else if (adminTab === 'referrals') {
      const statusLbl = { pending: 'Aguardando pgto', qualified: 'Confirmado', cancelled: 'Cancelado' }
      body = `<div class="pnSplit2">
        <form class="pnCard pnForm pnNoMargin" id="adminRefSettingsForm">
          <div class="pnCardHead">
            <h2>Regras de indicação</h2>
            <span class="pnPill ${adminRefSettings.enabled?'pnActive':'pnPaused'}">${adminRefSettings.enabled?'Ativo':'Pausado'}</span>
          </div>
          <p>Defina quantos amigos pagos liberam o prêmio. Alterações valem imediatamente para todos os clientes.</p>
          <label class="acCheck"><input type="checkbox" name="enabled" ${adminRefSettings.enabled?'checked':''}> Programa de indicações ativo</label>
          <div class="pnGrid2">
            <label>Meta de amigos<input type="number" name="goal_count" min="1" max="50" required value="${Number(adminRefSettings.goal_count)||8}"></label>
            <label>Dias grátis do prêmio<input type="number" name="reward_days" min="1" max="365" required value="${Number(adminRefSettings.reward_days)||30}"></label>
          </div>
          <label>Texto do prêmio<input type="text" name="reward_label" required maxlength="60" value="${escapeHTML(adminRefSettings.reward_label||'1 mês grátis')}" placeholder="Ex.: 1 mês grátis"></label>
          <button class="pnBtn pnBtnWide" type="submit">Salvar regras de indicação</button>
          ${adminRefError?`<p class="pnHint" style="color:#b4234a">${escapeHTML(adminRefError)}</p>`:''}
        </form>
        <section class="pnCard pnNoMargin">
          <div class="pnCardHead">
            <h2>Indicações reais (${adminRefItems.length})</h2>
            <button type="button" class="pnBtnGhost pnNoMargin" data-refresh-refs>${adminRefLoaded?'Atualizar':'Carregar dados'}</button>
          </div>
          <p class="pnHint">Cada código é único por usuário, autoindicação é bloqueada e cada indicado só pode ativar 1 código na vida.</p>
          ${adminRefItems.length ? `<div class="pnRefList">${adminRefItems.map(r => `<div class="pnRefRow" style="flex-wrap:wrap;gap:8px">
            <div class="pnGrow">
              <strong>${escapeHTML(r.referrer_name)} → ${escapeHTML(r.referred_name)}</strong>
              <small>Código: <b>${escapeHTML(r.code)}</b> · ${escapeHTML(r.referred_email||'')}</small>
            </div>
            <span class="pnPill ${r.status==='qualified'?'pnActive':r.status==='cancelled'?'pnPaused':''}">${statusLbl[r.status]||r.status}</span>
            <div style="display:flex;gap:5px;width:100%;justify-content:flex-end">
              ${r.status!=='qualified'?`<button type="button" class="pnBtnGhost pnNoMargin" data-ref-status="qualified" data-ref-id="${escapeHTML(r.id)}">Confirmar</button>`:''}
              ${r.status!=='pending'?`<button type="button" class="pnBtnGhost pnNoMargin" data-ref-status="pending" data-ref-id="${escapeHTML(r.id)}">Pendente</button>`:''}
              ${r.status!=='cancelled'?`<button type="button" class="pnBtnDanger pnNoMargin" data-ref-status="cancelled" data-ref-id="${escapeHTML(r.id)}">Cancelar</button>`:''}
            </div>
          </div>`).join('')}</div>` : `<p class="pnHint">${adminRefLoaded?'Nenhuma indicação registrada ainda.':'Clique em "Carregar dados" para consultar as indicações reais.'}</p>`}
        </section>
      </div>`
    } else if (adminTab === 'lgpd') {
      const statusLbl = { open: 'Aberto', in_progress: 'Em análise', done: 'Concluído' }
      const openCount = lgpdRequests.filter(r => r.status !== 'done').length
      body = `<div class="pnStats">
        <div class="pnCard pnStatCard"><small>Solicitações em aberto</small><strong class="${openCount?'pnWarn':'pnGreen'}">${openCount}</strong></div>
        <div class="pnCard pnStatCard"><small>Prazo legal (LGPD)</small><strong>15 dias</strong></div>
        <div class="pnCard pnStatCard"><small>Retenção de logs</small><strong>6 meses</strong></div>
        <div class="pnCard pnStatCard"><small>Incidentes (ANPD)</small><strong>3 dias úteis</strong></div>
      </div>
      <section class="pnCard">
        <div class="pnCardHead">
          <h2>Solicitações LGPD (${lgpdRequests.length})</h2>
          <button type="button" class="pnBtnGhost pnNoMargin" data-refresh-lgpd>${lgpdLoaded?'Atualizar':'Carregar dados'}</button>
        </div>
        ${lgpdError?`<p class="pnHint">${escapeHTML(lgpdError)}</p>`:''}
        ${lgpdRequests.length ? lgpdRequests.map(r => `<article class="pnRowCard" style="margin-top:10px;padding:12px;border:1px solid #ece5f6;border-radius:14px">
          <div class="pnCardHead">
            <strong>${escapeHTML(r.protocol)} · ${escapeHTML(r.request_type)}</strong>
            <span class="pnPill ${r.status==='done'?'pnActive':'pnPaused'}">${statusLbl[r.status]||r.status}</span>
          </div>
          <p style="margin:6px 0"><b>Titular:</b> ${escapeHTML(r.email)} · <b>Prazo:</b> ${new Date(r.due_at).toLocaleDateString('pt-BR')}</p>
          <p style="margin:6px 0">${escapeHTML(r.details)}</p>
          <form class="pnInlineAdd" data-lgpd-reply="${escapeHTML(r.id)}" style="margin-top:8px">
            <input type="text" name="response" value="${escapeHTML(r.admin_response||'')}" placeholder="Escreva a resposta ao titular…" required>
            <select name="status">
              <option value="in_progress" ${r.status==='in_progress'?'selected':''}>Em análise</option>
              <option value="done" ${r.status==='done'?'selected':''}>Concluído</option>
            </select>
            <button type="submit" class="pnBtn pnNoMargin">Salvar</button>
          </form>
        </article>`).join('') : `<p class="pnHint">${lgpdLoaded?'Nenhuma solicitação LGPD registrada até o momento.':'Clique em "Carregar dados" para listar protocolos LGPD e logs de auditoria.'}</p>`}
      </section>
      <section class="pnCard">
        <div class="pnCardHead">
          <h2>Registro de auditoria e acessos (${auditLogs.length})</h2>
          <small>Marco Civil, Art. 15 — retenção mínima de 6 meses</small>
        </div>
        ${auditLogs.length ? `<div class="pnRefList">${auditLogs.slice(0, 50).map(l => `<div class="pnRefRow">
          <div class="pnGrow">
            <strong>${escapeHTML(l.event)}</strong>
            <small>${escapeHTML(l.actor_email||'sistema')} (${escapeHTML(l.actor_role)}) ${l.target_id?'· '+escapeHTML(l.target_id):''}</small>
          </div>
          <small>${new Date(l.created_at).toLocaleString('pt-BR')}</small>
        </div>`).join('')}</div>` : `<p class="pnHint">${lgpdLoaded?'Nenhum evento registrado ainda.':'Clique em "Carregar dados" acima para visualizar os eventos.'}</p>`}
      </section>`
    } else if (adminTab === 'push') {
      if (!pushStatus.checked && !pushStatus.loading && supabaseAdapter?.getAuthSession?.()) {
        setTimeout(loadPushStatus, 60)
      }
      const vapidOk = pushStatus.vapid_configured
      const subsCnt = pushStatus.subscriptions_count
      body = `<div class="pnSplit2">
        <form class="pnCard pnForm pnNoMargin" id="adminPushForm">
          <div class="pnCardHead"><h2>Enviar aviso / Push</h2><span class="pnPill ${vapidOk?'pnActive':'pnPillWarn'}">${vapidOk?'VAPID Ativo':'Verificando…'}</span></div>
          <div class="pushStatusBar${vapidOk?'':' isOff'}">
            <span class="pushStatusDot">${vapidOk ? 'Web Push (VAPID) conectado e pronto!' : pushStatus.checked ? 'Chaves VAPID pendentes no servidor' : 'Verificando status das chaves VAPID…'}</span>
            <span>${pushStatus.checked ? `${subsCnt} aparelho${subsCnt===1?'':'s'} inscrito${subsCnt===1?'':'s'}` : ''}</span>
          </div>
          <p class="pnHint" style="margin-bottom:12px;background:#ecfdf5;border-color:#a7f3d0;color:#065f46"><strong>Regra automática ativa:</strong> clientes no site público recebem push automaticamente apenas para <strong>novas lojas cadastradas</strong> e <strong>novas promoções ativas aprovadas</strong> do bairro deles. Edições/atualizações em lojas já existentes <strong>não</strong> enviam notificação.</p>
          <p>Ou envie um aviso manual abaixo (deixe Cidade e Bairro em branco para todos, ou filtre por bairro):</p>
          <label>Título<input type="text" name="title" required maxlength="120" placeholder="Ex.: Hoje tem 40% OFF no Açaí Tropical!"></label>
          <label>Mensagem<textarea name="body" rows="3" required maxlength="320" placeholder="Ex.: Gere seu QR Code antes das 21h e aproveite o desconto."></textarea></label>
          <div class="pnGrid2">
            <label>Cidade (opcional)<input type="text" name="city" maxlength="100" placeholder="Ex.: Nova Santa Rita, RS"></label>
            <label>Bairro (opcional)<input type="text" name="neighborhood" maxlength="80" placeholder="Ex.: Centro"></label>
          </div>
          <div class="pnGrid2">
            <label>Ao tocar, abrir<select name="target_url">
              <option value="#explorar">Explorar ofertas</option>
              <option value="#qr">Meu QR Code</option>
              <option value="#carteira">Carteirinha / Planos</option>
              <option value="#avisos">Central de avisos</option>
            </select></label>
            <label>Categoria<select name="kind">
              <option value="offers">Ofertas e descontos</option>
              <option value="account">Aviso do clube / conta</option>
            </select></label>
          </div>
          <div class="pushPreview">
            <img src="assets/icon-192.png" alt="">
            <div><strong id="pushPrevTitle">Título da notificação</strong><span id="pushPrevBody">A prévia do aviso aparece aqui antes de enviar.</span></div>
          </div>
          <button class="pnBtn pnBtnWide" type="submit">Disparar notificação agora</button>
          ${pushError?`<p class="pnHint" style="color:#b91c1c;background:#fef2f2;border-color:#fecaca">${escapeHTML(pushError)}</p>`:''}
        </form>
        <section class="pnCard pnNoMargin">
          <div class="pnCardHead">
            <h2>Últimos avisos (${pushList.length})</h2>
            <button type="button" class="pnBtnGhost pnNoMargin" data-refresh-push>${pushLoaded?'Atualizar':'Carregar'}</button>
          </div>
          ${pushList.length ? `<div class="pnRefList">${pushList.map(p => `<div class="pnRefRow">
            <div class="pnGrow">
              <strong>${escapeHTML(p.title)}</strong>
              <small>${escapeHTML(p.body)} · ${escapeHTML(p.target_url||'#avisos')}${Number(p.sent_count)>0?` · ✓ ${p.sent_count} entregue(s)`:''}</small>
            </div>
            <small>${new Date(p.created_at).toLocaleDateString('pt-BR')}</small>
          </div>`).join('')}</div>` : `<p class="pnHint">${pushLoaded?'Nenhum aviso enviado ainda.':'Clique em "Carregar" para consultar o histórico.'}</p>`}
        </section>
      </div>`
    } else if (adminTab === 'corporate') {
      if (!adminCorpLoaded && !adminCorpLoading && supabaseAdapter?.getAuthSession?.()) {
        setTimeout(() => loadAdminCorporate(true), 40)
      }
      const totalEmp = adminCorpCompanies.reduce((s, c) => s + (Number(c.seats_used) || 0), 0)
      const totalSeats = adminCorpCompanies.reduce((s, c) => s + (Number(c.max_seats) || 0), 0)
      const activeComps = adminCorpCompanies.filter(c => c.status === 'active').length
      const plansOnSite = !!adminCorpSettings.show_plans_on_site
      body = `<div class="pnStats">
        <div class="pnCard pnStatCard"><small>Planos no site</small><strong class="${plansOnSite?'pnGreen':'pnWarn'}">${plansOnSite?'Ativados':'Ocultos'}</strong></div>
        <div class="pnCard pnStatCard"><small>Empresas ativas</small><strong>${activeComps} / ${adminCorpCompanies.length}</strong></div>
        <div class="pnCard pnStatCard"><small>Funcionários vinculados</small><strong class="pnGreen">${totalEmp} / ${totalSeats}</strong></div>
        <div class="pnCard pnStatCard"><small>Pacotes empresariais</small><strong>${adminCorpPlans.length}</strong></div>
      </div>

      <div class="pnSplit2">
        <form class="pnCard pnForm pnNoMargin" id="adminCorpVisibilityForm">
          <div class="pnCardHead">
            <h2>Planos no site</h2>
            <span class="pnPill ${adminCorpSettings.show_plans_on_site?'pnActive':'pnPaused'}">${adminCorpSettings.show_plans_on_site?'Aparecendo no site':'Oculto no site'}</span>
          </div>
          <p>Ligue para mostrar os pacotes empresariais no site. Desligado, o público não vê preços nem contratação — você continua criando as contas por aqui.</p>
          <label class="pnVisSwitch">
            <input type="checkbox" name="show_plans_on_site" ${adminCorpSettings.show_plans_on_site?'checked':''}>
            <span>
              <strong>${adminCorpSettings.show_plans_on_site?'Planos ativados no site':'Planos desativados no site'}</strong>
              <small>${adminCorpSettings.show_plans_on_site?'Os pacotes aparecem na carteirinha e na página Sou empresa.':'Por enquanto os planos ficam só no Admin.'}</small>
            </span>
          </label>
          <label class="pnVisSwitch">
            <input type="checkbox" name="allow_employee_signup" ${adminCorpSettings.allow_employee_signup?'checked':''}>
            <span>
              <strong>Destaque de ativação de funcionário na Carteirinha</strong>
              <small>Mostra atalho para colaborador pré-cadastrado escolher a empresa + CPF + e-mail (sem código).</small>
            </span>
          </label>
          <button type="submit" class="pnBtn pnBtnWide">Salvar visibilidade no site</button>
          ${adminCorpError?`<p class="pnHint" style="color:#b4234a;margin-top:8px">${escapeHTML(adminCorpError)}</p>`:''}
        </form>

        <section class="pnCard pnNoMargin" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px">
          <div>
            <div class="pnCardHead">
              <h2>Acesso Nominal Antifraude (CPF)</h2>
              <span class="pnPill pnActive">novaes-parceiros</span>
            </div>
            <p style="margin:6px 0 10px">Sem código geral compartilhado! A empresa entra em <code>https://novaes-parceiros.vercel.app/</code> e cadastra cada colaborador nominalmente:</p>
            <ul class="pnCorpPlanPerks" style="border-top:0;padding-top:0">
              <li>RH cadastra <strong>Nome + CPF válido + E-mail</strong> dentro do limite contratado</li>
              <li>Colaborador escolhe a <strong>empresa + CPF + e-mail</strong> e cria a senha (sem precisar de código!)</li>
              <li>Se o código vazar, ninguém de fora consegue usar sem o CPF exato e ele queima no 1º uso</li>
            </ul>
          </div>
          <button type="button" class="pnBtn pnBtnWide pnNoMargin" data-goto-corp-create>+ Criar conta Empresarial em Acessos Business</button>
        </section>
      </div>

      <section class="pnCard">
        <div class="pnCardHead">
          <h2>Planos Empresariais (${adminCorpPlans.length})</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="pnBtnGhost pnNoMargin" data-corp-plan-modal="">+ Novo plano empresarial</button>
            <button type="button" class="pnBtnGhost pnNoMargin" data-refresh-corp>${adminCorpLoaded?'Atualizar':'Carregar'}</button>
          </div>
        </div>
        <p class="pnHint">Personalize preços, limite de funcionários e ative/desative cada pacote. Status atual no site público: <strong>${adminCorpSettings.show_plans_on_site ? 'Visível para contratação' : 'Oculto no site (apenas controle interno)'}</strong>.</p>
        ${adminCorpPlans.length ? `<div class="pnCorpPlanGrid">${adminCorpPlans.map((p, idx) => {
          const seats = Math.max(1, Number(p.max_seats) || 10)
          const priceReais = (Number(p.price_cents) || 0) / 100
          const perSeat = priceReais / seats
          const isFeatured = seats === 30 || (adminCorpPlans.length >= 2 && idx === 1)
          return `<article class="pnCorpPlanCard ${isFeatured?'isFeatured':''} ${p.active===false?'isOff':''}">
            ${isFeatured ? '<span class="pnCorpPlanRibbon">Mais escolhido</span>' : ''}
            <div class="pnCorpPlanTop">
              <span class="pnCorpSeatBadge">🏢 ATÉ ${seats} FUNCIONÁRIOS</span>
              <span class="pnPill ${p.active!==false?'pnActive':'pnPaused'}">${p.active!==false?'Ativo':'Inativo'}</span>
            </div>
            <h3>${escapeHTML(p.name)}</h3>
            <div class="pnCorpPlanPrice">
              <strong>${money(priceReais)}</strong><span>/mês</span>
            </div>
            <span class="pnCorpPerSeat">Sai apenas ${money(perSeat)} por funcionário</span>
            <p class="pnCorpPlanDesc">${escapeHTML(p.description || `Benefício completo Novaes Connect para equipes de até ${seats} colaboradores.`)}</p>
            <ul class="pnCorpPlanPerks">
              <li>Painel exclusivo da empresa para gerir até ${seats} vagas</li>
              <li>Até 6 cupons por mês, 1 por loja, em toda a rede parceira</li>
              <li>Troca livre de funcionários desligados sem custo extra</li>
            </ul>
            <div class="pnCorpPlanActions">
              <button type="button" class="pnBtnGhost pnNoMargin pnBtnXs" data-corp-plan-modal="${escapeHTML(p.code)}">Editar</button>
              <button type="button" class="${p.active!==false?'pnBtnGhost':'pnBtn'} pnNoMargin pnBtnXs" data-corp-plan-toggle="${escapeHTML(p.code)}">${p.active!==false?'Desativar':'Ativar pacote'}</button>
            </div>
          </article>`
        }).join('')}</div>` : `<p class="pnHint">${adminCorpLoaded?'Nenhum plano empresarial cadastrado.':'Carregando planos empresariais…'}</p>`}
      </section>

      <section class="pnCard">
        <div class="pnCardHead">
          <h2>Empresas Contratantes (${adminCorpCompanies.length})</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="pnBtnGhost pnNoMargin" data-goto-corp-create>+ Nova empresa</button>
            <button type="button" class="pnBtnGhost pnNoMargin" data-refresh-corp>Atualizar empresas</button>
          </div>
        </div>
        ${adminCorpCompanies.length ? `<div class="pnRefList">${adminCorpCompanies.map(c => {
          const isPerm = c.current_period_end && (new Date(c.current_period_end).getFullYear() - new Date().getFullYear() > 10)
          const endStr = isPerm ? 'Permanente' : c.current_period_end ? new Date(c.current_period_end).toLocaleDateString('pt-BR') : 'Sem vencimento'
          const emps = Array.isArray(c.employees) ? c.employees : []
          const activeCnt = Number(c.active_count ?? emps.filter(x => x.status === 'active').length) || 0
          const pendCnt = Number(c.pending_count ?? emps.filter(x => x.status === 'pending').length) || 0
          const feats = c.features || {}
          const activeMenus = [
            feats.can_manage_employees !== false ? 'Funcionários (CPF)' : null,
            feats.can_bulk_import !== false ? 'Importar Lista' : null,
            feats.can_view_plan !== false ? 'Meu Plano' : null
          ].filter(Boolean).join(', ') || 'Apenas Visão Geral'
          return `<article class="pnRowCard" style="margin-top:10px;padding:14px;border:1px solid #eae2f5;border-radius:16px;background:#fff">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap">
              <div>
                <strong style="font-size:16px">${escapeHTML(c.company_name)}</strong>
                <small style="display:block;color:#625575;margin-top:2px">Responsável: <b>${escapeHTML(c.owner_name)}</b> (${escapeHTML(c.owner_email)}) · Validade: <b>${endStr}</b></small>
                <small style="display:block;color:#4a009e;margin-top:4px">Vagas ocupadas: <strong>${c.seats_used} / ${c.max_seats} funcionários</strong> (${activeCnt} ativo${activeCnt===1?'':'s'} · ${pendCnt} aguardando 1º acesso) · ${c.billing_mode==='employee_discount'?'Convênio 20%':'Empresa paga'} · Menu: <b>${escapeHTML(activeMenus)}</b></small>
              </div>
              <span class="pnPill ${c.status==='active'?'pnActive':'pnPaused'}">${c.status==='active'?'Ativa':'Pausada'}</span>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:12px">
              <button type="button" class="pnBtnGhost pnNoMargin" data-admin-corp-edit="${escapeHTML(c.id)}">Editar limite e menu</button>
              <button type="button" class="pnBtnGhost pnNoMargin" data-admin-corp-pass="${escapeHTML(c.id)}">Trocar senha</button>
              <button type="button" class="pnBtnGhost pnNoMargin" data-admin-corp-act="grant_days" data-corp-id="${escapeHTML(c.id)}">+30 dias</button>
              <button type="button" class="pnBtnGhost pnNoMargin" data-admin-corp-act="make_permanent" data-corp-id="${escapeHTML(c.id)}">Permanente</button>
              <button type="button" class="pnBtnGhost pnNoMargin" data-admin-corp-act="toggle_status" data-corp-id="${escapeHTML(c.id)}">${c.status==='active'?'Pausar':'Reativar'}</button>
              <button type="button" class="pnBtnGhost pnNoMargin" data-admin-corp-act="${c.billing_mode==='employee_discount'?'set_company_pays':'set_convenio'}" data-corp-id="${escapeHTML(c.id)}">${c.billing_mode==='employee_discount'?'Mudar para empresa paga':'Virar convênio 20%'}</button>
              <button type="button" class="pnBtnDanger pnNoMargin" data-admin-corp-act="delete" data-corp-id="${escapeHTML(c.id)}">Excluir</button>
            </div>
            <details style="margin-top:10px;padding-top:8px;border-top:1px solid #f2ecf9">
              <summary style="cursor:pointer;font-size:13px;font-weight:750;color:#5c0099">Ver funcionários cadastrados por CPF (${emps.length} de ${c.max_seats})</summary>
              ${emps.length ? `<div style="display:grid;gap:6px;margin-top:8px">${emps.map(emp => `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 11px;border-radius:10px;background:#faf8fd;font-size:13px;flex-wrap:wrap">
                <div>
                  <strong>${escapeHTML(emp.full_name)}</strong>
                  ${emp.department ? `<span class="pnChip" style="font-size:11px;padding:2px 7px;margin-left:4px">${escapeHTML(emp.department)}</span>` : ''}
                  <span class="pnPill ${emp.status==='active'?'pnActive':'pnLeadContact'}" style="margin-left:4px">${emp.status==='active'?'✓ Ativo':'⏳ Aguardando 1º acesso'}</span>
                  <small style="display:block;color:#6a5f7a;margin-top:2px">${emp.cpf ? `CPF: <b>${escapeHTML(emp.cpf)}</b> · ` : ''}${escapeHTML(emp.email)}</small>
                </div>
                <button type="button" class="pnBtnDanger pnNoMargin" style="padding:5px 10px;font-size:12px" data-admin-corp-rm-emp="${escapeHTML(emp.member_id)}">Desligar</button>
              </div>`).join('')}</div>` : `<p class="pnHint" style="margin:6px 0 0">Nenhum funcionário cadastrado pelo RH desta empresa ainda.</p>`}
            </details>
          </article>`
        }).join('')}</div>` : `<p class="pnHint">${adminCorpLoaded?'Nenhuma empresa contratante cadastrada ainda. Clique em "+ Nova empresa" para criar a primeira!':'Carregando empresas contratantes…'}</p>`}
      </section>
      <section class="pnCard">
        <div class="pnCardHead">
          <h2>Plano "Meus Clientes VIP" (para Lojistas)</h2>
          <span class="pnPill pnActive">Módulo travado por padrão</span>
        </div>
        <p class="pnHint">Este é o plano exibido dentro do portal do lojista quando a aba <strong>Meus clientes</strong> está bloqueada. Você pode alterar o preço, vagas e liberar loja por loja dentro de <strong>Lojas → Abrir loja</strong>.</p>
        ${(() => {
          const vp = partnerVipPlans[0] || {
            code: 'vip-30',
            name: 'Plano Clientes VIP · Até 30 clientes',
            price_cents: 7990,
            included_seats: 30,
            description: 'Presenteie seus melhores clientes com acesso ao clube Novaes Connect usando CPF validado e código único individual.',
            features: ['Até 30 clientes VIP ativos ao mesmo tempo','Cadastro nominal com validação real de CPF','Credencial individual de uso único (VIP-XXXXXX)'],
            visible_to_merchants: true,
            active: true
          }
          return `<form class="pnForm" id="adminPartnerVipPlanForm">
            <input type="hidden" name="code" value="${escapeHTML(vp.code||'vip-30')}">
            <div class="pnGrid2">
              <label>Nome do plano<input type="text" name="name" required value="${escapeHTML(vp.name||'')}"></label>
              <label>Valor mensal (R$)<input type="number" name="price" min="0" step="0.01" value="${((vp.price_cents||0)/100).toFixed(2)}"></label>
            </div>
            <div class="pnGrid2">
              <label>Vagas incluídas (clientes)<input type="number" name="included_seats" min="1" max="5000" value="${Number(vp.included_seats||30)}"></label>
              <label style="display:flex;align-items:flex-end;padding-bottom:6px">
                <span class="acCheck" style="margin:0"><input type="checkbox" name="visible_to_merchants" ${vp.visible_to_merchants!==false?'checked':''}> Mostrar oferta na aba travada do lojista</span>
              </label>
            </div>
            <label>Descrição<textarea name="description" rows="2">${escapeHTML(vp.description||'')}</textarea></label>
            <label>Benefícios (1 por linha)<textarea name="features" rows="3">${escapeHTML((Array.isArray(vp.features)?vp.features:[]).join('\n'))}</textarea></label>
            <button type="submit" class="pnBtn pnBtnGreen">Salvar plano Meus Clientes VIP</button>
          </form>`
        })()}
      </section>`
    } else if (adminTab === 'settings') {
      const heroUrl = platformConfig.resolvePhoto(st.heroPhoto)
      body = `<div class="pnSplit2">
        <form class="pnCard pnForm pnNoMargin" id="adminPlansForm">
          <div class="pnCardHead"><h2>Planos e entrada antifraude</h2><span class="pnPill pnActive">Protegido</span></div>
          <p>Defina os valores e escolha como novos clientes entram no clube (sem CPF).</p>
          <div class="pnGrid2">
            <label>Mensalidade (R$)<input type="number" name="monthly" min="0" step="0.01" value="${(st.monthlyCents/100).toFixed(2)}"></label>
            <label>Plano anual (R$)<input type="number" name="annual" min="0" step="0.01" value="${(st.annualCents/100).toFixed(2)}"></label>
          </div>
            <label>15 dias de teste (R$ — 0 = desativado)
            <input type="number" name="firstMonthPromo" min="0" step="0.01" value="${((st.firstMonthPromoCents||0)/100).toFixed(2)}" placeholder="Ex.: 4,90">
          </label>
          <label>Cupons grátis antes de cobrar
            <select name="freeLimit">
              <option value="0" ${st.freeCouponsLimit===0?'selected':''}>0 — Só após pagamento</option>
              <option value="1" ${st.freeCouponsLimit===1?'selected':''}>1 — 1º cupom grátis (antifraude)</option>
            </select>
          </label>
          <div class="pnGrid2">
            <label>Cupons por mês<input type="number" name="monthlyCouponCap" min="1" max="60" value="${st.monthlyCouponCap||6}"></label>
            <label>Cupons por loja no mês<input type="number" name="storeMonthlyLimit" min="1" max="8" value="${st.storeMonthlyLimit||1}"></label>
          </div>
          <p class="pnHint" style="margin-top:10px">Antifraude: <strong>WhatsApp único</strong> + <strong>e-mail normalizado</strong> (bloqueia <code>+1</code> e pontos no Gmail) + <strong>limite por aparelho</strong>.</p>
          <button class="pnBtn pnBtnWide" type="submit">Salvar regras dos planos</button>
        </form>
        <form class="pnCard pnForm pnNoMargin" id="adminHeroForm">
          <div class="pnCardHead"><h2>Banner principal da Home</h2><span class="pnPill pnActive">Slide 1</span></div>
          <div class="pnMiniHero" style="background-image:linear-gradient(92deg,#4c0099 0%,#7b00ad 42%,#cc006c99 72%,transparent 100%),url('${heroUrl}')">
            <small>CLUBE DE BENEFÍCIOS</small>
            <strong>${escapeHTML(st.heroTitle.replace('\n',' '))}</strong>
          </div>
          <label>Título<input type="text" name="heroTitle" value="${escapeHTML(st.heroTitle.replace('\n',' '))}"></label>
          <label>Subtítulo<textarea name="heroSubtitle" rows="3">${escapeHTML(st.heroSubtitle)}</textarea></label>
          <div class="pnImgRowInline">
            <label>Imagem<select name="heroPhoto">${assetOptions(st.heroPhoto)}</select></label>
            <label class="pnUploadBtn">Enviar foto<input type="file" accept="image/*" data-upload-hero></label>
          </div>
          <button class="pnBtn pnBtnWide" type="submit">Atualizar banner</button>
        </form>
      </div>
      <section class="pnCard">
        <div class="pnCardHead"><h2>Categorias (${Object.keys(categories).length})</h2></div>
        <form class="pnInlineAdd" id="adminCatForm">
          <input type="text" name="catName" required placeholder="Nova categoria (ex.: Farmácias, Floriculturas...)">
          <button class="pnBtn pnNoMargin" type="submit">+ Adicionar</button>
        </form>
        <div class="pnChips">${Object.keys(categories).map(cat => `<span class="pnChip">${escapeHTML(cat)}</span>`).join('')}</div>
      </section>
      <div class="pnResetRow">
        <small>Todas as alterações desta prévia ficam salvas apenas neste navegador.</small>
        <button type="button" class="pnBtnDanger pnNoMargin" data-admin-action="reset">Restaurar padrão</button>
      </div>`
    }

    return `<div class="pnShell">
      <aside class="pnSide">
        <div class="pnSideBrand"><img src="assets/logo-pin.png" alt=""><div><strong>NovaesWeb</strong><small>Painel Admin</small></div></div>
        <div class="pnSideNav" role="navigation" aria-label="Menu Admin">${groupedNavHtml}</div>
        <button type="button" class="pnSideLogout" data-panel-logout="login-admin">${icon('back')}<span>Sair</span></button>
      </aside>
      <div class="pnMain">
        <div class="pnHead">
          <div>
            <span class="pnEyebrow">NOVAESWEB · ADMIN</span>
            <h1>${adminTab==='stores'?'Controle das Lojas':adminTab==='approvals'?'Aprovações de Promoções':adminTab==='members'?'Associados':adminTab==='corporate'?'Planos e Contas Empresariais':adminTab==='bizAccounts'?'Acessos Business':adminTab==='leads'?'Leads de Empresas':adminTab==='feedback'?'Feedbacks Privados':adminTab==='newStore'?'Nova Loja':adminTab==='finance'?'Financeiro':adminTab==='referrals'?'Indicações':adminTab==='lgpd'?'LGPD e Auditoria':adminTab==='push'?'Push e Avisos':'Planos e Banner'}</h1>
          </div>
          <button type="button" class="pnBack pnMobileOnly" data-panel-logout="login-admin">Sair</button>
        </div>
        <div class="pnTabs pnMobileOnly">${tabsHtml}</div>
        ${body}
        <footer class="pnFooter">
          <span>© 2026 NovaesWeb · Novaes Connect</span>
          <span>Conectado</span>
        </footer>
      </div>
    </div>`
  }

  let bizRuleCheckedUid = ''
  function ensureRulesChecked(sess) {
    if (!sess?.supabaseUid || bizRuleCheckedUid === sess.supabaseUid) return
    if (hasAcceptedRules(sess.email)) { bizRuleCheckedUid = sess.supabaseUid; return }
    bizRuleCheckedUid = sess.supabaseUid
    if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.hasAcceptedPartnerRules) {
      supabaseAdapter.hasAcceptedPartnerRules(sess.supabaseUid, rulesVer())
        .then(accepted => {
          if (accepted) {
            markRulesAccepted(sess.email)
            if (main.matches('.business')) render()
          }
        })
        .catch(() => {})
    }
  }
  function renderCorporatePortal(sess, canSwitchToStore = false) {
    const comp = bizCorpData
    if (!comp) {
      return `<section class="pnCard"><h2>Painel Empresarial indisponível</h2><p>Não encontramos uma empresa contratante ativa vinculada a <strong>${escapeHTML(sess.email)}</strong>. Fale com o suporte da NovaesWeb.</p><button class="pnBack" data-panel-logout="login-business">Sair</button></section>`
    }
    const feats = comp.features || {}
    const canManageEmp = feats.can_manage_employees !== false
    const canBulkImport = feats.can_bulk_import !== false
    const canViewPlan = feats.can_view_plan !== false
    const maxSeats = Math.max(1, Number(comp.max_seats) || 1)
    const emps = Array.isArray(comp.employees) ? comp.employees : []
    const seatsUsed = Number(comp.seats_used ?? emps.length) || 0
    const activeCount = Number(comp.active_count ?? emps.filter(x => x.status === 'active').length) || 0
    const pendingCount = Number(comp.pending_count ?? emps.filter(x => x.status === 'pending').length) || 0
    const seatsLeft = Math.max(0, maxSeats - seatsUsed)
    const pct = Math.min(100, Math.round((seatsUsed / maxSeats) * 100))
    const isPerm = comp.current_period_end && (new Date(comp.current_period_end).getFullYear() - new Date().getFullYear() > 10)
    const endStr = isPerm ? 'Vitalício / Permanente' : comp.current_period_end ? new Date(comp.current_period_end).toLocaleDateString('pt-BR') : 'Ativo'
    const isExpired = comp.current_period_end ? new Date(comp.current_period_end) <= new Date() : false
    const isActive = comp.status === 'active' && !isExpired

    const corpNavGroups = [
      {
        label: 'Gestão',
        items: [
          ['overview', 'Visão Geral', 'grid', ''],
          ...(canManageEmp ? [['employees', 'Funcionários', 'users', `${seatsUsed}/${maxSeats}`]] : [])
        ]
      },
      ...(canViewPlan ? [{
        label: 'Conta',
        items: [['plan', 'Meu Plano', 'wallet', '']]
      }] : [])
    ]
    const navItems = corpNavGroups.flatMap(g => g.items)
    if (!navItems.some(([id]) => id === corpTab)) corpTab = 'overview'

    const groupedCorpNavHtml = corpNavGroups.map(g => `
      <div class="pnNavGroup">
        <span class="pnNavGroupLabel">${g.label}</span>
        ${g.items.map(([id, label, sym, badge]) =>
          `<button type="button" data-corp-tab="${id}" aria-pressed="${corpTab===id}">${icon(sym)}<span class="pnNavTxt">${label}</span>${badge?`<b class="pnNavCount">${badge}</b>`:''}</button>`
        ).join('')}
      </div>`).join('')
    const tabsHtml = navItems.map(([id, label, sym, badge]) =>
      `<button type="button" data-corp-tab="${id}" aria-pressed="${corpTab===id}">${icon(sym)}<span>${label}${badge?` (${badge})`:''}</span></button>`
    ).join('')

    const heroHtml = `<section class="cpHero">
      <div class="cpHeroTop">
        <div>
          <small style="letter-spacing:.08em;font-weight:800;opacity:.88">BENEFÍCIO CORPORATIVO NOMINAL · NOVAES CONNECT</small>
          <h2>${escapeHTML(comp.company_name)}</h2>
          <p>Responsável: ${escapeHTML(sess.email)} · Validade: <strong>${escapeHTML(endStr)}</strong></p>
        </div>
        <span class="cpHeroPill">${isActive ? '● Empresa Ativa' : '● Conta Pausada / Vencida'}</span>
      </div>
      <div class="cpSeatMeter">
        <div class="cpSeatMeterRow">
          <span>Vagas ocupadas: <strong>${seatsUsed} de ${maxSeats}</strong> (${activeCount} ativo${activeCount===1?'':'s'} · ${pendingCount} pendente${pendingCount===1?'':'s'})</span>
          <span>${seatsLeft > 0 ? `${seatsLeft} vaga${seatsLeft===1?'':'s'} livre${seatsLeft===1?'':'s'}` : 'Limite máximo atingido'}</span>
        </div>
        <div class="cpSeatTrack"><i class="cpSeatFill ${seatsLeft===0?'isFull':''}" style="width:${pct}%"></i></div>
      </div>
    </section>`

    let body = ''
    if (corpTab === 'overview') {
      body = `${heroHtml}
      <div class="pnStats">
        <div class="pnCard pnStatCard pnStatAccent"><small>Vagas ocupadas</small><strong>${seatsUsed} / ${maxSeats}</strong><span>${seatsLeft} livre${seatsLeft===1?'':'s'}</span></div>
        <div class="pnCard pnStatCard"><small>Ativos no app</small><strong class="pnGreen">${activeCount}</strong><span>CPF confirmado</span></div>
        <div class="pnCard pnStatCard"><small>Convites pendentes</small><strong class="${pendingCount?'pnWarn':''}">${pendingCount}</strong><span>aguardando 1º acesso</span></div>
        <div class="pnCard pnStatCard"><small>Validade</small><strong>${escapeHTML(endStr)}</strong><span>${comp.billing_mode==='employee_discount'?'convênio 20%':'empresa paga'}</span></div>
      </div>
      ${seatsLeft === 0 ? `<div class="cpLimitAlert">⚠️ Sua empresa atingiu o limite contratado de <strong>${maxSeats} funcionários</strong>. Para cadastrar novos colaboradores, desligue um colaborador inativo ou solicite à NovaesWeb o aumento do seu limite de vagas.</div>` : ''}
      <div class="pnSplit2" style="margin-top:16px">
        <section class="pnCard pnNoMargin">
          <div class="pnCardHead"><h2>Acesso Simples &amp; Antifraude por CPF</h2><span class="pnPill pnActive">Sem código · Empresa + CPF + E-mail</span></div>
          <ol class="pnOnboardList">
            <li>Cadastre cada colaborador com <strong>Nome completo, CPF e E-mail</strong>.</li>
            <li>O colaborador acessa <strong>novaes-connect.vercel.app/#ativar-empresa</strong>, escolhe sua empresa, informa CPF e e-mail e cria a senha — <strong>sem precisar de código!</strong></li>
            <li>Nos próximos acessos ele entra normal com e-mail e senha. Se você clicar em <strong>Desligar</strong>, o benefício é desconectado na hora e a vaga volta a ficar livre!</li>
          </ol>
          ${canManageEmp ? `<button type="button" class="pnBtn pnNoMargin" data-corp-tab="employees">+ Cadastrar funcionário por CPF (${seatsUsed}/${maxSeats})</button>` : ''}
        </section>
        <section class="pnCard pnNoMargin">
          <div class="pnCardHead"><h2>Resumo do RH</h2><span class="pnPill ${isActive?'pnActive':'pnPaused'}">${isActive?'Liberado':'Pausado'}</span></div>
          <p><strong>${seatsUsed}</strong> vagas ocupadas (${activeCount} colaboradores já ativos no clube e ${pendingCount} aguardando ativação do CPF) · <strong>${seatsLeft}</strong> vagas livres.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
            <button type="button" class="pnBtnGhost pnNoMargin" data-copy-kit="${escapeHTML(`Relatório RH ${comp.company_name}: ${seatsUsed}/${maxSeats} vagas ocupadas (${activeCount} ativos, ${pendingCount} pendentes) e ${seatsLeft} vagas livres.`)}">Copiar relatório do RH</button>
            ${canViewPlan ? `<button type="button" class="pnBtnGhost pnNoMargin" data-corp-tab="plan">Ver meu plano</button>` : ''}
          </div>
        </section>
      </div>`
    } else if (corpTab === 'employees' && canManageEmp) {
      const q = corpEmpSearch.trim().toLowerCase()
      const qDigits = q.replace(/\D/g, '')
      const filteredEmps = emps.filter(x => {
        if (corpEmpFilter === 'active' && x.status !== 'active') return false
        if (corpEmpFilter === 'pending' && x.status !== 'pending') return false
        if (!q) return true
        const hay = `${x.full_name||''} ${x.email||''} ${x.cpf||''} ${x.invite_code||''} ${x.department||''}`.toLowerCase()
        if (hay.includes(q)) return true
        if (qDigits.length >= 3 && String(x.cpf||'').replace(/\D/g, '').includes(qDigits)) return true
        return false
      })
      const locked = !isActive || seatsLeft <= 0
      const filterChips = [
        ['all', `Todos (${emps.length})`],
        ['active', `Ativos (${activeCount})`],
        ['pending', `Pendentes (${pendingCount})`]
      ].map(([id, lbl]) => `<button type="button" data-corp-emp-filter="${id}" aria-pressed="${corpEmpFilter===id}">${lbl}</button>`).join('')

      body = `${heroHtml}
      <div class="pnSplit2">
        <div>
          <form class="pnCard pnForm pnNoMargin" id="corpPortalAddEmpForm">
            <div class="pnCardHead">
              <h2>Cadastrar funcionário</h2>
              <span class="pnPill ${seatsLeft>0?'pnActive':'pnPaused'}">${seatsLeft>0?`${seatsLeft} vaga${seatsLeft===1?'':'s'} livre${seatsLeft===1?'':'s'}`:'Limite atingido'}</span>
            </div>
            ${!isActive ? `<div class="cpLimitAlert">Esta conta empresarial está pausada ou vencida. Regularize com a NovaesWeb para cadastrar colaboradores.</div>` : seatsLeft <= 0 ? `<div class="cpLimitAlert">Limite máximo de <strong>${maxSeats} funcionários</strong> atingido. Desligue um colaborador ao lado ou solicite aumento de vagas.</div>` : `<p>Informe os dados do colaborador. Será gerada uma <strong>credencial individual de uso único</strong> exclusiva para o CPF dele (ou liberação imediata se ele já tiver conta).</p>`}
            <label>Nome completo do funcionário *
              <input type="text" name="fullName" required minlength="3" placeholder="Ex.: Ana Paula Ribeiro" ${locked?'disabled':''}>
            </label>
            <div class="pnGrid2">
              <label>CPF do funcionário *
                <input type="text" name="cpf" id="corpEmpCpfInput" inputmode="numeric" maxlength="14" required placeholder="000.000.000-00" autocomplete="off" ${locked?'disabled':''}>
              </label>
              <label>WhatsApp com DDD (opcional)
                <input type="tel" name="phone" id="corpEmpPhoneInput" maxlength="15" placeholder="(51) 99999-9999" ${locked?'disabled':''}>
              </label>
            </div>
            <div class="pnGrid2">
              <label>E-mail do funcionário *
                <input type="email" name="email" required placeholder="colaborador@email.com" ${locked?'disabled':''}>
              </label>
              <label>Setor / Cargo (opcional)
                <input type="text" name="department" maxlength="50" placeholder="Ex.: Comercial, Caixa…" ${locked?'disabled':''}>
              </label>
            </div>
            <button type="submit" class="pnBtn pnBtnWide" ${locked?'disabled':''}>${seatsLeft<=0 ? `Limite de ${maxSeats} funcionários atingido` : 'Cadastrar e gerar acesso individual'}</button>
          </form>

          ${canBulkImport && !locked ? `<details class="pnCard pnBulkBox" style="margin-top:14px">
            <summary style="cursor:pointer;font-weight:800;color:#4f00a8">📋 Importar vários funcionários em lista (${seatsLeft} vaga${seatsLeft===1?'':'s'} ${seatsLeft===1?'disponível':'disponíveis'})</summary>
            <form class="pnForm" id="corpPortalBulkEmpForm" style="margin-top:12px">
              <p class="pnHint" style="margin:0">Cole <strong>1 funcionário por linha</strong> no formato: <code>Nome Completo; CPF; E-mail; WhatsApp (opcional)</code>. Aceita ponto e vírgula, vírgula ou colunas copiadas do Excel.</p>
              <textarea name="bulkLines" rows="5" required placeholder="Maria Oliveira; 123.456.789-09; maria@empresa.com; 51999998888&#10;Pedro Santos; 987.654.321-00; pedro@empresa.com"></textarea>
              <button type="submit" class="pnBtn pnBtnWide">Validar CPFs e importar lista</button>
            </form>
          </details>` : ''}
        </div>

        <section class="pnCard pnNoMargin">
          <div class="pnCardHead">
            <h2>Equipe (${emps.length}/${maxSeats})</h2>
            <button type="button" class="pnBtnGhost pnBtnXs pnNoMargin" data-corp-refresh>Atualizar</button>
          </div>
          ${emps.length ? `<div class="pnFilterBar" style="margin:4px 0 10px">${filterChips}</div>` : ''}
          ${emps.length > 2 ? `<input type="search" id="corpEmpSearchInput" value="${escapeHTML(corpEmpSearch)}" placeholder="Buscar por nome, CPF ou e-mail…" style="margin-bottom:10px">` : ''}
          ${filteredEmps.length ? `<div class="pnRefList">${filteredEmps.map(emp => {
            const isPend = emp.status === 'pending'
            const rawSince = isPend ? emp.created_at : (emp.activated_at || emp.created_at)
            const since = rawSince ? new Date(rawSince).toLocaleDateString('pt-BR') : ''
            const directMsg = `Olá ${emp.full_name || ''}! Seu benefício Novaes Connect pela empresa ${comp.company_name} já está liberado! Acesse https://novaes-connect.vercel.app/#ativar-empresa, escolha "${comp.company_name}", digite seu CPF e o e-mail ${emp.email} e crie sua senha (não precisa de código!).`
            const waUrl = isPend ? buildEmpWaUrl(emp.phone, directMsg) : ''
            return `<div class="pnRefRow cpEmpCard" style="flex-direction:column;align-items:stretch;gap:8px">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap">
                <div>
                  <strong>${escapeHTML(emp.full_name || emp.email)}</strong>
                  ${emp.department ? `<span class="pnChip" style="font-size:11px;padding:2px 8px;margin-left:5px">${escapeHTML(emp.department)}</span>` : ''}
                  <small style="display:block;margin-top:2px;color:#5d5172">${emp.cpf ? `CPF: <b>${escapeHTML(emp.cpf)}</b> · ` : ''}${escapeHTML(emp.email)}${since ? ` · ${isPend?'cadastrado':'ativo'} em ${since}` : ''}</small>
                </div>
                <span class="pnPill ${isPend?'pnLeadContact':'pnActive'}">${isPend ? '⏳ Aguardando 1º acesso' : '✓ Ativo no app'}</span>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">
                ${isPend ? `
                  <a class="pnWaBtn" style="padding:5px 11px;font-size:12px" href="${waUrl}" target="_blank" rel="noopener noreferrer">Avisar no WhatsApp</a>
                  <button type="button" class="pnBtnGhost pnNoMargin pnBtnXs" data-copy-text="${escapeHTML(directMsg)}">Copiar aviso</button>
                ` : ''}
                <button type="button" class="pnBtnDanger pnNoMargin pnBtnXs" data-corp-rm-emp="${escapeHTML(emp.member_id)}" data-corp-rm-name="${escapeHTML(emp.full_name||emp.email)}" data-corp-rm-cpf="${escapeHTML(emp.cpf||'')}">${isPend ? 'Cancelar vaga' : 'Desligar'}</button>
              </div>
            </div>`
          }).join('')}</div>` : `<p class="pnHint">${emps.length ? 'Nenhum colaborador encontrado para este filtro.' : 'Nenhum funcionário cadastrado ainda. Cadastre o primeiro com Nome, CPF e E-mail no formulário ao lado!'}</p>`}
        </section>
      </div>`
    } else if (corpTab === 'plan' && canViewPlan) {
      const corpCalc = calcCorpMonthly(comp)
      const waUpgrade = encodeURIComponent(`Olá! Sou responsável pela empresa *${comp.company_name}* no Novaes Connect (atualmente com limite de ${maxSeats} funcionários) e gostaria de ampliar nosso limite de vagas.`)
      body = `${heroHtml}
      <section class="cpPlanShowcase">
        <div class="pnCorpPlanTop">
          <span class="pnCorpSeatBadge">🏢 PLANO CORPORATIVO NOMINAL</span>
          <span class="pnPill ${isActive?'pnActive':'pnPaused'}">${isActive?'Ativo':'Pausado'}</span>
        </div>
        <h2 style="margin:10px 0 4px;font-size:24px;color:#1b1030">${escapeHTML(comp.company_name)} · Até ${maxSeats} Funcionários</h2>
        <p style="margin:0 0 12px;color:#5d5172">Validade do ciclo atual: <strong>${escapeHTML(endStr)}</strong> · Vagas ocupadas: <strong>${seatsUsed} de ${maxSeats}</strong> (${activeCount} ativos · ${pendingCount} pendentes)</p>
        <div class="pnAutoCalcBox" style="margin-bottom:14px">
          <span>📅 <strong>Fatura mensal automática:</strong> ${corpCalc.maxSeats} funcionário(s) × ${corpCalc.unitLabel}/mês</span>
          <strong>${corpCalc.totalLabel}<small>/mês</small></strong>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px">
          <button type="button" class="pnBtn pnBtnGreen pnNoMargin" data-open-partner-pay="corporate" data-pay-company-id="${escapeHTML(comp.id)}" data-pay-label="${escapeHTML(comp.company_name)}" data-pay-seats="${corpCalc.maxSeats}" data-pay-total="${escapeHTML(corpCalc.totalLabel)}">💳 Pagar fatura do mês (${corpCalc.totalLabel})</button>
        </div>
        <div style="margin:12px 0 14px">
          <h3 style="margin:0 0 8px;font-size:14px;color:#1b1030">Histórico de faturas mensais</h3>
          ${(() => {
            if (!corpPartnerInvoicesLoaded) setTimeout(() => loadPartnerInvoicesForCorp(comp.id), 40)
            return renderPartnerInvoicesHtml(corpPartnerInvoices)
          })()}
        </div>
        <ul class="pnCorpPlanPerks" style="font-size:14px;gap:9px;padding-top:14px">
          <li><strong>Proteção antifraude por CPF:</strong> cada vaga pertence nominalmente ao CPF cadastrado pelo RH</li>
          <li><strong>Credencial individual de uso único:</strong> nenhum código pode ser repassado a terceiros</li>
          <li>Carteirinha digital nominal e até 6 cupons por mês (1 por loja) em toda a rede Novaes Connect</li>
          <li>Desligamento em 1 clique com liberação imediata da vaga para novo contratado</li>
        </ul>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:18px">
          <a class="pnBtn pnNoMargin" href="https://wa.me/?text=${waUpgrade}" target="_blank" rel="noopener noreferrer">Solicitar aumento de limite de funcionários</a>
          <button type="button" class="pnBtnGhost pnNoMargin" data-corp-refresh>Sincronizar dados do plano</button>
        </div>
      </section>`
    }

    const titleMap = {
      overview: 'Painel do RH',
      employees: 'Funcionários por CPF',
      plan: 'Meu Plano Empresarial'
    }
    return `<div class="pnShell">
      <aside class="pnSide pnSideBiz">
        <div class="pnSideBrand"><img src="assets/logo-pin.png" alt=""><div><strong>Empresarial</strong><small>${escapeHTML(comp.company_name)}</small></div></div>
        <div class="pnSideNav" role="navigation" aria-label="Menu Empresarial">${groupedCorpNavHtml}</div>
        ${canSwitchToStore ? `<button type="button" class="cpModeSwitch" style="margin:8px 12px" data-switch-portal-mode="merchant">🏪 Ir para Minha Loja</button>` : ''}
        <button type="button" class="pnSideLogout" data-panel-logout="login-business">${icon('back')}<span>Sair</span></button>
      </aside>
      <div class="pnMain">
        <div class="pnHead">
          <div>
            <span class="pnEyebrow">PORTAL EMPRESARIAL · RH &amp; GESTÃO</span>
            <h1>${titleMap[corpTab] || 'Painel do RH'}</h1>
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            ${canSwitchToStore ? `<button type="button" class="cpModeSwitch" data-switch-portal-mode="merchant">🏪 Minha Loja</button>` : ''}
            <button type="button" class="pnBack pnMobileOnly" data-panel-logout="login-business">Sair</button>
          </div>
        </div>
        <div class="pnTabs pnMobileOnly">${tabsHtml}</div>
        ${body}
        <footer class="pnFooter">
          <span>© 2026 NovaesWeb · Novaes Connect Empresarial</span>
          <span>Limite ativo: ${seatsUsed}/${maxSeats} funcionários</span>
        </footer>
      </div>
    </div>`
  }

  function business() {
    const sess = getSession()
    if (!sess || sess.role !== 'business') return roleLogin('business')
    const companies = platformConfig.getCompanies()
    const hasLinkedStore = Boolean(sess.store && companies.some(c => c.name === sess.store))
    if (sess.supabaseUid && bizCorpCheckedUid !== sess.supabaseUid && (sess.accountType === 'corporate' || sess.accountType === 'both' || !hasLinkedStore)) {
      loadBizCorporateDashboard(sess)
      return '<section class="pnCard"><h2>Carregando seu painel…</h2><p>Sincronizando os dados da sua empresa no Novaes Connect.</p></section>'
    }
    const wantsCorp = Boolean(bizCorpData) && (sess.accountType === 'corporate' || !hasLinkedStore || bizPortalMode === 'corporate')
    if (wantsCorp) return renderCorporatePortal(sess, hasLinkedStore)
    if (sess.supabaseUid && !hasLinkedStore) {
      return '<section class="pnCard"><h2>Conta sem loja ou empresa vinculada</h2><p>Verifique o vínculo do seu acesso com a NovaesWeb.</p><button class="pnBack" data-panel-logout="login-business">Sair</button></section>'
    }
    if (sess.store && companies.some(c => c.name === sess.store)) bizStore = sess.store
    if (!bizStore || !companies.some(c => c.name === bizStore)) bizStore = companies[0]?.name || ''
    if (!hasAcceptedRules(sess.email)) {
      ensureRulesChecked(sess)
      const rulesHtml = typeof legalDocs !== 'undefined' ? legalDocs.partnerRulesHtml : ''
      return `<div class="pnPartnerPage legalPage">
        <div class="pnHead">
          <div>
            <span class="pnEyebrow">ACEITE OBRIGATÓRIO · BUSINESS</span>
            <h1>Regras da Parceria</h1>
          </div>
          <button type="button" class="pnBack" data-panel-logout="login-business">Sair</button>
        </div>
        <section class="pnCard">${rulesHtml}</section>
        <form class="pnCard pnForm" id="acceptPartnerRulesForm">
          <label class="acCheck"><input type="checkbox" required name="agree"> Li e aceito as <strong>Regras da Parceria e do Cardápio</strong> no Novaes Connect (v${rulesVer()}).</label>
          <button type="submit" class="pnBtn pnBtnWide">Concordar e acessar minha loja</button>
        </form>
      </div>`
    }
    const store = companies.find(c => c.name === bizStore)
    const storeDeals = offers.filter(o => o.name === bizStore)
    const activeDeals = storeDeals.filter(d => d.active !== false)
    const onboardHtml = `<section class="pnCard pnOnboardCard">
      <h2>Primeiros passos da loja</h2>
      <ol class="pnOnboardList">
        <li class="isDone">Acesso da loja liberado</li>
        <li class="isDone">Regras da parceria aceitas</li>
        <li class="${activeDeals.length?'isDone':''}">${activeDeals.length?'Oferta publicada':'Publique a primeira oferta'}</li>
        <li>No caixa, abra <strong>Validar cupom</strong> e digite os 6 dígitos do cliente</li>
      </ol>
      ${activeDeals.length?'':`<button type="button" class="pnBtn pnNoMargin" data-biz-tab="new">Criar primeira promoção</button>`}
    </section>`
    if (store && !bizSubmissionsLoaded && !bizSubmissionsLoading && typeof supabaseAdapter !== 'undefined' && supabaseAdapter.getAuthSession?.()) {
      setTimeout(() => loadBizModerationAndVip(store.name, false), 40)
    }
    const bizPendingCnt = bizSubmissions.filter(s => s.status === 'pending' || s.status === 'changes_requested').length
    const bizChangesCnt = bizSubmissions.filter(s => s.status === 'changes_requested').length
    const bizVipOn = !!bizStoreSetting?.client_club_enabled
    const bizVipMax = Number(bizStoreSetting?.client_club_seats || 0)
    const bizNavGroups = [
      {
        label: 'Minha Loja',
        items: [
          ['offers', 'Promoções', 'tag', bizChangesCnt ? `${bizChangesCnt}!` : storeDeals.length],
          ['new', 'Nova promoção', 'gift', ''],
          ['vipClients', 'Meus clientes', 'users', bizVipOn ? `${bizVipClients.length}/${bizVipMax}` : '🔒'],
          ['showcase', 'Vitrine', 'home', '']
        ]
      },
      {
        label: 'Operação',
        items: [
          ['validate', 'Validar cupom', 'qr', ''],
          ['metrics', 'Resultados', 'wallet', '']
        ]
      },
      {
        label: 'Suporte',
        items: [
          ['feedback', 'Sugestões', 'heart', ''],
          ['rules', 'Regras', 'tag', '']
        ]
      }
    ]
    const groupedBizNavHtml = bizNavGroups.map(g => `
      <div class="pnNavGroup">
        <span class="pnNavGroupLabel">${g.label}</span>
        ${g.items.map(([id, label, sym, badge]) =>
          `<button type="button" data-biz-tab="${id}" aria-pressed="${bizTab===id}">${icon(sym)}<span class="pnNavTxt">${label}</span>${badge!==''&&badge!==undefined?`<b class="pnNavCount">${badge}</b>`:''}</button>`
        ).join('')}
      </div>`).join('')
    const tabsHtml = bizNavGroups.flatMap(g => g.items).map(([id, label, sym, badge]) =>
      `<button type="button" data-biz-tab="${id}" aria-pressed="${bizTab===id}">${icon(sym)}<span>${label}${badge!==''&&badge!==undefined?` (${badge})`:''}</span></button>`).join('')

    let body = ''
    if (bizTab==='showcase' && store){
      const preview=platformConfig.state.shopPreviews?.[store.name]||{}
      body=`<form id="bizShowcase" class="pnCard pnForm">
        <h2>Vitrine de ${escapeHTML(store.name)}</h2>
        <p>Prévia neste navegador. A publicação de links e campanhas depende de revisão da NovaesWeb.</p>
        <label>Apresentação<textarea maxlength="320" name="about">${escapeHTML(preview.about||store.description||'')}</textarea></label>
        <label>Cor da marca<input type="color" name="accent" value="${escapeHTML(preview.accent||'#7900ff')}"></label>
        ${[['website','Site oficial'],['menu','Cardápio digital'],['orders','Loja ou sistema de pedidos NovaesWeb']].map(([key,label])=>`<label>${label}<input type="url" name="${key}" placeholder="https://" value="${escapeHTML(preview[key]||'')}"></label>`).join('')}
        <small>Links HTTPS opcionais. Pedidos e pagamentos continuam no site de destino.</small>
        <label class="acCheck"><input type="checkbox" name="sponsored" ${preview.sponsored?'checked':''}> Simular destaque patrocinado sem cobrança</label>
        <button class="pnBtn">Salvar e visualizar prévia</button></form>`
    } else if (bizTab === 'offers' && store) {
      const reviewBanner = bizStoreSetting?.auto_approve
        ? `<div class="pnHint pnHintGreen">✓ <strong>Publicação direta ativa:</strong> suas promoções e alterações são publicadas diretamente no app.</div>`
        : `<div class="pnHint">🛡️ <strong>Revisão ativa:</strong> ao criar ou editar uma promoção, ela vai para análise da NovaesWeb e entra no ar assim que aprovada.</div>`
      const subsHtml = bizSubmissions.length ? `<section class="pnCard">
        <div class="pnCardHead">
          <h2>Enviadas para revisão (${bizSubmissions.length})</h2>
          <button type="button" class="pnBtnGhost pnNoMargin pnBtnXs" data-biz-refresh-subs>Atualizar</button>
        </div>
        <div class="pnApvList">${bizSubmissions.slice(0, 12).map(sub => {
          const p = sub.payload || {}
          const meta = approvalStatusMeta(sub.status)
          const needsFix = sub.status === 'changes_requested' || sub.status === 'rejected'
          return `<article class="pnApvCard is-${escapeHTML(sub.status)}">
            <div class="pnApvHead">
              <div class="pnGrow">
                <div class="pnApvBadges">
                  <span class="pnPill ${meta.cls}">${meta.icon} ${meta.label}</span>
                  <span class="pnChip">${sub.action_type==='edit'?'Alteração':'Nova promoção'}</span>
                </div>
                <h3><strong>${Number(p.discount||0)}% OFF</strong> · ${escapeHTML(p.terms||'')}</h3>
                <small>Atualizado em ${new Date(sub.updated_at||sub.created_at).toLocaleString('pt-BR', { dateStyle:'short', timeStyle:'short' })}</small>
              </div>
              ${needsFix ? `<button type="button" class="pnBtn pnNoMargin pnBtnXs" data-biz-resubmit="${escapeHTML(sub.id)}">Corrigir e reenviar</button>` : ''}
            </div>
            ${(sub.admin_feedback || (Array.isArray(sub.feedback_tags)&&sub.feedback_tags.length)) ? `<div class="pnApvFeedback">
              <strong>Retorno da NovaesWeb:</strong>
              ${Array.isArray(sub.feedback_tags)&&sub.feedback_tags.length?`<div class="pnChips" style="margin:6px 0">${sub.feedback_tags.map(t=>`<span class="pnChip">${escapeHTML(t)}</span>`).join('')}</div>`:''}
              ${sub.admin_feedback?`<p>${escapeHTML(sub.admin_feedback)}</p>`:''}
            </div>`:''}
          </article>`
        }).join('')}</div>
      </section>` : ''
      body = reviewBanner + subsHtml + `<section class="pnCard pnHeroStore">
        <div class="pnThumb pnThumbXl">${thumb(store.photo)}</div>
        <div class="pnGrow">
          <h2>${escapeHTML(store.name)}</h2>
          <p>${escapeHTML(store.category)} · ${escapeHTML(store.neighborhood)}</p>
          <div class="pnImgControl pnCompactImg">
            <label>Foto principal<select data-biz-store-photo="${escapeHTML(store.name)}">${assetOptions(platformConfig.state.businessPhotos[store.name] || store.photo)}</select></label>
            <label class="pnUploadBtn">Enviar foto<input type="file" accept="image/*" data-upload-biz-store="${escapeHTML(store.name)}"></label>
          </div>
          <div class="pnOccEditor">
            <small>Ideal para (mostrado aos clientes na Home):</small>
            <div class="pnCatChips">
              ${occasionOptions.map(([k,lbl]) => `<button type="button" class="pnCatChip" data-toggle-store-occ="${escapeHTML(store.name)}" data-occ-key="${k}" aria-pressed="${(store.occasions||[]).includes(k)}">${lbl}</button>`).join('')}
            </div>
          </div>
        </div>
      </section>` +
      storeDeals.map(d => {
        const isOn = d.active !== false
        return `<form class="pnCard pnForm ${isOn?'':'pnDealOff'}" data-biz-edit="${d.id}">
          <div class="pnDealHead">
            <div class="pnThumb">${thumb(d.photo)}</div>
            <div class="pnGrow">
              <span class="pnPill ${isOn?'pnActive':'pnPaused'}">${isOn?'Ativa no app':'Desativada'}</span>
              <h3>${d.discount}% OFF · ${escapeHTML(d.terms)}</h3>
              <label class="pnUploadBtn">Trocar imagem<input type="file" accept="image/*" data-upload-offer="${d.id}"></label>
            </div>
            <button type="button" class="pnBtnToggle ${isOn?'isOff':'isOn'}" data-toggle-offer="${d.id}">${isOn?'Desativar':'Ativar'}</button>
          </div>
          <div class="pnGrid2">
            <label>Desconto (%)<input type="number" name="discount" min="1" max="90" value="${d.discount}" required></label>
            <label>Compra mínima (R$)<input type="number" name="min" min="0" step="0.01" value="${d.min || 0}"></label>
          </div>
          <label>Texto do benefício<input type="text" name="terms" value="${escapeHTML(d.terms)}" required></label>
          <label>Produtos participantes<input type="text" name="products" value="${escapeHTML(d.products)}"></label>
          <label>Regras<textarea name="rule" rows="2">${escapeHTML(d.rule)}</textarea></label>
          <div class="pnGrid2">
            <label>Limite por cliente<select name="usageLimit">${limitOptions.map(([k,lbl]) => `<option value="${k}" ${inferLimitCode(d)===k?'selected':''}>${lbl}</option>`).join('')}</select></label>
            <label>Horário do cupom (opcional)
              <div class="pnHourRange">
                <input type="time" name="allowedStart" value="${escapeHTML(d.allowedStart??d.promoStart??'')}">
                <span>até</span>
                <input type="time" name="allowedEnd" value="${escapeHTML(d.allowedEnd??d.promoEnd??'')}">
              </div>
            </label>
          </div>
          <label>Dias permitidos (deixe todos marcados para todos os dias)</label>
          <div class="pnCatChips">
            ${weekDays.map(day => {
              const curDays = Array.isArray(d.allowedDays) && d.allowedDays.length ? d.allowedDays : weekDays
              return `<button type="button" class="pnCatChip" data-edit-day="${d.id}" data-day="${day}" aria-pressed="${curDays.includes(day)}">${day}</button>`
            }).join('')}
          </div>
          <label class="acCheck"><input type="checkbox" name="allowGroup" ${d.allowGroup===false?'':'checked'}> Permitir em grupo na mesa (cada pessoa mostra seu próprio QR Code)</label>
          <label class="acCheck"><input type="checkbox" name="first" ${d.first?'checked':''}> Válido apenas na primeira compra</label>
          <button class="pnBtn" type="submit">${bizStoreSetting?.auto_approve?'Salvar alterações':'Enviar alteração para aprovação'}</button>
        </form>`
      }).join('')
    } else if (bizTab === 'new' && store) {
      const resub = bizResubmitSubId ? bizSubmissions.find(s => s.id === bizResubmitSubId) : null
      const rp = resub?.payload || {}
      body = `<form class="pnCard pnForm" id="bizNewOffer">
        ${resub ? `<div class="pnApvFeedback" style="margin-bottom:14px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <strong>✏️ Corrigindo promoção para reenvio</strong>
            <button type="button" class="pnBtnGhost pnBtnXs pnNoMargin" data-biz-cancel-resubmit>Cancelar edição</button>
          </div>
          ${Array.isArray(resub.feedback_tags)&&resub.feedback_tags.length?`<div class="pnChips" style="margin:6px 0">${resub.feedback_tags.map(t=>`<span class="pnChip">${escapeHTML(t)}</span>`).join('')}</div>`:''}
          ${resub.admin_feedback?`<p>${escapeHTML(resub.admin_feedback)}</p>`:''}
        </div>` : ''}
        <h2>${resub ? 'Corrigir e reenviar promoção' : `Nova promoção em ${escapeHTML(store.name)}`}</h2>
        <div class="pnGrid2">
          <label>Desconto (%)<input type="number" name="discount" min="1" max="90" value="${Number(rp.discount||20)}" required></label>
          <label>Compra mínima (R$)<input type="number" name="min" min="0" step="0.01" value="${Number(rp.min||0)}"></label>
        </div>
        <label>Texto do benefício<input type="text" name="terms" value="${escapeHTML(rp.terms||'')}" placeholder="Ex.: no combo família" required></label>
        <label>Produtos participantes<input type="text" name="products" value="${escapeHTML(rp.products||'')}" placeholder="Ex.: Pizzas grandes e bebida"></label>
        <label>Regras<textarea name="rule" rows="2" placeholder="Ex.: Válido de terça a quinta.">${escapeHTML(rp.rule||'')}</textarea></label>
        <div class="pnGrid2">
          <label>Limite por cliente<select name="usageLimit">${limitOptions.map(([k,lbl]) => `<option value="${k}" ${(rp.usageLimit||'once')===k?'selected':''}>${lbl}</option>`).join('')}</select></label>
          <label>Horário do cupom (opcional)
            <div class="pnHourRange">
              <input type="time" name="allowedStart" value="${escapeHTML(rp.allowedStart||'')}">
              <span>até</span>
              <input type="time" name="allowedEnd" value="${escapeHTML(rp.allowedEnd||'')}">
            </div>
          </label>
        </div>
        <label>Dias permitidos</label>
        <div class="pnCatChips">
          ${weekDays.map(day => `<button type="button" class="pnCatChip" data-new-day="${day}" aria-pressed="${newOfferDays.includes(day)}">${day}</button>`).join('')}
        </div>
        <label class="acCheck"><input type="checkbox" name="allowGroup" ${rp.allowGroup===false?'':'checked'}> Permitir em grupo na mesa (cada pessoa mostra seu próprio QR Code)</label>
        <div class="pnImgRowInline">
          <label>Imagem<select name="photo">${assetOptions(rp.photo || store.photo)}</select></label>
          <label class="pnUploadBtn">Enviar foto<input type="file" accept="image/*" id="bizNewPhotoFile"></label>
        </div>
        <label class="acCheck"><input type="checkbox" name="first" ${rp.first?'checked':''}> Apenas na primeira compra</label>
        <button class="pnBtn" type="submit">${bizStoreSetting?.auto_approve ? 'Publicar promoção agora' : (resub ? 'Reenviar para aprovação' : 'Enviar para aprovação')}</button>
      </form>`
    } else if (bizTab === 'vipClients' && store) {
      const vp = partnerVipPlans[0] || {
        code: 'vip-30',
        name: 'Plano Clientes VIP · Até 30 clientes',
        price_cents: 7990,
        included_seats: 30,
        description: 'Presenteie seus melhores clientes com acesso ao clube Novaes Connect usando CPF validado e código único individual.',
        features: [
          'Até 30 clientes VIP ativos ao mesmo tempo',
          'Cadastro nominal com validação real de CPF',
          'Credencial individual de uso único (VIP-XXXXXX) por cliente',
          'Troca e desligamento em 1 clique com liberação imediata da vaga'
        ],
        visible_to_merchants: true
      }
      if (!bizVipOn) {
        const waMsg = encodeURIComponent(`Olá! Sou da loja *${store.name}* no Novaes Connect Business e gostaria de ativar o módulo *Meus Clientes VIP* (${vp.name}).`)
        body = `<section class="pnVipLockedCard">
          <div class="pnVipLockBadge">🔒 MÓDULO BLOQUEADO · SOB LIBERAÇÃO</div>
          <h2>Ofereça o clube Novaes Connect aos seus melhores clientes!</h2>
          <p>${escapeHTML(vp.description)}</p>
          ${vp.visible_to_merchants !== false ? `<div class="pnVipPlanBox">
            <div class="pnVipPlanHead">
              <div>
                <strong>${escapeHTML(vp.name)}</strong>
                <small>Até ${Number(vp.included_seats||30)} clientes VIP simultâneos</small>
              </div>
              <div class="pnVipPrice">${money((vp.price_cents||0)/100)}<span>/mês</span></div>
            </div>
            <ul class="pnCorpPlanPerks">
              ${(Array.isArray(vp.features)?vp.features:[]).map(f => `<li>${escapeHTML(f)}</li>`).join('')}
            </ul>
          </div>` : ''}
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:16px">
            <a class="pnBtn pnBtnGreen pnNoMargin" href="https://wa.me/?text=${waMsg}" target="_blank" rel="noopener noreferrer">Solicitar ativação com a NovaesWeb</a>
            <button type="button" class="pnBtnGhost pnNoMargin" data-biz-refresh-subs>Verificar se já foi liberado</button>
          </div>
          <small class="pnHint" style="display:block;margin-top:14px;margin-bottom:0">Assim que a NovaesWeb liberar este módulo para <strong>${escapeHTML(store.name)}</strong>, você poderá cadastrar seus clientes com CPF e código individual aqui mesmo.</small>
        </section>`
      } else {
        const used = bizVipClients.length
        const pct = bizVipMax > 0 ? Math.min(100, Math.round((used / bizVipMax) * 100)) : 100
        const vipCalc = calcVipMonthly(bizVipMax, vp)
        body = `<div class="pnStats">
          <div class="pnCard pnStatCard"><small>Clientes VIP ativos/pendentes</small><strong class="pnGreen">${used} / ${bizVipMax}</strong></div>
          <div class="pnCard pnStatCard"><small>Vagas livres</small><strong>${Math.max(0, bizVipMax - used)}</strong></div>
          <div class="pnCard pnStatCard"><small>Mensalidade automática</small><strong class="pnGreen">${vipCalc.totalLabel}</strong><span>${bizVipMax} × ${vipCalc.unitLabel}/mês</span></div>
        </div>
        <div class="pnAutoCalcBox" style="margin-bottom:12px">
          <span>📅 <strong>Ciclo mensal do plano:</strong> ${bizVipMax} vagas liberadas × ${vipCalc.unitLabel} por vaga</span>
          <strong>${vipCalc.totalLabel}<small>/mês</small></strong>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
          <button type="button" class="pnBtn pnBtnGreen pnNoMargin" data-open-partner-pay="store_vip" data-pay-store="${escapeHTML(store.name)}" data-pay-label="${escapeHTML(store.name)} · Meus Clientes VIP" data-pay-seats="${bizVipMax}" data-pay-total="${escapeHTML(vipCalc.totalLabel)}">💳 Pagar fatura do mês (${vipCalc.totalLabel})</button>
          ${bizStoreSetting?.vip_paid_until ? `<span class="pnPill pnActive">✓ Pago até ${new Date(bizStoreSetting.vip_paid_until).toLocaleDateString('pt-BR')}</span>` : `<span class="pnPill pnLeadNew">Aguardando pagamento mensal</span>`}
        </div>
        <div class="pnCard" style="margin-bottom:12px">
          <div class="pnCardHead"><h3 style="margin:0;font-size:15px">Histórico de faturas mensais</h3></div>
          ${(() => {
            if (!bizPartnerInvoicesLoaded) setTimeout(() => loadPartnerInvoicesForBiz(store.name), 40)
            return renderPartnerInvoicesHtml(bizPartnerInvoices)
          })()}
        </div>
        <div class="pnSeatBar" style="margin-bottom:14px"><i style="width:${pct}%"></i></div>
        <div class="pnSplit2">
          <form class="pnCard pnForm pnNoMargin" id="bizAddVipForm">
            <div class="pnCardHead"><h2>Cadastrar cliente VIP</h2><span class="pnPill pnActive">CPF validado</span></div>
            <p class="pnHint">O cliente recebe uma credencial única (<code>VIP-XXXXXX</code>). Se o e-mail já tiver conta no app, a vaga ativa automaticamente.</p>
            <label>Nome completo *<input type="text" name="full_name" required minlength="3" placeholder="Ex.: Maria Oliveira"></label>
            <div class="pnGrid2">
              <label>CPF *<input type="text" name="cpf" required maxlength="14" data-cpf-mask placeholder="000.000.000-00"></label>
              <label>WhatsApp<input type="tel" name="phone" maxlength="20" placeholder="(51) 99999-9999"></label>
            </div>
            <label>E-mail do cliente *<input type="email" name="email" required placeholder="cliente@email.com"></label>
            <label>Observação (opcional)<input type="text" name="note" maxlength="100" placeholder="Ex.: Cliente fiel desde 2024"></label>
            <button type="submit" class="pnBtn pnBtnGreen" ${used>=bizVipMax?'disabled':''}>${used>=bizVipMax?'Limite de vagas atingido':'Gerar vaga VIP nominal'}</button>
          </form>
          <section class="pnCard pnNoMargin">
            <div class="pnCardHead">
              <h2>Lista de Clientes VIP (${used})</h2>
              <button type="button" class="pnBtnGhost pnBtnXs pnNoMargin" data-biz-refresh-subs>Atualizar</button>
            </div>
            ${bizVipClients.length ? `<div class="pnVipList">${bizVipClients.map(c => {
              const isAct = c.status === 'active'
              const masked = String(c.cpf||'').length===11 ? `***.${c.cpf.slice(3,6)}.${c.cpf.slice(6,9)}-**` : ''
              return `<div class="pnVipRow">
                <div class="pnGrow">
                  <strong>${escapeHTML(c.full_name)}</strong>
                  <span class="pnPill ${isAct?'pnActive':'pnLeadContact'}" style="margin-left:6px">${isAct?'✓ Ativo':`⏳ ${escapeHTML(c.invite_code)}`}</span>
                  <small>${masked ? `CPF: ${masked} · ` : ''}${escapeHTML(c.email)}${c.note?` · ${escapeHTML(c.note)}`:''}</small>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  ${!isAct ? `<button type="button" class="pnBtnGhost pnBtnXs pnNoMargin" data-copy-text="${escapeHTML(c.invite_code)}">Copiar código</button>` : ''}
                  <button type="button" class="pnBtnDanger pnBtnXs pnNoMargin" data-biz-rm-vip="${escapeHTML(c.id)}" data-vip-name="${escapeHTML(c.full_name)}">Remover</button>
                </div>
              </div>`
            }).join('')}</div>` : `<p class="pnHint">Nenhum cliente VIP cadastrado ainda. Use o formulário ao lado para adicionar o primeiro!</p>`}
          </section>
        </div>`
      }
    } else if (bizTab === 'metrics' && store) {
      if(metricsOwner!==bizStore+'|'+sess.email){bizMetricsLoaded=false;bizMetricsItems=[]}
      const since=Date.now()-metricsDays*86400000
      const rows=bizMetricsItems.filter(row=>row.store_name===bizStore&&(!metricsDays||Date.parse(row.created_at)>=since))
      const ids=rows.map(r=>r.member_id||r.user_id)
      const known=ids.length&&ids.every(Boolean)
      const counts=new Map()
      for(const id of ids)counts.set(id,(counts.get(id)||0)+1)
      const returning=[...counts.values()].filter(n=>n>1).length
      const totalUses = rows.length
      const grossCents = rows.reduce((s, r) => s + (r.original_cents || 0), 0)
      const discCents = rows.reduce((s, r) => s + (r.discount_cents || 0), 0)
      const netCents = rows.reduce((s, r) => s + (r.final_cents || 0), 0)
      body = `<section class="pnCard pnForm"><h2>Clientes e vendas</h2>
        <label>Período<select id="bizDays">${[7,30,90,0].map(n=>`<option value="${n}" ${n===metricsDays?'selected':''}>${n?'Últimos '+n+' dias':'Todo o histórico'}</option>`).join('')}</select></label>
        <p>${known?`${counts.size} clientes únicos · ${returning} com mais de uma compra no período.`:'Clientes únicos e recorrentes indisponíveis sem identificação nas validações.'}</p>
        <p>Ticket médio após descontos · ${totalUses?money(netCents/totalUses/100):'—'}</p></section>
        <div class="pnStats">
        <div class="pnCard pnStatCard"><small>Cupons validados</small><strong>${totalUses}</strong></div>
        <div class="pnCard pnStatCard"><small>Vendas brutas</small><strong>${money(grossCents/100)}</strong></div>
        <div class="pnCard pnStatCard"><small>Descontos concedidos</small><strong>${money(discCents/100)}</strong></div>
        <div class="pnCard pnStatCard"><small>Valor final recebido</small><strong class="pnGreen">${money(netCents/100)}</strong></div>
      </div>
      <section class="pnCard">
        <div class="pnCardHead">
          <h2>Compras validadas (${totalUses})</h2>
          <button type="button" class="pnBtnGhost pnNoMargin" data-refresh-biz-metrics>${bizMetricsLoaded?'Atualizar':'Carregar dados'}</button>
        </div>
        <p class="pnHint">Todo o faturamento das vendas na loja pertence <strong>100% à sua empresa</strong>.</p>
        <p><strong>Relatório do período:</strong> ${totalUses} cupons · ${counts.size || 0} clientes · ${money(netCents/100)} recebidos na loja.</p>
        <button type="button" class="pnBtnGhost" data-copy-kit="${escapeHTML(`Relatório ${bizStore}: ${totalUses} cupons, ${money(netCents/100)} recebidos.`)}">Copiar relatório mensal</button>
        ${rows.length ? `<div class="pnRefList">${rows.map(r => `<div class="pnRefRow">
          <div class="pnGrow">
            <strong>${escapeHTML(r.offer_title)}</strong>
            <small>${new Date(r.created_at).toLocaleString('pt-BR')}${r.used_free_coupon?' · 1º cupom grátis':''}</small>
          </div>
          <div style="text-align:right;font-size:13px">
            <b>${money((r.final_cents||0)/100)}</b><br>
            <small>Original ${money((r.original_cents||0)/100)} (−${money((r.discount_cents||0)/100)})</small>
          </div>
        </div>`).join('')}</div>` : `<p class="pnHint">${bizMetricsLoaded?'Nenhum cupom validado ainda nesta loja.':'Clique em "Carregar dados" para consultar suas vendas validadas.'}</p>`}
      </section>`
    } else if (bizTab === 'feedback' && store) {
      const fbLabels = { new:'Enviado', reviewing:'Em análise', done:'Implementado' }
      const fbClasses = { new:'pnLeadNew', reviewing:'pnLeadContact', done:'pnActive' }
      const mine = platformConfig.state.feedbacks.filter(f => f.storeName === store.name)
      body = `<div class="pnSplit2">
        <form class="pnCard pnForm pnNoMargin" id="bizFeedbackForm">
          <div class="pnCardHead"><h2>Enviar sugestão privada</h2><span class="pnPill pnActive">Só a NovaesWeb vê</span></div>
          <p>Conta pra gente o que pode ficar melhor no site ou no painel da sua loja. Seu comentário <strong>não aparece publicamente</strong>.</p>
          <label>Assunto
            <select name="topic">
              <option>Sugestão de melhoria</option>
              <option>Nova função</option>
              <option>Dúvida / Ajuda</option>
              <option>Problema no painel</option>
            </select>
          </label>
          <label>Como está sua experiência? (${fbRating}/5)</label>
          <div class="pnStars" role="group" aria-label="Avaliação">
            ${[1,2,3,4,5].map(n => `<button type="button" data-fb-rate="${n}" aria-pressed="${n<=fbRating}">${n<=fbRating?'★':'☆'}</button>`).join('')}
          </div>
          <label>Seu comentário ou ideia *
            <textarea name="message" rows="4" required minlength="4" placeholder="Ex.: Seria legal poder programar promoções só para dias da semana..."></textarea>
          </label>
          <button type="submit" class="pnBtn pnBtnWide">Enviar para a NovaesWeb</button>
        </form>
        <section class="pnCard pnNoMargin">
          <h2>Meus envios (${mine.length})</h2>
          ${mine.length ? mine.map(f => `<div class="pnFbMine">
            <div class="pnLeadTitleRow">
              <span class="pnPill ${fbClasses[f.status]||'pnActive'}">${fbLabels[f.status]||f.status}</span>
              <small>${escapeHTML(f.topic)} · ${'★'.repeat(f.rating||5)}</small>
            </div>
            <p>${escapeHTML(f.message)}</p>
            ${f.adminReply?`<div class="pnFbReplyBox"><b>Resposta NovaesWeb:</b> ${escapeHTML(f.adminReply)}</div>`:''}
          </div>`).join('') : '<p>Você ainda não enviou nenhuma sugestão.</p>'}
        </section>
      </div>`
    } else if (bizTab === 'rules') {
      const rulesHtml = typeof legalDocs !== 'undefined' ? legalDocs.partnerRulesHtml : ''
      body = `<section class="pnCard">
        <div class="pnCardHead"><h2>Regras da Parceria e do Cardápio</h2><span class="pnPill pnActive">✓ Aceito (v${rulesVer()})</span></div>
        ${rulesHtml}
      </section>`
    } else if (bizTab === 'validate' && store) {
      const previewBlock = bizPreviewToken ? `<div class="pnCard" style="margin-top:14px;background:#f8f4ff;border-color:#d8c4fa">
        <div class="pnCardHead">
          <strong>${escapeHTML(bizPreviewToken.member_first_name || 'Associado')} · ${bizPreviewToken.discount_pct}% OFF</strong>
          <span class="pnPill pnActive">${bizPreviewToken.used_free_coupon?'1º cupom grátis':'Cupom válido'}</span>
        </div>
        <p style="margin:6px 0">${escapeHTML(bizPreviewToken.store_name)} — ${escapeHTML(bizPreviewToken.offer_title)}</p>
        <form class="pnForm" id="bizConfirmRedeemForm" style="margin-top:10px">
          <label>Valor original da compra (R$) *
            <input type="number" name="amount" id="bizRedeemAmount" min="0.01" step="0.01" placeholder="Ex.: 100.00" required autofocus>
          </label>
          <p id="bizLiveCalc" class="pnHint">Digite o valor da compra para calcular desconto e valor final.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button class="pnBtn pnNoMargin" type="submit">Confirmar utilização</button>
            <button class="pnBtnGhost pnNoMargin" type="button" data-biz-cancel-preview>Cancelar</button>
          </div>
        </form>
      </div>` : ''
      const receiptBlock = bizLastReceipt ? `<div class="pnResult" style="margin-top:14px">
        <strong class="pnGreen">✅ Cupom validado e registrado!</strong>
        <p><b>${escapeHTML(bizLastReceipt.member_first_name)}</b> · ${escapeHTML(bizLastReceipt.offer_title)}</p>
        <p>Original: <b>${money(bizLastReceipt.original_cents/100)}</b> · Desconto (${bizLastReceipt.discount_pct}%): <b class="pnGreen">−${money(bizLastReceipt.discount_cents/100)}</b> · Final: <b>${money(bizLastReceipt.final_cents/100)}</b></p>
        <small>O QR Code foi invalidado no servidor e a economia do cliente já foi atualizada.</small>
      </div>` : ''
      body = `<section class="pnCard">
        <div class="pnCardHead"><h2>Validar cliente</h2><span class="pnPill pnActive">Tempo real</span></div>
        <p>Digite os <strong>6 dígitos</strong> exibidos na tela do cliente (ou escaneie com leitor compatível).</p>
        <form class="pnInlineAdd" id="bizValidateForm">
          <input type="text" name="code" placeholder="Ex.: 482 915" maxlength="12" inputmode="numeric" required style="font-size:18px;font-weight:800;letter-spacing:.12em">
          <button class="pnBtn pnNoMargin" type="submit">Verificar código</button>
        </form>
        ${previewBlock}
        ${receiptBlock}
      </section>`
    }

    return `<div class="pnShell">
      <aside class="pnSide pnSideBiz">
        <div class="pnSideBrand"><img src="assets/logo-pin.png" alt=""><div><strong>Business</strong><small>${escapeHTML(store?.name||'Loja')}${store?.name&&typeof getStoreCode==='function'?' · #'+getStoreCode(store.name):''}</small></div></div>
        <div class="pnSideNav" role="navigation" aria-label="Menu Business">${groupedBizNavHtml}</div>
        <button type="button" class="pnSideLogout" data-panel-logout="login-business">${icon('back')}<span>Sair</span></button>
      </aside>
      <div class="pnMain">
        <div class="pnHead">
          <div>
            <span class="pnEyebrow">BUSINESS · LOJISTA</span>
            <h1>${bizTab==='offers'?'Minhas Promoções':bizTab==='new'?'Nova Promoção':bizTab==='vipClients'?'Meus Clientes VIP':bizTab==='metrics'?'Resultados':bizTab==='feedback'?'Sugestões':bizTab==='rules'?'Regras da Parceria':bizTab==='showcase'?'Vitrine':'Validar Cupom'}</h1>
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            ${bizCorpData ? `<button type="button" class="cpModeSwitch" data-switch-portal-mode="corporate">🏢 Painel Empresarial</button>` : ''}
            <button type="button" class="pnBack pnMobileOnly" data-panel-logout="login-business">Sair</button>
          </div>
        </div>
        <div class="pnTabs pnMobileOnly">${tabsHtml}</div>
        ${onboardHtml}
        ${body}
        <footer class="pnFooter">
          <span>© 2026 NovaesWeb · Novaes Connect</span>
          <span>Conectado</span>
        </footer>
      </div>
    </div>`
  }

  document.addEventListener('input', e => {
    if (e.target.id === 'bizRedeemAmount' && bizPreviewToken) {
      const amount = Number(e.target.value)
      const calcEl = document.querySelector('#bizLiveCalc')
      if (calcEl) {
        if (Number.isFinite(amount) && amount > 0) {
          const origCents = Math.round(amount * 100)
          const discCents = Math.round((origCents * bizPreviewToken.discount_pct) / 100)
          const finalCents = Math.max(0, origCents - discCents)
          calcEl.innerHTML = `Desconto (${bizPreviewToken.discount_pct}%): <b class="pnGreen">−${money(discCents/100)}</b> · Valor final a cobrar: <b>${money(finalCents/100)}</b>`
        } else calcEl.textContent = 'Digite o valor da compra para calcular desconto e valor final.'
      }
      return
    }
    if (e.target.closest('#partnerLeadForm')) {
      const name = e.target.name
      if (name && name in leadDraft) {
        if (name === 'whatsapp') {
          e.target.value = formatWhatsapp(e.target.value)
          leadDraft.whatsapp = e.target.value
        } else {
          leadDraft[name] = e.target.value
        }
      }
      const nEl = document.querySelector('#wizPrevName')
      const lEl = document.querySelector('#wizPrevLoc')
      const dEl = document.querySelector('#wizPrevDeal')
      const aEl = document.querySelector('#wizPrevAddr')
      if (nEl) nEl.textContent = leadDraft.businessName.trim() || 'Sua empresa'
      if (lEl) lEl.textContent = `${leadDraft.neighborhood.trim()||'Seu bairro'} · ${leadDraft.city.trim()||'Cidade'}`
      if (dEl) dEl.textContent = leadDraft.benefitIdea.trim() || 'Sua promoção aparecerá aqui'
      if (aEl) aEl.textContent = leadDraft.street.trim() ? `📍 ${leadDraft.street.trim()}${leadDraft.number.trim()?', '+leadDraft.number.trim():''}` : 'Preencha o endereço no passo 2 para ver aqui.'
      return
    }
    if (e.target.closest('#adminNewStoreForm')) {
      const form = e.target.closest('#adminNewStoreForm')
      const nameEl = document.querySelector('#prevStoreName')
      const metaEl = document.querySelector('#prevStoreMeta')
      if (nameEl) nameEl.textContent = form.elements.name.value.trim() || 'Nome da loja'
      if (metaEl) metaEl.textContent = `${form.elements.category.value} · ${form.elements.neighborhood.value.trim() || 'Bairro'}`
      return
    }
    if (e.target.id === 'corpEmpCpfInput') {
      e.target.value = formatCpfInput(e.target.value)
      return
    }
    if (e.target.id === 'corpEmpPhoneInput') {
      e.target.value = formatWhatsapp(e.target.value)
      return
    }
    if (e.target.id === 'corpEmpSearchInput') {
      corpEmpSearch = e.target.value
      render()
      const el = document.querySelector('#corpEmpSearchInput')
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length) }
      return
    }
    if (e.target.id === 'adminCorpSeatsInput') {
      adminBizCorpSeats = Number(e.target.value) || 30
      document.querySelectorAll('[data-seat-preset]').forEach(btn => {
        btn.classList.toggle('isOn', Number(btn.dataset.seatPreset) === adminBizCorpSeats)
      })
      return
    }
    if (e.target.id === 'adminMemberSearch') {
      adminMemberSearch = e.target.value
      render()
      const el = document.querySelector('#adminMemberSearch')
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length) }
      return
    }
    if (e.target.id === 'adminStoreSearch') {
      adminSearch = e.target.value
      adminLimit = 20
      const grid = document.querySelector('#adminStoreGrid')
      if (grid) grid.innerHTML = adminStoreListHtml()
    }
  })

  document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.pnRow[data-admin-open-store]')) {
      e.preventDefault()
      adminSelectedStore = e.target.dataset.adminOpenStore
      render()
    }
  })

  document.addEventListener('pointermove', e => {
    const panel = e.target.closest?.('.bzAuthLeft, .admAuthLeft')
    if (!panel) return
    const rect = panel.getBoundingClientRect()
    panel.style.setProperty('--mx', `${((e.clientX - rect.left) / rect.width * 100).toFixed(1)}%`)
    panel.style.setProperty('--my', `${((e.clientY - rect.top) / rect.height * 100).toFixed(1)}%`)
  })

  document.addEventListener('change', e => {
    if (e.target.matches?.('.bzRemember input[type=checkbox]')) authFx.play('tick')
  })

  document.addEventListener('click', e => {
    const copyKit = e.target.closest('[data-copy-kit]')
    if (copyKit) {
      const text = copyKit.getAttribute('data-copy-kit') || ''
      navigator.clipboard?.writeText(text).then(() => notice('Texto copiado', '<p>Cole no Instagram, no WhatsApp ou no relatório.</p>')).catch(() => notice('Copie o texto', `<p>${escapeHTML(text)}</p>`))
      return
    }
    const soundBtn = e.target.closest('[data-sound-toggle]')
    if (soundBtn) {
      const next = !authFx.enabled()
      authFx.setEnabled(next)
      soundBtn.setAttribute('aria-pressed', String(next))
      soundBtn.setAttribute('aria-label', next ? 'Silenciar sons' : 'Ativar sons')
      soundBtn.title = next ? 'Sons ativados (clique para silenciar)' : 'Sons desativados (clique para ativar)'
      soundBtn.innerHTML = authFx.icon(next)
      soundBtn.classList.remove('isPop')
      void soundBtn.offsetWidth
      soundBtn.classList.add('isPop')
      if (next) authFx.play('tick')
      return
    }
    const rippleBtn = e.target.closest('.bzSubmit')
    if (rippleBtn) {
      const rect = rippleBtn.getBoundingClientRect()
      const wave = document.createElement('span')
      wave.className = 'bzRipple'
      const size = Math.max(rect.width, rect.height)
      wave.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - rect.left - size/2}px;top:${e.clientY - rect.top - size/2}px`
      rippleBtn.appendChild(wave)
      setTimeout(() => wave.remove(), 620)
    }
    if (e.target.closest('[data-admin-support]')) {
      notice('Suporte NovaesWeb', '<p>Se você perdeu o acesso, use <strong>Esqueci minha senha</strong>. Se ainda não conseguir entrar, fale com a NovaesWeb pelos canais oficiais. Nunca envie sua senha por mensagem.</p>')
      return
    }
    const eyeBtn = e.target.closest('[data-toggle-pass]')
    if (eyeBtn) {
      e.preventDefault()
      e.stopPropagation()
      const inp = document.getElementById(eyeBtn.dataset.togglePass)
      if (inp) {
        const show = inp.type === 'password'
        inp.type = show ? 'text' : 'password'
        eyeBtn.setAttribute('aria-pressed', String(show))
        eyeBtn.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha')
        eyeBtn.innerHTML = show
          ? '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-6.5 0-10-7-10-7a18.4 18.4 0 0 1 5.06-5.94M9.9 4.24A10.94 10.94 0 0 1 12 4c6.5 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19"/><line x1="2" y1="2" x2="22" y2="22"/></svg>'
          : '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>'
        eyeBtn.classList.remove('isPop')
        void eyeBtn.offsetWidth
        eyeBtn.classList.add('isPop')
        authFx.play(show ? 'eyeShow' : 'eyeHide')
        inp.focus()
      }
      return
    }
    const logoutTo = e.target.closest('[data-panel-logout]')?.dataset.panelLogout
    if (logoutTo) {
      if (typeof supabaseAdapter !== 'undefined') supabaseAdapter.signOut()
      bizCorpData = null
      bizCorpCheckedUid = ''
      bizCorpLoading = false
      bizPortalMode = 'auto'
      corpTab = 'overview'
      setSession(null)
      navigate('#' + logoutTo)
      return
    }
    const toggleStore = e.target.closest('[data-toggle-store]')?.dataset.toggleStore
    if (toggleStore) {
      e.stopPropagation()
      const next = platformConfig.state.businessStatus[toggleStore] === 'paused' ? 'active' : 'paused'
      platformConfig.setBusinessStatus(toggleStore, next)
      render()
      return
    }
    const statusChip = e.target.closest('[data-admin-status]')?.dataset.adminStatus
    if (statusChip) { adminStatusFilter = statusChip; adminLimit = 20; render(); return }
    if (e.target.closest('[data-admin-view-toggle]')) { adminView = adminView === 'list' ? 'grid' : 'list'; render(); return }
    if (e.target.closest('[data-admin-more]')) { adminLimit += 20; render(); return }
    const atab = e.target.closest('[data-admin-tab]')?.dataset.adminTab
    if (atab) {
      if (atab === adminTab && !adminSelectedStore) return
      const adminTitles = {
        stores: ['Abrindo Lojas', 'Carregando estabelecimentos parceiros…'],
        approvals: ['Aprovações', 'Carregando fila de revisão das lojas…'],
        newStore: ['Nova Loja', 'Abrindo formulário de cadastro…'],
        leads: ['Leads de Empresas', 'Carregando solicitações comerciais…'],
        members: ['Associados', 'Carregando lista de clientes…'],
        corporate: ['Módulo Empresarial', 'Sincronizando empresas e vagas…'],
        bizAccounts: ['Acessos Business', 'Carregando logins do portal parceiros…'],
        finance: ['Financeiro', 'Carregando resumo financeiro e pagamentos…'],
        referrals: ['Indicações', 'Carregando regras e convites…'],
        push: ['Push / Avisos', 'Verificando status VAPID e histórico…'],
        feedback: ['Feedbacks Privados', 'Carregando mensagens dos lojistas…'],
        lgpd: ['LGPD & Auditoria', 'Carregando protocolos e logs…'],
        settings: ['Planos e Banner', 'Abrindo configurações da plataforma…']
      }
      const [ttl, sub] = adminTitles[atab] || ['Carregando página…', 'Aguarde um instante…']
      adminTab = atab; adminSelectedStore = ''
      if (typeof pageLoader !== 'undefined' && pageLoader.transition) pageLoader.transition(ttl, sub, render, 240)
      else render()
      return
    }
    const btab = e.target.closest('[data-biz-tab]')?.dataset.bizTab
    if (btab) {
      if (btab === bizTab) return
      const bizTitles = {
        offers: ['Minhas Promoções', 'Carregando ofertas da sua loja…'],
        new: ['Nova Promoção', 'Abrindo editor de oferta…'],
        vipClients: ['Meus Clientes VIP', 'Verificando status e vagas do módulo…'],
        showcase: ['Vitrine da Loja', 'Carregando prévia pública…'],
        validate: ['Validar Cupom', 'Preparando leitor de código…'],
        metrics: ['Resultados', 'Carregando vendas validadas…'],
        feedback: ['Sugestões', 'Abrindo canal privado NovaesWeb…'],
        rules: ['Regras da Parceria', 'Carregando termos da parceria…']
      }
      const [ttl, sub] = bizTitles[btab] || ['Carregando…', 'Aguarde um instante…']
      bizTab = btab
      if (typeof pageLoader !== 'undefined' && pageLoader.transition) pageLoader.transition(ttl, sub, render, 220)
      else render()
      return
    }
    const ctab = e.target.closest('[data-corp-tab]')?.dataset.corpTab
    if (ctab) {
      if (ctab === corpTab) return
      const corpTitles = {
        overview: ['Visão Geral', 'Carregando resumo das vagas…'],
        employees: ['Funcionários por CPF', 'Carregando equipe e credenciais…'],
        plan: ['Meu Plano Empresarial', 'Sincronizando dados do pacote…']
      }
      const [ttl, sub] = corpTitles[ctab] || ['Carregando…', 'Aguarde um instante…']
      corpTab = ctab
      if (typeof pageLoader !== 'undefined' && pageLoader.transition) pageLoader.transition(ttl, sub, render, 220)
      else render()
      return
    }
    const switchMode = e.target.closest('[data-switch-portal-mode]')?.dataset.switchPortalMode
    if (switchMode) { bizPortalMode = switchMode; render(); return }
    const bizCreateType = e.target.closest('[data-biz-create-type]')?.dataset.bizCreateType
    if (bizCreateType) {
      adminBizCreateType = bizCreateType
      adminBizSendInvite = bizCreateType === 'merchant'
      render()
      return
    }
    const seatPreset = e.target.closest('[data-seat-preset]')?.dataset.seatPreset
    if (seatPreset) {
      adminBizCorpSeats = Number(seatPreset) || 30
      const inp = document.getElementById('adminCorpSeatsInput')
      if (inp) inp.value = String(adminBizCorpSeats)
      document.querySelectorAll('[data-seat-preset]').forEach(btn => {
        btn.classList.toggle('isOn', Number(btn.dataset.seatPreset) === adminBizCorpSeats)
      })
      return
    }
    if (e.target.closest('[data-goto-corp-create]')) {
      adminTab = 'bizAccounts'
      adminBizCreateType = 'corporate'
      adminBizSendInvite = false
      render()
      return
    }
    if (e.target.closest('[data-corp-refresh]')) {
      const sess = getSession()
      if (sess) loadBizCorporateDashboard(sess, true)
      return
    }
    const corpEmpFilterBtn = e.target.closest('[data-corp-emp-filter]')?.dataset.corpEmpFilter
    if (corpEmpFilterBtn) { corpEmpFilter = corpEmpFilterBtn; render(); return }
    const copyEmpInvBtn = e.target.closest('[data-corp-copy-emp-invite]')
    if (copyEmpInvBtn) {
      const msg = copyEmpInvBtn.dataset.corpCopyEmpInvite || ''
      const code = copyEmpInvBtn.dataset.corpEmpCode || ''
      navigator.clipboard?.writeText(msg).catch(() => {})
      notice('Credencial copiada! 📋', `<p>O convite individual com o código <strong>${escapeHTML(code)}</strong> e link de validação por CPF foi copiado. Envie diretamente para este colaborador.</p>`)
      return
    }
    const rotEmpBtn = e.target.closest('[data-corp-rot-emp]')
    if (rotEmpBtn) {
      const mid = rotEmpBtn.dataset.corpRotEmp
      const nm = rotEmpBtn.dataset.corpEmpName || 'este colaborador'
      notice('Trocar código individual?', `<p>Deseja invalidar o código anterior de <strong>${escapeHTML(nm)}</strong> e gerar uma nova credencial individual de uso único vinculada ao CPF dele?</p><div style="margin-top:14px"><button type="button" class="pnBtn pnBtnWide" data-corp-confirm-rot-emp="${escapeHTML(mid)}">Gerar novo código individual</button></div>`)
      return
    }
    const confRotEmp = e.target.closest('[data-corp-confirm-rot-emp]')?.dataset.corpConfirmRotEmp
    if (confRotEmp) {
      dialog.close()
      if (typeof pageLoader !== 'undefined') pageLoader.show('Gerando nova credencial individual…')
      supabaseAdapter.rotateEmployeeInviteCode(confRotEmp).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (res?.ok) {
          const sess = getSession()
          if (sess) loadBizCorporateDashboard(sess, true)
          notice('Nova credencial gerada! 🔑', `<p>Novo código individual de uso único: <strong style="font-family:monospace;font-size:16px">${escapeHTML(res.invite_code)}</strong></p>`)
        } else notice('Erro', `<p>${escapeHTML(res?.error || 'Não foi possível trocar o código.')}</p>`)
      }).catch(err => { if (typeof pageLoader !== 'undefined') pageLoader.hide(); notice('Erro', `<p>${escapeHTML(safeUiError(err))}</p>`) })
      return
    }
    const corpPortalRmBtn = e.target.closest('[data-corp-rm-emp]')
    if (corpPortalRmBtn) {
      const mid = corpPortalRmBtn.dataset.corpRmEmp
      const empName = corpPortalRmBtn.dataset.corpRmName || 'este funcionário'
      const empCpf = corpPortalRmBtn.dataset.corpRmCpf || ''
      notice('Desligar colaborador da empresa?', `<p>Deseja encerrar o vínculo de <strong>${escapeHTML(empName)}</strong>${empCpf ? ` (CPF <strong>${escapeHTML(empCpf)}</strong>)` : ''}? O acesso empresarial é cortado na hora e <strong>1 vaga volta imediatamente</strong> para sua empresa.</p><div style="margin-top:14px"><button type="button" class="pnBtnDanger pnBtnWide" data-corp-confirm-rm-emp="${escapeHTML(mid)}">Confirmar desligamento</button></div>`)
      return
    }
    const corpPortalConfRm = e.target.closest('[data-corp-confirm-rm-emp]')?.dataset.corpConfirmRmEmp
    if (corpPortalConfRm) {
      dialog.close()
      if (typeof pageLoader !== 'undefined') pageLoader.show('Desvinculando funcionário…')
      supabaseAdapter.removeCompanyEmployee(corpPortalConfRm).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (res?.ok) {
          const sess = getSession()
          if (sess) loadBizCorporateDashboard(sess, true)
          notice('Funcionário removido', '<p>O vínculo foi encerrado e 1 vaga foi liberada para sua empresa.</p>')
        } else notice('Erro', `<p>${escapeHTML(res?.error || 'Não foi possível remover.')}</p>`)
      }).catch(err => { if (typeof pageLoader !== 'undefined') pageLoader.hide(); notice('Erro', `<p>${escapeHTML(safeUiError(err))}</p>`) })
      return
    }
    if (e.target.closest('[data-refresh-leads]')) {
      if (typeof platformConfig !== 'undefined' && platformConfig.syncAdminDataFromSupabase) {
        if (typeof pageLoader !== 'undefined') pageLoader.show('Atualizando leads…')
        platformConfig.syncAdminDataFromSupabase().then(() => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          render()
        }).catch(() => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          notice('Não foi possível atualizar', '<p>Verifique sua conexão e tente novamente.</p>')
        })
      }
      return
    }
    const finFilterBtn = e.target.closest('[data-fin-filter]')?.dataset.finFilter
    if (finFilterBtn) { finFilter = finFilterBtn; render(); return }
    const openRecBtn = e.target.closest('[data-open-receipt]')
    if (openRecBtn) {
      try { openReceiptModal(JSON.parse(openRecBtn.dataset.openReceipt)) } catch {}
      return
    }
    const viewRecInvId = e.target.closest('[data-view-receipt-inv]')?.dataset.viewReceiptInv
    if (viewRecInvId) {
      const inv = [...adminPartnerInvoices, ...bizPartnerInvoices, ...corpPartnerInvoices].find(i => i.id === viewRecInvId)
      if (inv) {
        const isVip = inv.invoice_type === 'store_vip'
        openReceiptModal({
          id: inv.id,
          payer_name: isVip ? (inv.store_name || 'Loja VIP') : 'Empresa (RH)',
          payer_email: getSession()?.email || '',
          kind_label: isVip ? 'Loja · Meus Clientes VIP' : 'Empresa · Plano RH',
          detail: `${Number(inv.seats_count||0)} vagas × ${money((inv.unit_price_cents||0)/100)}`,
          billing_month: inv.billing_month,
          billing_type: inv.billing_type,
          amount_cents: inv.amount_cents,
          status: inv.status,
          asaas_payment_id: inv.asaas_payment_id,
          invoice_url: inv.asaas_invoice_url,
          created_at: inv.created_at,
          paid_at: inv.paid_at
        })
      }
      return
    }
    if (e.target.closest('[data-print-receipt]')) {
      window.print()
      return
    }
    if (e.target.closest('[data-refresh-partner-invs]')) { loadAdminPartnerInvoices(false); return }
    const payBtn = e.target.closest('[data-open-partner-pay]')
    if (payBtn) {
      openPartnerPayModal({
        invoice_type: payBtn.dataset.openPartnerPay,
        company_id: payBtn.dataset.payCompanyId || '',
        store_name: payBtn.dataset.payStore || '',
        label: payBtn.dataset.payLabel || '',
        seats: Number(payBtn.dataset.paySeats || 0),
        totalLabel: payBtn.dataset.payTotal || ''
      })
      return
    }
    const verifyInvId = e.target.closest('[data-verify-partner-inv]')?.dataset.verifyPartnerInv
    if (verifyInvId) {
      if (typeof pageLoader !== 'undefined') pageLoader.show('Verificando pagamento no Asaas…')
      supabaseAdapter.verifyPartnerMonthlyInvoice(verifyInvId).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (res?.status === 'paid') {
          stopPartnerPayPolling()
          notice('Pagamento confirmado! 🎉', '<p>Sua fatura mensal foi confirmada no Asaas e o ciclo foi renovado por +31 dias.</p>')
          if (bizStore) loadPartnerInvoicesForBiz(bizStore)
          if (bizCorpData?.id) loadPartnerInvoicesForCorp(bizCorpData.id)
          if (adminPartnerInvoicesLoaded) loadAdminPartnerInvoices(false)
        } else {
          notice('Ainda pendente', '<p>O Asaas ainda não confirmou o recebimento desta fatura. Assim que o pagamento cair, ela confirma automaticamente.</p>')
        }
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        notice('Erro ao verificar', `<p>${escapeHTML(safeUiError(err))}</p>`)
      })
      return
    }
    const govSeat = e.target.closest('[data-gov-seat]')?.dataset.govSeat
    if (govSeat) {
      const form = e.target.closest('form')
      const inp = form?.elements?.client_club_seats
      if (inp) {
        inp.value = String(govSeat)
        const box = form.querySelector('[data-vip-calc-preview]')
        if (box) {
          const c = calcVipMonthly(govSeat)
          box.innerHTML = `<span>💳 <strong>Fatura mensal calculada automaticamente:</strong> ${c.qty} vagas × ${c.unitLabel}</span><strong>${c.totalLabel}<small>/mês</small></strong>`
        }
      }
      return
    }
    const openGovModal = e.target.closest('[data-open-gov-modal]')?.dataset.openGovModal
    if (openGovModal) {
      const scfg = getAdminStoreSetting(openGovModal)
      const c = calcVipMonthly(scfg.client_club_seats ?? 30)
      notice(`Controles · ${escapeHTML(openGovModal)}`, `
        <form class="pnForm" id="adminStoreGovForm" data-gov-store="${escapeHTML(openGovModal)}" style="margin:0;text-align:left">
          <div class="pnGovChecks">
            <label class="pnSwitchRow isVip">
              <span><strong>Liberar "Meus Clientes VIP"</strong><small>Permite cadastrar clientes da loja com CPF + código único <code>VIP-XXXXXX</code>.</small></span>
              <span class="pnSwitch"><input type="checkbox" name="client_club_enabled" ${scfg.client_club_enabled?'checked':''}><i></i></span>
            </label>
            <label class="pnSwitchRow">
              <span><strong>Publicação direta</strong><small>Pula a fila de Aprovações para promoções desta loja.</small></span>
              <span class="pnSwitch"><input type="checkbox" name="auto_approve" ${scfg.auto_approve?'checked':''}><i></i></span>
            </label>
          </div>
          <label>Limite de clientes VIP
            <input type="number" name="client_club_seats" min="0" max="5000" value="${Number(scfg.client_club_seats??30)}">
            <div class="pnSeatPresets" style="margin-top:6px"><span>Atalhos:</span>${[10,20,30,50,100].map(n => `<button type="button" data-gov-seat="${n}">${n}</button>`).join('')}</div>
          </label>
          <div class="pnAutoCalcBox" data-vip-calc-preview style="margin-top:10px">
            <span>💳 <strong>Fatura mensal calculada:</strong> ${c.qty} vagas × ${c.unitLabel}</span>
            <strong>${c.totalLabel}<small>/mês</small></strong>
          </div>
          <input type="hidden" name="client_club_plan_code" value="${escapeHTML(scfg.client_club_plan_code||'vip-30')}">
          <button type="submit" class="pnBtn pnBtnGreen pnBtnWide" style="margin-top:14px">Salvar controles agora</button>
        </form>`)
      return
    }
    const apvFilter = e.target.closest('[data-apv-filter]')?.dataset.apvFilter
    if (apvFilter) { adminApprovalFilter = apvFilter; render(); return }
    if (e.target.closest('[data-refresh-approvals]')) { loadAdminApprovals(false); return }
    const apvApprove = e.target.closest('[data-apv-approve]')?.dataset.apvApprove
    if (apvApprove) {
      if (typeof pageLoader !== 'undefined') pageLoader.show('Aprovando e publicando…')
      supabaseAdapter.reviewOfferSubmission(apvApprove, {
        status: 'approved',
        admin_feedback: 'Aprovada e publicada no Novaes Connect!',
        feedback_tags: []
      }).then(row => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        const idx = adminApprovals.findIndex(s => s.id === apvApprove)
        if (idx >= 0 && row) adminApprovals[idx] = row
        if (row) applyApprovedSubmissionsToCatalog([row])
        // v98: Dispara push automático SOMENTE para NOVA promoção ativa aprovada (NUNCA edições/atualizações!)
        if (row && row.action_type === 'new' && typeof supabaseAdapter !== 'undefined' && supabaseAdapter.sendAdminPush) {
          const storeObj = offers.find(o => o.name.toLowerCase() === String(row.business_name || '').toLowerCase())
          const p = row.payload || {}
          const nb = storeObj?.neighborhood || ''
          const ct = storeObj?.city || ''
          supabaseAdapter.sendAdminPush({
            title: `Nova promoção${nb ? ` em ${nb}` : ''} · ${row.business_name}!`,
            body: `${Number(p.discount||0)}% OFF — ${String(p.terms || 'Confira no Novaes Connect!')}`,
            target_url: `#oferta/apv-${row.id}`,
            kind: 'offers',
            city: ct,
            neighborhood: nb,
            event_type: 'new_offer'
          }).catch(() => {})
        }
        adminSuccessFx({
          title: 'Promoção aprovada e publicada!',
          subtitle: row?.action_type === 'new'
            ? `${row?.business_name || 'A loja'} está no ar e clientes do bairro foram notificados.`
            : `${row?.business_name || 'A loja'} atualizada silenciosamente no site (sem notificar clientes).`
        })
        render()
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        notice('Não foi possível aprovar', `<p>${escapeHTML(safeUiError(err))}</p>`)
      })
      return
    }
    const apvReq = e.target.closest('[data-apv-request-changes]')?.dataset.apvRequestChanges
    const apvRej = e.target.closest('[data-apv-reject]')?.dataset.apvReject
    if (apvReq || apvRej) {
      const targetId = apvReq || apvRej
      const sub = adminApprovals.find(s => s.id === targetId)
      const isReq = !!apvReq
      notice(isReq ? 'Pedir ajustes ao lojista' : 'Recusar publicação', `
        <p style="margin-bottom:10px">Loja: <strong>${escapeHTML(sub?.business_name || '')}</strong> · ${Number(sub?.payload?.discount||0)}% OFF ${escapeHTML(sub?.payload?.terms||'')}</p>
        <form id="apvReviewForm" class="pnForm" style="margin:0;text-align:left">
          <input type="hidden" name="subId" value="${escapeHTML(targetId)}">
          <input type="hidden" name="decision" value="${isReq?'changes_requested':'rejected'}">
          ${isReq ? `<label style="margin-top:0">Marque o que o lojista deve ajustar:</label>
            <div class="pnTagChecks">
              ${approvalTagPresets.map(t => `<label class="pnTagCheck"><input type="checkbox" name="tags" value="${escapeHTML(t)}"> <span>${escapeHTML(t)}</span></label>`).join('')}
            </div>` : ''}
          <label>${isReq ? 'Mensagem para o lojista *' : 'Motivo da recusa *'}
            <textarea name="feedback" rows="3" required minlength="5" placeholder="${isReq ? 'Ex.: A foto está escura e falta informar se vale no delivery.' : 'Ex.: Desconto fora da política do clube.'}"></textarea>
          </label>
          <button type="submit" class="pnBtn ${isReq?'':'pnBtnDanger'} pnBtnWide" style="margin-top:12px">${isReq ? 'Enviar pedido de ajuste' : 'Confirmar recusa'}</button>
        </form>`)
      return
    }
    if (e.target.closest('[data-biz-refresh-subs]')) {
      if (bizStore) {
        bizSubmissionsLoaded = false
        bizSubmissionsLoading = false
        loadBizModerationAndVip(bizStore, false)
      }
      return
    }
    const bizResub = e.target.closest('[data-biz-resubmit]')?.dataset.bizResubmit
    if (bizResub) {
      const sub = bizSubmissions.find(s => s.id === bizResub)
      if (sub) {
        bizResubmitSubId = sub.id
        bizResubmitOfferId = sub.offer_id || ''
        newOfferDays = Array.isArray(sub.payload?.allowedDays) && sub.payload.allowedDays.length ? [...sub.payload.allowedDays] : [...weekDays]
        bizTab = 'new'
        render()
      }
      return
    }
    if (e.target.closest('[data-biz-cancel-resubmit]')) {
      bizResubmitSubId = ''
      bizResubmitOfferId = ''
      newOfferDays = [...weekDays]
      render()
      return
    }
    const rmVipBtn = e.target.closest('[data-biz-rm-vip]')
    if (rmVipBtn) {
      const vipId = rmVipBtn.dataset.bizRmVip
      const vipName = rmVipBtn.dataset.vipName || 'este cliente'
      if (!confirm(`Remover ${vipName} e liberar a vaga VIP?`)) return
      if (typeof pageLoader !== 'undefined') pageLoader.show('Liberando vaga VIP…')
      supabaseAdapter.removePartnerVipClient(vipId).then(() => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        bizVipClients = bizVipClients.filter(c => c.id !== vipId)
        render()
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        notice('Não foi possível remover', `<p>${escapeHTML(safeUiError(err))}</p>`)
      })
      return
    }
    const openStore = e.target.closest('[data-admin-open-store]')?.dataset.adminOpenStore
    if (openStore) { adminSelectedStore = openStore; render(); return }
    const openStoreEl = e.target.closest('[data-admin-open-store]')
    if (openStoreEl && !adminStoreSettingsLoaded) setTimeout(() => loadAdminApprovals(true), 40)
    if (e.target.matches('#adminFinSearch')) {
      finSearch = e.target.value
      const pos = e.target.selectionStart
      render()
      const el = document.getElementById('adminFinSearch')
      if (el) { el.focus(); try { el.setSelectionRange(pos, pos) } catch {} }
      return
    }
    if (e.target.matches('#adminStoreGovForm input[name="client_club_seats"]')) {
      const form = e.target.closest('form')
      const box = form?.querySelector('[data-vip-calc-preview]')
      if (box) {
        const c = calcVipMonthly(e.target.value)
        box.innerHTML = `<span>💳 <strong>Fatura mensal calculada automaticamente:</strong> ${c.qty} vagas × ${c.unitLabel}</span><strong>${c.totalLabel}<small>/mês</small></strong>`
      }
      return
    }
    if (e.target.matches('#adminApprovalSearch')) {
      adminApprovalSearch = e.target.value
      const pos = e.target.selectionStart
      render()
      const el = document.getElementById('adminApprovalSearch')
      if (el) { el.focus(); try { el.setSelectionRange(pos, pos) } catch {} }
      return
    }
    if (e.target.closest('[data-admin-close-store]')) { adminSelectedStore = ''; render(); return }
    const toggleOffer = e.target.closest('[data-toggle-offer]')?.dataset.toggleOffer
    if (toggleOffer) {
      const item = offers.find(o => o.id === toggleOffer)
      if (item) {
        platformConfig.setOfferActive(toggleOffer, item.active === false)
        render()
      }
      return
    }
    if (e.target.closest('[data-biz-cancel-preview]')) {
      bizPreviewToken = null
      render()
      return
    }
    if (e.target.closest('[data-refresh-biz-metrics]')) {
      if (typeof pageLoader !== 'undefined') pageLoader.show('Carregando vendas validadas…')
      const owner=bizStore+'|'+getSession()?.email
      supabaseAdapter.getPanelRedemptions(bizStore || null)
        .then(res => {
          if(res?.ok!==true||!Array.isArray(res.items)||owner!==bizStore+'|'+getSession()?.email) throw Error()
          metricsOwner=owner
          bizMetricsItems = res.items.filter(r=>r.store_name===bizStore)
          bizMetricsLoaded = true
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          render()
        })
        .catch(() => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          notice('Erro ao carregar', '<p>Não foi possível carregar as validações agora.</p>')
        })
      return
    }
    if (e.target.closest('[data-refresh-members]')) {
      if (typeof pageLoader !== 'undefined') pageLoader.show('Carregando associados…')
      supabaseAdapter.getAdminMembers()
        .then(res => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          if (res?.ok) { adminMembers = Array.isArray(res.members) ? res.members : []; adminMembersLoaded = true; render() }
          else notice('Erro', `<p>${escapeHTML(res?.message || 'Não foi possível carregar associados.')}</p>`)
        })
        .catch(() => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          notice('Erro ao carregar', '<p>Não foi possível carregar a lista agora. Tente de novo.</p>')
        })
      return
    }
    const memFilter = e.target.closest('[data-member-filter]')?.dataset.memberFilter
    if (memFilter) { adminMemberFilter = memFilter; render(); return }
    const memEditId = e.target.closest('[data-member-edit]')?.dataset.memberEdit
    if (memEditId) {
      const m = adminMembers.find(x => x.user_id === memEditId)
      if (!m) return
      notice('Editar associado', `<form class="pnForm" id="adminEditMemberForm" data-member-id="${escapeHTML(m.user_id)}">
        <label>Nome completo<input type="text" name="fullName" value="${escapeHTML(m.full_name||'')}" required></label>
        <label>WhatsApp / Telefone<input type="text" name="phone" value="${escapeHTML(m.phone||'')}"></label>
        <label>Cidade<input type="text" name="city" value="${escapeHTML(m.city||'')}"></label>
        <label>Bairro<input type="text" name="neighborhood" value="${escapeHTML(m.neighborhood||'')}"></label>
        <button type="submit" class="pnBtn pnBtnWide">Salvar alterações</button>
      </form>`)
      return
    }
    const memActBtn = e.target.closest('[data-member-action]')
    if (memActBtn) {
      const act = memActBtn.dataset.memberAction
      const uid = memActBtn.dataset.memberId
      const m = adminMembers.find(x => x.user_id === uid)
      const name = escapeHTML(m?.full_name || m?.email || 'este cliente')
      const execMemberAct = () => {
        const payloadMap = {
          grant_days: { action: 'grant_days', user_id: uid, days: 30, plan_code: 'individual_monthly' },
          make_permanent: { action: 'make_permanent', user_id: uid, plan_code: 'individual_monthly' },
          cancel_end: { action: 'cancel', user_id: uid, mode: 'end_of_period' },
          cancel_now: { action: 'cancel', user_id: uid, mode: 'immediate' },
          delete_user: { action: 'delete_user', user_id: uid }
        }
        const payload = payloadMap[act]
        if (!payload) return
        if (typeof pageLoader !== 'undefined') pageLoader.show('Aplicando alteração no servidor…')
        supabaseAdapter.manageSubscription(payload)
          .then(res => {
            if (typeof pageLoader !== 'undefined') pageLoader.hide()
            const item = adminMembers.find(x => x.user_id === uid)
            if (act === 'delete_user') {
              adminMembers = adminMembers.filter(x => x.user_id !== uid)
              notice('Conta excluída', '<p>O associado foi removido com segurança.</p>')
            } else if (act === 'grant_days' || act === 'make_permanent') {
              if (item) {
                item.sub_status = 'active'; item.is_active_subscriber = true; item.cancel_at_period_end = false
                item.is_permanent = act === 'make_permanent'; item.current_period_end = res.current_period_end
              }
              adminSuccessFx({
                title: act === 'make_permanent' ? 'VIP Permanente ativado!' : '+30 dias concedidos!',
                subtitle: `${m?.full_name || m?.email || 'Associado'} atualizado com sucesso.`
              })
            } else {
              if (item) {
                item.cancel_at_period_end = true
                if (act === 'cancel_now') { item.sub_status = 'cancelled'; item.is_active_subscriber = false; item.is_permanent = false; item.current_period_end = new Date().toISOString() }
              }
              notice('Assinatura atualizada', `<p>${act==='cancel_now'?'Cancelada imediatamente.':'Renovação encerrada — acesso mantido até o fim do período.'}${res?.asaas_cancelled?' Recorrência encerrada no Asaas.':''}</p>`)
            }
            render()
          })
          .catch(err => {
            if (typeof pageLoader !== 'undefined') pageLoader.hide()
            notice('Não foi possível concluir', `<p>${escapeHTML(safeUiError(err))}</p>`)
          })
      }
      if (act === 'delete_user') {
        requireAdminPassword({
          title: 'Excluir conta permanentemente',
          desc: `Esta ação apaga definitivamente a conta de <strong>${name}</strong> (e cancela eventual recorrência no Asaas). Não pode ser desfeita.`,
          confirmLabel: 'Confirmar exclusão com senha',
          onVerified: execMemberAct
        })
        return
      }
      if (act === 'cancel_now') {
        requireAdminPassword({
          title: 'Cancelar assinatura agora',
          desc: `Cancelar <strong>imediatamente</strong> a assinatura de <strong>${name}</strong> e interromper a recorrência no Asaas?`,
          confirmLabel: 'Cancelar agora com senha',
          onVerified: execMemberAct
        })
        return
      }
      const cfgMap = {
        grant_days: ['Conceder +30 dias grátis', `Adicionar 30 dias de acesso ativo para <strong>${name}</strong>?`, 'Confirmar +30 dias', 'pnBtn'],
        make_permanent: ['Tornar VIP Permanente', `Conceder acesso <strong>vitalício/permanente</strong> (50 anos) para <strong>${name}</strong>?`, 'Confirmar Permanente', 'pnBtn'],
        cancel_end: ['Cancelar no fim do ciclo', `Encerrar a renovação automática de <strong>${name}</strong> no Asaas? O cliente mantém acesso até o fim do período já pago.`, 'Cancelar renovação', 'pnBtn']
      }
      const [title, desc, btnLabel, btnCls] = cfgMap[act] || []
      if (!title) return
      notice(title, `<p>${desc}</p><div style="margin-top:14px"><button type="button" class="${btnCls} pnBtnWide" data-member-confirm="${escapeHTML(act)}" data-member-id="${escapeHTML(uid)}">${btnLabel}</button></div>`)
      return
    }
    const memConfirm = e.target.closest('[data-member-confirm]')
    if (memConfirm) {
      const act = memConfirm.dataset.memberConfirm
      const user_id = memConfirm.dataset.memberId
      dialog.close()
      const payloadMap = {
        grant_days: { action: 'grant_days', user_id, days: 30, plan_code: 'individual_monthly' },
        make_permanent: { action: 'make_permanent', user_id, plan_code: 'individual_monthly' },
        cancel_end: { action: 'cancel', user_id, mode: 'end_of_period' },
        cancel_now: { action: 'cancel', user_id, mode: 'immediate' },
        delete_user: { action: 'delete_user', user_id }
      }
      const payload = payloadMap[act]
      if (!payload) return
      if (typeof pageLoader !== 'undefined') pageLoader.show('Aplicando alteração no servidor…')
      supabaseAdapter.manageSubscription(payload)
        .then(res => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          const item = adminMembers.find(m => m.user_id === user_id)
          if (act === 'delete_user') {
            adminMembers = adminMembers.filter(m => m.user_id !== user_id)
            notice('Conta excluída', '<p>O associado foi removido com segurança.</p>')
          } else if (act === 'grant_days' || act === 'make_permanent') {
            if (item) {
              item.sub_status = 'active'; item.is_active_subscriber = true; item.cancel_at_period_end = false
              item.is_permanent = act === 'make_permanent'; item.current_period_end = res.current_period_end
            }
            notice(act === 'make_permanent' ? 'Agora é VIP Permanente!' : '+30 dias concedidos!', `<p>Nova validade: <strong>${act === 'make_permanent' ? 'Vitalício' : new Date(res.current_period_end).toLocaleDateString('pt-BR')}</strong>.</p>`)
          } else {
            if (item) {
              item.cancel_at_period_end = true
              if (act === 'cancel_now') { item.sub_status = 'cancelled'; item.is_active_subscriber = false; item.is_permanent = false; item.current_period_end = new Date().toISOString() }
            }
            notice('Assinatura atualizada', `<p>${act==='cancel_now'?'Cancelada imediatamente.':'Renovação encerrada — acesso mantido até o fim do período.'}${res?.asaas_cancelled?' Recorrência encerrada no Asaas.':''}</p>`)
          }
          render()
        })
        .catch(err => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          notice('Não foi possível concluir', `<p>${escapeHTML(safeUiError(err))}</p>`)
        })
      return
    }
    if (e.target.closest('[data-refresh-corp]')) {
      loadAdminCorporate(false)
      return
    }
    const planModalBtn = e.target.closest('[data-corp-plan-modal]')
    if (planModalBtn) {
      const code = planModalBtn.dataset.corpPlanModal
      const p = adminCorpPlans.find(x => x.code === code) || { code: '', name: '', price_cents: 8990, max_seats: 10, active: true, description: '' }
      notice(code ? 'Editar Pacote Empresarial' : 'Novo Pacote Empresarial', `<form class="pnForm" id="adminSaveCorpPlanForm" data-plan-code="${escapeHTML(p.code)}">
        <label>Nome do pacote<input type="text" name="name" required value="${escapeHTML(p.name)}" placeholder="Ex.: Empresarial 20"></label>
        <div class="pnGrid2">
          <label>Valor mensal (R$)<input type="number" name="price_brl" min="5" step="0.01" required value="${((p.price_cents||8990)/100).toFixed(2)}"></label>
          <label>Limite de funcionários<input type="number" name="max_seats" min="1" max="5000" required value="${p.max_seats||10}"></label>
        </div>
        <label>Descrição curta<input type="text" name="description" maxlength="140" value="${escapeHTML(p.description||'')}" placeholder="Ex.: Benefício corporativo para até 20 colaboradores"></label>
        <label class="acCheck"><input type="checkbox" name="active" ${p.active!==false?'checked':''}> Pacote ativo (disponível quando Planos Empresariais estiver visível no site)</label>
        <button type="submit" class="pnBtn pnBtnWide">Salvar pacote empresarial</button>
      </form>`)
      return
    }
    const planToggleBtn = e.target.closest('[data-corp-plan-toggle]')
    if (planToggleBtn) {
      const code = planToggleBtn.dataset.corpPlanToggle
      const p = adminCorpPlans.find(x => x.code === code)
      if (!p) return
      const nextActive = p.active === false
      if (typeof pageLoader !== 'undefined') pageLoader.show(nextActive ? 'Ativando pacote…' : 'Desativando pacote…')
      supabaseAdapter.adminSaveCorporatePlan({
        code: p.code,
        name: p.name,
        price_cents: p.price_cents,
        max_seats: p.max_seats || 10,
        active: nextActive,
        description: p.description || ''
      }).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (res?.ok) {
          p.active = nextActive
          render()
        } else notice('Erro', `<p>${escapeHTML(res?.error || 'Falha ao alterar pacote.')}</p>`)
      }).catch(err => { if (typeof pageLoader !== 'undefined') pageLoader.hide(); notice('Erro', `<p>${escapeHTML(safeUiError(err))}</p>`) })
      return
    }
    const corpEditBtn = e.target.closest('[data-admin-corp-edit]')
    if (corpEditBtn) {
      const cid = corpEditBtn.dataset.adminCorpEdit
      const fromCorp = adminCorpCompanies.find(x => x.id === cid)
      const fromAcc = bizAccounts.find(x => x.company_id === cid)
      const c = fromCorp || (fromAcc ? {
        id: fromAcc.company_id,
        company_name: fromAcc.company_name,
        max_seats: fromAcc.max_seats,
        seats_used: fromAcc.seats_used,
        features: fromAcc.features
      } : null)
      if (!c) return
      const feats = c.features || {}
      notice('Editar Limite e Menu Empresarial', `<form class="pnForm" id="adminEditCorpCompForm" data-corp-id="${escapeHTML(c.id)}">
        <label>Nome da empresa<input type="text" name="company_name" required value="${escapeHTML(c.company_name||'')}"></label>
        <label>Limite máximo de funcionários (vagas) *
          <input type="number" name="max_seats" min="1" max="5000" required value="${Number(c.max_seats)||30}">
        </label>
        <small style="color:#5f5275;margin-top:-6px">Atualmente em uso: <strong>${Number(c.seats_used)||0} funcionário(s)</strong>. Para liberar mais vagas, aumente o número acima.</small>
        <div class="pnFeatBox">
          <strong>Funções liberadas no menu da empresa</strong>
          <label class="acCheck"><input type="checkbox" name="feat_employees" ${feats.can_manage_employees!==false?'checked':''}> Funcionários por CPF (cadastrar Nome, CPF e E-mail — sem código — e desligar)</label>
          <label class="acCheck"><input type="checkbox" name="feat_bulk" ${feats.can_bulk_import!==false?'checked':''}> Importação em lista (colar planilha de funcionários com CPF)</label>
          <label class="acCheck"><input type="checkbox" name="feat_plan" ${feats.can_view_plan!==false?'checked':''}> Meu Plano (visualizar vagas e validade)</label>
        </div>
        <button type="submit" class="pnBtn pnBtnWide">Salvar limite e funções</button>
      </form>`)
      return
    }
    const corpPassId = e.target.closest('[data-admin-corp-pass]')?.dataset.adminCorpPass
    if (corpPassId) {
      const c = adminCorpCompanies.find(x => x.id === corpPassId)
      if (!c) return
      const uid = c.owner_user_id || bizAccounts.find(a => a.company_id === c.id || String(a.email||'').toLowerCase() === String(c.owner_email||'').toLowerCase())?.user_id || ''
      if (!uid) {
        notice('Carregando contas…', '<p>Abra a aba <strong>Acessos Business</strong> e clique em Atualizar primeiro, ou use o botão Trocar senha direto lá.</p>')
        return
      }
      notice(`Trocar senha · ${escapeHTML(c.company_name)}`, `
        <p style="margin-bottom:10px">Responsável: <strong>${escapeHTML(c.owner_email || '')}</strong></p>
        <form class="pnForm" data-biz-pass="${escapeHTML(uid)}" style="margin:0;text-align:left">
          <label>Nova senha (mín. 6 caracteres) *
            <input type="text" name="newPassword" minlength="6" required placeholder="Digite a nova senha">
          </label>
          <button type="submit" class="pnBtn pnBtnWide" style="margin-top:12px">Salvar nova senha</button>
        </form>`)
      return
    }
    const corpActBtn = e.target.closest('[data-admin-corp-act]')
    if (corpActBtn) {
      const act = corpActBtn.dataset.adminCorpAct
      const cid = corpActBtn.dataset.corpId
      const c = adminCorpCompanies.find(x => x.id === cid)
      if (!c) return
      if (act === 'delete') {
        requireAdminPassword({
          title: 'Excluir conta empresarial',
          desc: `Deseja excluir <strong>${escapeHTML(c.company_name)}</strong> e desvincular seus <strong>${c.seats_used||0} funcionário(s)</strong>? Esta ação é crítica.`,
          confirmLabel: 'Excluir empresa com senha',
          onVerified: () => {
            if (typeof pageLoader !== 'undefined') pageLoader.show('Excluindo empresa…')
            supabaseAdapter.adminManageCorporateCompany({ company_id: cid, action: 'delete' }).then(res => {
              if (typeof pageLoader !== 'undefined') pageLoader.hide()
              if (res?.ok) {
                adminCorpCompanies = adminCorpCompanies.filter(x => x.id !== cid)
                notice('Empresa excluída', '<p>Conta empresarial removida com segurança.</p>')
                render()
              } else notice('Erro', `<p>${escapeHTML(res?.error || 'Falha ao excluir.')}</p>`)
            }).catch(err => { if (typeof pageLoader !== 'undefined') pageLoader.hide(); notice('Erro', `<p>${escapeHTML(safeUiError(err))}</p>`) })
          }
        })
        return
      }
      if (act === 'rotate_code') {
        if (typeof pageLoader !== 'undefined') pageLoader.show('Gerando novo código da empresa…')
        supabaseAdapter.rotateCompanyAccessCode(cid).then(res => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          if (res?.ok) {
            c.access_code = res.access_code
            notice('Novo código gerado! 🔑', `<p>Novo código de <strong>${escapeHTML(c.company_name)}</strong>: <strong>${escapeHTML(res.access_code)}</strong> (colaboradores já ativos foram mantidos).</p>`)
            render()
          } else notice('Erro', `<p>${escapeHTML(res?.error || 'Falha ao gerar código.')}</p>`)
        }).catch(err => { if (typeof pageLoader !== 'undefined') pageLoader.hide(); notice('Erro', `<p>${escapeHTML(safeUiError(err))}</p>`) })
        return
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show('Atualizando empresa…')
      supabaseAdapter.adminManageCorporateCompany({ company_id: cid, action: act, days: act === 'grant_days' ? 30 : null }).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (res?.ok) loadAdminCorporate(true)
        else notice('Erro', `<p>${escapeHTML(res?.error || 'Falha ao atualizar empresa.')}</p>`)
      }).catch(err => { if (typeof pageLoader !== 'undefined') pageLoader.hide(); notice('Erro', `<p>${escapeHTML(safeUiError(err))}</p>`) })
      return
    }
    const corpDelConf = e.target.closest('[data-admin-corp-confirm-del]')
    if (corpDelConf) {
      const cid = corpDelConf.dataset.adminCorpConfirmDel
      dialog.close()
      if (typeof pageLoader !== 'undefined') pageLoader.show('Excluindo empresa…')
      supabaseAdapter.adminManageCorporateCompany({ company_id: cid, action: 'delete' }).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (res?.ok) {
          adminCorpCompanies = adminCorpCompanies.filter(x => x.id !== cid)
          notice('Empresa excluída', '<p>Conta empresarial removida com sucesso.</p>')
          render()
        } else notice('Erro', `<p>${escapeHTML(res?.error || 'Falha ao excluir.')}</p>`)
      }).catch(err => { if (typeof pageLoader !== 'undefined') pageLoader.hide(); notice('Erro', `<p>${escapeHTML(safeUiError(err))}</p>`) })
      return
    }
    const corpRmEmp = e.target.closest('[data-admin-corp-rm-emp]')
    if (corpRmEmp) {
      const mid = corpRmEmp.dataset.adminCorpRmEmp
      requireAdminPassword({
        title: 'Desligar funcionário da empresa',
        desc: 'O vínculo empresarial será encerrado imediatamente e a vaga voltará para a empresa.',
        confirmLabel: 'Desligar com senha',
        onVerified: () => {
          if (typeof pageLoader !== 'undefined') pageLoader.show('Removendo funcionário…')
          supabaseAdapter.removeCompanyEmployee(mid).then(res => {
            if (typeof pageLoader !== 'undefined') pageLoader.hide()
            if (res?.ok) loadAdminCorporate(true)
            else notice('Erro', `<p>${escapeHTML(res?.error || 'Falha ao remover funcionário.')}</p>`)
          }).catch(err => { if (typeof pageLoader !== 'undefined') pageLoader.hide(); notice('Erro', `<p>${escapeHTML(safeUiError(err))}</p>`) })
        }
      })
      return
    }
    if (e.target.closest('[data-refresh-billing]')) {
      if (typeof pageLoader !== 'undefined') pageLoader.show('Carregando financeiro Asaas…')
      supabaseAdapter.getAdminBillingOverview()
        .then(res => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          if (res?.ok) { adminBilling = res; adminBillingLoaded = true; render() }
        })
        .catch(() => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          notice('Erro ao carregar', '<p>Não foi possível carregar os pagamentos agora. Tente de novo.</p>')
        })
      return
    }
    if (e.target.closest('[data-refresh-refs]')) {
      if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getAuthSession?.()) {
        notice('Faça login no Admin', '<p>Entre com sua conta administradora para carregar indicações.</p>')
        return
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show('Carregando indicações…')
      supabaseAdapter.getAdminReferralsOverview().then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (res?.ok) {
          if (res.settings) adminRefSettings = res.settings
          adminRefItems = Array.isArray(res.items) ? res.items : []
          adminRefLoaded = true; adminRefError = ''
        } else adminRefError = res?.error || 'Não foi possível carregar indicações.'
        render()
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        adminRefError = safeUiError(err, 'Não foi possível carregar as indicações agora.')
        render()
      })
      return
    }
    const refStBtn = e.target.closest('[data-ref-status]')
    if (refStBtn) {
      const id = refStBtn.dataset.refId
      const status = refStBtn.dataset.refStatus
      if (typeof pageLoader !== 'undefined') pageLoader.show('Atualizando status…')
      supabaseAdapter.adminUpdateReferralStatus(id, status).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (res?.ok) {
          const hit = adminRefItems.find(x => x.id === id)
          if (hit) hit.status = status
          render()
        } else notice('Erro', `<p>${escapeHTML(res?.error || 'Falha ao atualizar status.')}</p>`)
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        notice('Erro', `<p>${escapeHTML(safeUiError(err, 'Falha ao atualizar status.'))}</p>`)
      })
      return
    }
    if (e.target.closest('[data-refresh-push]')) {
      if (typeof supabaseAdapter === 'undefined') return
      loadPushStatus()
      if (typeof pageLoader !== 'undefined') pageLoader.show('Carregando avisos…')
      supabaseAdapter.fetchPushBroadcasts(30).then(rows => {
        pushList = rows; pushLoaded = true; pushError = ''
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        render()
      }).catch(err => {
        pushError = safeUiError(err, 'Não foi possível carregar os avisos agora.')
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        render()
      })
      return
    }
    if (e.target.closest('[data-refresh-lgpd]')) {
      if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getAuthSession?.()) {
        notice('Faça login no Admin', '<p>Entre com sua conta administradora para carregar dados de LGPD e auditoria.</p>')
        return
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show('Carregando registros LGPD…')
      Promise.all([
        supabaseAdapter.listAllPrivacyRequests().catch(() => []),
        supabaseAdapter.listAuditLogs().catch(() => [])
      ]).then(([reqs, logs]) => {
        lgpdRequests = Array.isArray(reqs) ? reqs : []
        auditLogs = Array.isArray(logs) ? logs : []
        lgpdLoaded = true
        lgpdError = ''
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        render()
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        lgpdError = safeUiError(err, 'Não foi possível carregar as solicitações LGPD agora.')
        render()
      })
      return
    }
    const refreshBiz = e.target.closest('[data-refresh-biz-accounts]')
    if (refreshBiz) {
      if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getAuthSession?.()) {
        notice('Faça login no Admin', '<p>Entre com sua conta administradora para listar os logins Business.</p>')
        return
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show('Carregando logins Business…')
      Promise.all([
        supabaseAdapter.manageMerchant({ action: 'list' }),
        supabaseAdapter.listRuleAcceptances().catch(() => [])
      ])
        .then(([res, acceptances]) => {
          bizAccounts = Array.isArray(res?.accounts) ? res.accounts : []
          ruleAcceptMap = Object.fromEntries((Array.isArray(acceptances) ? acceptances : []).map(a => [a.user_id, a.version]))
          bizAccountsError = ''
          bizAccountsLoaded = true
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          render()
        })
        .catch(err => {
          bizAccountsError = safeUiError(err)
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          render()
        })
      return
    }
    const bizSendReset = e.target.closest('[data-biz-send-reset]')?.dataset.bizSendReset
    if (bizSendReset) {
      if (typeof pageLoader !== 'undefined') pageLoader.show('Enviando e-mail de senha…')
      supabaseAdapter.manageMerchant({
        action: 'send_reset',
        email: bizSendReset,
        redirect_to: 'https://novaes-parceiros.vercel.app/#nova-senha'
      })
        .then(() => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          supabaseAdapter.logAccessEvent?.('biz_reset_sent', 'business_account', bizSendReset, {})
          notice('E-mail enviado!', `<p>Se <strong>${escapeHTML(bizSendReset)}</strong> estiver cadastrado, enviamos um link para definir uma nova senha.</p>`)
        })
        .catch(err => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          notice('Não foi possível enviar', `<p>${escapeHTML(safeUiError(err))}</p>`)
        })
      return
    }
    const bizDel = e.target.closest('[data-biz-del]')?.dataset.bizDel
    if (bizDel) {
      const acc = bizAccounts.find(a => a.user_id === bizDel)
      const label = acc ? `${acc.full_name || acc.email} (${acc.company_name || acc.store_name || 'Portal'})` : 'esta conta'
      requireAdminPassword({
        title: 'Excluir acesso Business / Empresarial',
        desc: `Você está prestes a remover definitivamente o login de <strong>${escapeHTML(label)}</strong>.`,
        confirmLabel: 'Excluir acesso com senha',
        onVerified: () => {
          if (typeof pageLoader !== 'undefined') pageLoader.show('Removendo acesso…')
          supabaseAdapter.manageMerchant({ action: 'delete', user_id: bizDel })
            .then(() => {
              bizAccounts = bizAccounts.filter(a => a.user_id !== bizDel)
              if (typeof pageLoader !== 'undefined') pageLoader.hide()
              supabaseAdapter.logAccessEvent?.('biz_account_deleted', 'business_account', bizDel, {})
              notice('Acesso removido', '<p>O login foi excluído com segurança.</p>')
              render()
            })
            .catch(err => {
              if (typeof pageLoader !== 'undefined') pageLoader.hide()
              notice('Erro ao excluir', `<p>${escapeHTML(safeUiError(err))}</p>`)
            })
        }
      })
      return
    }
    const fbRate = Number(e.target.closest('[data-fb-rate]')?.dataset.fbRate)
    if (fbRate) { fbRating = fbRate; render(); return }
    const fbFilt = e.target.closest('[data-fb-filter]')?.dataset.fbFilter
    if (fbFilt) { fbFilter = fbFilt; render(); return }
    const fbDel = e.target.closest('[data-fb-delete]')?.dataset.fbDelete
    if (fbDel) {
      requireAdminPassword({
        title: 'Excluir feedback privado',
        desc: 'Este comentário do lojista será removido permanentemente do painel.',
        confirmLabel: 'Excluir com senha',
        onVerified: () => {
          platformConfig.deleteFeedback(fbDel)
          if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.getAuthSession?.()) {
            supabaseAdapter.deleteFeedback(fbDel).catch(() => {})
          }
          render()
        }
      })
      return
    }
    if (e.target.closest('[data-lead-again]')) { leadSent = false; leadStep = 1; leadDraft = emptyLeadDraft(); render(); return }
    const newDayBtn = e.target.closest('[data-new-day]')?.dataset.newDay
    if (newDayBtn) {
      const idx = newOfferDays.indexOf(newDayBtn)
      if (idx >= 0 && newOfferDays.length > 1) newOfferDays.splice(idx, 1)
      else if (idx < 0) newOfferDays.push(newDayBtn)
      render(); return
    }
    const editDayBtn = e.target.closest('[data-edit-day]')
    if (editDayBtn) {
      const oid = editDayBtn.dataset.editDay
      const day = editDayBtn.dataset.day
      const target = offers.find(o => o.id === oid)
      if (target) {
        const cur = Array.isArray(target.allowedDays) && target.allowedDays.length ? [...target.allowedDays] : [...weekDays]
        const idx = cur.indexOf(day)
        if (idx >= 0 && cur.length > 1) cur.splice(idx, 1)
        else if (idx < 0) cur.push(day)
        platformConfig.updateOfferByOwner(oid, { allowedDays: cur })
        render()
      }
      return
    }
    const newStoreOccBtn = e.target.closest('[data-newstore-occ]')?.dataset.newstoreOcc
    if (newStoreOccBtn) {
      const idx = newStoreOcc.indexOf(newStoreOccBtn)
      if (idx >= 0) newStoreOcc.splice(idx, 1); else newStoreOcc.push(newStoreOccBtn)
      render(); return
    }
    const draftOcc = e.target.closest('[data-draft-occ]')?.dataset.draftOcc
    if (draftOcc) {
      const idx = leadDraft.occasions.indexOf(draftOcc)
      if (idx >= 0) leadDraft.occasions.splice(idx, 1); else leadDraft.occasions.push(draftOcc)
      render(); return
    }
    const storeOccBtn = e.target.closest('[data-toggle-store-occ]')
    if (storeOccBtn) {
      platformConfig.toggleBusinessOccasion(storeOccBtn.dataset.toggleStoreOcc, storeOccBtn.dataset.occKey)
      render(); return
    }
    const pickCat = e.target.closest('[data-pick-cat]')?.dataset.pickCat
    if (pickCat) { leadDraft.category = pickCat; render(); return }
    const pickIdea = e.target.closest('[data-pick-idea]')?.dataset.pickIdea
    if (pickIdea) { leadDraft.benefitIdea = pickIdea; render(); return }
    function validateWizardStep(targetStep) {
      if (targetStep > 1 && leadDraft.businessName.trim().length < 2) {
        leadStep = 1; render()
        notice('Nome da empresa', '<p>Informe o nome comercial da sua empresa para continuar.</p>')
        setTimeout(() => document.querySelector('#partnerLeadForm input[name="businessName"]')?.focus(), 100)
        return false
      }
      if (targetStep > 2) {
        const digits = String(leadDraft.whatsapp || '').replace(/\D/g, '')
        if (!leadDraft.street.trim() || !leadDraft.number.trim() || !leadDraft.neighborhood.trim() || !leadDraft.city.trim()) {
          leadStep = 2; render()
          notice('Endereço incompleto', '<p>Preencha rua, número, bairro e cidade para nossa equipe localizar sua loja.</p>')
          return false
        }
        if (leadDraft.ownerName.trim().length < 2 || digits.length < 10) {
          leadStep = 2; render()
          notice('Confira seu contato', '<p>Informe seu nome e um WhatsApp válido com DDD.</p>')
          return false
        }
      }
      return true
    }
    const nextStep = Number(e.target.closest('[data-lead-next]')?.dataset.leadNext)
    if (nextStep) {
      if (!validateWizardStep(nextStep)) return
      leadStep = nextStep; render(); return
    }
    const gotoStep = Number(e.target.closest('[data-lead-goto]')?.dataset.leadGoto)
    if (gotoStep) {
      if (gotoStep > leadStep && !validateWizardStep(gotoStep)) return
      leadStep = gotoStep; render(); return
    }
    const lFilter = e.target.closest('[data-lead-filter]')?.dataset.leadFilter
    if (lFilter) { leadFilter = lFilter; render(); return }
    const lReward = e.target.closest('[data-lead-reward]')?.dataset.leadReward
    if (lReward) {
      const lead = st.leads.find(x => x.id === lReward)
      if (!lead) return
      notice('Aceitar indicação e dar desconto', `
        <p style="margin-bottom:10px">Empresa indicada: <strong>${escapeHTML(lead.businessName)}</strong><br>Cliente que indicou: <strong>${escapeHTML(lead.ownerName || 'Cliente')}</strong>${lead.email?` (${escapeHTML(lead.email)})`:''}</p>
        <form class="pnForm" id="adminLeadRewardForm" style="margin:0;text-align:left">
          <input type="hidden" name="leadId" value="${escapeHTML(lead.id)}">
          <label>Quanto de desconto mensal você quer dar? *
            <input type="text" name="rewardText" required placeholder="Ex.: R$ 5,00/mês de desconto, 50% OFF ou 1 mês grátis">
          </label>
          <div class="pnSeatPresets" style="margin-top:6px">
            <span>Atalhos:</span>
            ${['R$ 3,00/mês','R$ 5,00/mês','R$ 10,00/mês','50% OFF','1 mês grátis'].map(p=>`<button type="button" data-reward-preset="${p}">${p}</button>`).join('')}
          </div>
          <label>Mensagem para o cliente (opcional)
            <textarea name="rewardNote" rows="2" placeholder="Ex.: Parabéns! A empresa aceitou e seu desconto já está liberado."></textarea>
          </label>
          <button type="submit" class="pnBtn pnBtnGreen pnBtnWide" style="margin-top:12px">Aceitar indicação e avisar cliente</button>
        </form>`)
      return
    }
    const rwPreset = e.target.closest('[data-reward-preset]')?.dataset.rewardPreset
    if (rwPreset) {
      const form = e.target.closest('form')
      if (form?.elements?.rewardText) form.elements.rewardText.value = `${rwPreset} de desconto`
      return
    }
    const lApprove = e.target.closest('[data-lead-approve]')?.dataset.leadApprove
    if (lApprove) {
      const created = platformConfig.convertLeadToStore(lApprove)
      notice('Lead aprovado!', created
        ? `<p><strong>${escapeHTML(created.name)}</strong> foi adicionada à lista de lojas. Agora você pode ajustar a imagem dela na aba Lojas.</p>`
        : '<p>Status atualizado para aprovado (loja já existia com este nome).</p>')
      render()
      return
    }
    const lDelete = e.target.closest('[data-lead-delete]')?.dataset.leadDelete
    if (lDelete) {
      requireAdminPassword({
        title: 'Excluir lead comercial',
        desc: 'O cadastro desta empresa interessada será removido definitivamente.',
        confirmLabel: 'Excluir lead com senha',
        onVerified: () => {
          platformConfig.deleteLead(lDelete)
          if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.getAuthSession?.()) {
            supabaseAdapter.deleteLead(lDelete).catch(() => {})
          }
          render()
        }
      })
      return
    }
    if (e.target.closest('[data-admin-action="reset"]')) {
      requireAdminPassword({
        title: 'Restaurar configurações padrão',
        desc: 'Isso restaura todas as alterações locais deste navegador para o padrão original.',
        confirmLabel: 'Restaurar com senha',
        onVerified: () => platformConfig.resetAll()
      })
      return
    }
  })

  document.addEventListener('change', e => {
    if (e.target.closest('#partnerLeadForm') && e.target.name === 'category') {
      leadDraft.category = e.target.value; render(); return
    }
    if (e.target.name === 'sendInvite' && e.target.closest('#adminCreateBizForm')) {
      adminBizSendInvite = Boolean(e.target.checked)
      const wrap = document.getElementById('adminBizPassWrap')
      if (wrap) {
        wrap.style.display = e.target.checked ? 'none' : 'block'
        const inp = wrap.querySelector('input')
        if (inp) inp.required = !e.target.checked
      }
      return
    }
    if (e.target.dataset.fbStatus) {
      platformConfig.updateFeedback(e.target.dataset.fbStatus, { status: e.target.value })
      if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.getAuthSession?.()) {
        supabaseAdapter.updateFeedback(e.target.dataset.fbStatus, { status: e.target.value }).catch(() => {})
      }
      render(); return
    }
    if (e.target.dataset.leadStatus) {
      platformConfig.updateLeadStatus(e.target.dataset.leadStatus, e.target.value)
      if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.getAuthSession?.()) {
        supabaseAdapter.updateLeadStatus(e.target.dataset.leadStatus, e.target.value).catch(() => {})
      }
      render(); return
    }
    if (e.target.id === 'adminCatFilter') { adminCatFilter = e.target.value; adminLimit = 20; render(); return }
    if(e.target.id==='bizDays'){metricsDays=Number(e.target.value);render();return}
    if (e.target.id === 'bizStoreSelect') { bizStore = e.target.value; render(); return }
    if (e.target.dataset.adminPhoto) { platformConfig.setBusinessPhoto(e.target.dataset.adminPhoto, e.target.value); render(); return }
    if (e.target.dataset.bizStorePhoto) { platformConfig.setBusinessPhoto(e.target.dataset.bizStorePhoto, e.target.value); render(); return }
    if (e.target.matches('[data-upload-hero]')) readImageFile(e.target, url => { platformConfig.updateHero({ photo: url }); render() })
    else if (e.target.matches('[data-upload-store]')) readImageFile(e.target, url => { platformConfig.setBusinessPhoto(e.target.dataset.uploadStore, url); render() })
    else if (e.target.matches('[data-upload-biz-store]')) readImageFile(e.target, url => { platformConfig.setBusinessPhoto(e.target.dataset.uploadBizStore, url); render() })
    else if (e.target.matches('[data-upload-offer]')) readImageFile(e.target, url => { platformConfig.setOfferPhoto(e.target.dataset.uploadOffer, url); render() })
    else if (e.target.id === 'bizNewPhotoFile') readImageFile(e.target, url => { pendingNewOfferPhoto = url })
    else if (e.target.id === 'adminNewStorePhoto') readImageFile(e.target, url => { pendingNewStorePhoto = url })
  })

  document.addEventListener('input', e => {
    const pushForm = e.target.closest?.('#adminPushForm')
    if (pushForm) {
      const t = document.getElementById('pushPrevTitle')
      const b = document.getElementById('pushPrevBody')
      if (t) t.textContent = pushForm.elements.title.value.trim() || 'Título da notificação'
      if (b) b.textContent = pushForm.elements.body.value.trim() || 'A prévia do aviso aparece aqui antes de enviar.'
    }
  })

  document.addEventListener('submit', e => {
    const form = e.target
    if (form.id === 'adminPwdConfirmForm') {
      e.preventDefault()
      const errEl = document.getElementById('adminPwdErr')
      const pwd = form.elements.adminPassword?.value || ''
      const pending = pendingAdminPwdAction
      if (!pending?.onVerified || !pending?.email) {
        if (errEl) { errEl.hidden = false; errEl.textContent = 'Sessão expirada. Entre novamente.' }
        return
      }
      const btn = form.querySelector('button[type="submit"]')
      if (btn) { btn.disabled = true; btn.textContent = 'Validando senha…' }
      supabaseAdapter.verifyOwnPassword(pending.email, pwd).then(ok => {
        if (!ok) {
          if (btn) { btn.disabled = false; btn.textContent = 'Confirmar com senha' }
          if (errEl) { errEl.hidden = false; errEl.textContent = 'Senha incorreta. Tente novamente.' }
          form.classList.remove('admPwdShake'); void form.offsetWidth; form.classList.add('admPwdShake')
          form.elements.adminPassword.value = ''
          form.elements.adminPassword.focus()
          return
        }
        pendingAdminPwdAction = null
        dialog.close()
        pending.onVerified()
      }).catch(() => {
        if (btn) { btn.disabled = false; btn.textContent = 'Confirmar com senha' }
        if (errEl) { errEl.hidden = false; errEl.textContent = 'Não foi possível validar a senha agora.' }
      })
      return
    }
    if (form.id === 'adminCorpVisibilityForm') {
      e.preventDefault()
      const show_plans_on_site = !!form.elements.show_plans_on_site.checked
      const allow_employee_signup = !!form.elements.allow_employee_signup.checked
      if (typeof pageLoader !== 'undefined') pageLoader.show('Salvando exibição no site…')
      supabaseAdapter.adminUpdateCorporateSettings({ show_plans_on_site, allow_employee_signup }).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (res?.ok) {
          adminCorpSettings = { show_plans_on_site: res.show_plans_on_site, allow_employee_signup: res.allow_employee_signup }
          notice('Configuração salva!', `<p>Planos no site: <strong>${res.show_plans_on_site ? 'Visíveis' : 'Ocultos'}</strong> · Código no cadastro: <strong>${res.allow_employee_signup ? 'Liberado' : 'Oculto'}</strong>.</p>`)
          render()
        } else notice('Erro', `<p>${escapeHTML(res?.error || 'Falha ao salvar.')}</p>`)
      }).catch(err => { if (typeof pageLoader !== 'undefined') pageLoader.hide(); notice('Erro', `<p>${escapeHTML(safeUiError(err))}</p>`) })
      return
    }
    if (form.id === 'adminCreateCorpForm') {
      e.preventDefault()
      const payload = {
        action: 'create_corporate_account',
        company_name: form.elements.company_name.value.trim(),
        full_name: form.elements.full_name.value.trim(),
        email: form.elements.email.value.trim().toLowerCase(),
        password: form.elements.password.value,
        send_invite: !!form.elements.send_invite.checked,
        max_seats: Number(form.elements.max_seats.value) || 10,
        days: Number(form.elements.days.value)
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show('Criando conta empresarial…')
      supabaseAdapter.manageSubscription(payload).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (res?.ok && res.company) {
          form.reset()
          loadAdminCorporate(true)
          notice('Conta Empresarial criada! 🏢', `<p>Empresa: <strong>${escapeHTML(res.company.company_name)}</strong><br>Vagas liberadas: <strong>${res.company.max_seats} funcionários</strong><br>Acesso dos colaboradores: <strong>Empresa + CPF + E-mail (sem código!)</strong></p><p><small>Quando o responsável entrar em <code>novaes-parceiros.vercel.app</code>, o <strong>Painel Empresarial (RH)</strong> já estará liberado para cadastrar os funcionários.</small></p>`)
        } else {
          notice('Não foi possível criar', `<p>${escapeHTML(res?.error || 'Verifique os dados informados.')}</p>`)
        }
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        notice('Não foi possível criar', `<p>${escapeHTML(safeUiError(err))}</p>`)
      })
      return
    }
    if (form.id === 'adminSaveCorpPlanForm') {
      e.preventDefault()
      const code = form.dataset.planCode || ''
      const price_cents = Math.round((Number(form.elements.price_brl.value) || 89.9) * 100)
      const payload = {
        code,
        name: form.elements.name.value.trim(),
        price_cents,
        max_seats: Number(form.elements.max_seats.value) || 10,
        active: !!form.elements.active.checked,
        description: form.elements.description.value.trim()
      }
      dialog.close()
      if (typeof pageLoader !== 'undefined') pageLoader.show('Salvando pacote empresarial…')
      supabaseAdapter.adminSaveCorporatePlan(payload).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (res?.ok) {
          loadAdminCorporate(true)
          notice('Pacote salvo!', '<p>Pacote empresarial atualizado com sucesso.</p>')
        } else notice('Erro', `<p>${escapeHTML(res?.error || 'Falha ao salvar pacote.')}</p>`)
      }).catch(err => { if (typeof pageLoader !== 'undefined') pageLoader.hide(); notice('Erro', `<p>${escapeHTML(safeUiError(err))}</p>`) })
      return
    }
    if (form.id === 'adminEditCorpCompForm') {
      e.preventDefault()
      const company_id = form.dataset.corpId
      const company_name = form.elements.company_name.value.trim()
      const max_seats = Math.max(1, Number(form.elements.max_seats.value) || 30)
      const features = {
        can_manage_employees: Boolean(form.elements.feat_employees?.checked),
        can_bulk_import: Boolean(form.elements.feat_bulk?.checked),
        can_view_plan: Boolean(form.elements.feat_plan?.checked)
      }
      dialog.close()
      if (typeof pageLoader !== 'undefined') pageLoader.show('Salvando limite e menu da empresa…')
      supabaseAdapter.adminManageCorporateCompany({ company_id, action: 'edit', company_name, max_seats, features }).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (res?.ok) {
          const hitAcc = bizAccounts.find(x => x.company_id === company_id)
          if (hitAcc) {
            hitAcc.company_name = company_name
            hitAcc.max_seats = max_seats
            hitAcc.features = features
          }
          loadAdminCorporate(true)
          notice('Empresa atualizada!', `<p>Limite de <strong>${max_seats} funcionários</strong> e permissões do menu atualizados para <strong>${escapeHTML(company_name)}</strong>.</p>`)
          render()
        } else notice('Erro', `<p>${escapeHTML(res?.error || 'Falha ao editar empresa.')}</p>`)
      }).catch(err => { if (typeof pageLoader !== 'undefined') pageLoader.hide(); notice('Erro', `<p>${escapeHTML(safeUiError(err))}</p>`) })
      return
    }
    if (form.id === 'corpPortalAddEmpForm') {
      e.preventDefault()
      if (!bizCorpData?.id) return
      const full_name = form.elements.fullName.value.trim()
      const cpfRaw = form.elements.cpf.value.trim()
      const email = form.elements.email.value.trim().toLowerCase()
      const phone = form.elements.phone?.value?.trim() || ''
      const department = form.elements.department?.value?.trim() || ''
      if (!isValidCpfJs(cpfRaw)) {
        notice('CPF inválido', '<p>Confira os 11 dígitos do CPF do funcionário. O sistema valida matematicamente o CPF para impedir cadastros incorretos.</p>')
        form.elements.cpf.focus()
        return
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show('Validando CPF e gerando credencial individual…')
      supabaseAdapter.corpAddEmployee({
        company_id: bizCorpData.id,
        full_name,
        cpf: cpfRaw,
        email,
        phone,
        department
      }).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        form.reset()
        const sess = getSession()
        if (sess) loadBizCorporateDashboard(sess, true)
        if (res.auto_activated) {
          notice('Funcionário ativado imediatamente! ✅', `<p><strong>${escapeHTML(full_name)}</strong> (CPF <strong>${escapeHTML(res.employee?.cpf || formatCpfInput(cpfRaw))}</strong>) já possuía conta com o e-mail <strong>${escapeHTML(email)}</strong> e recebeu o benefício de <strong>${escapeHTML(bizCorpData.company_name)}</strong> na hora (${res.seats_used}/${res.max_seats} vagas).</p>`)
        } else {
          const directMsg = `Olá ${full_name}! Seu benefício Novaes Connect pela empresa ${bizCorpData.company_name} já está liberado! Acesse https://novaes-connect.vercel.app/#ativar-empresa, escolha "${bizCorpData.company_name}", digite seu CPF e o e-mail ${email} e crie sua senha (não precisa de código!).`
          const waUrl = buildEmpWaUrl(phone, directMsg)
          notice('Funcionário cadastrado! ✅', `
            <p><strong>${escapeHTML(full_name)}</strong> · CPF: <strong>${escapeHTML(res.employee?.cpf || formatCpfInput(cpfRaw))}</strong> · E-mail: <strong>${escapeHTML(email)}</strong></p>
            <p class="pnHint" style="margin:10px 0"><strong>Sem código!</strong> Basta o colaborador acessar <code>#ativar-empresa</code>, escolher <strong>${escapeHTML(bizCorpData.company_name)}</strong>, informar o CPF e este e-mail e criar a senha. Nos próximos acessos ele entra normal com e-mail e senha.</p>
            <div style="display:grid;gap:8px;margin-top:12px">
              <a class="pnWaBtn" style="justify-content:center;padding:11px 14px" href="${waUrl}" target="_blank" rel="noopener noreferrer">Avisar no WhatsApp do funcionário</a>
              <button type="button" class="pnBtnGhost pnBtnWide pnNoMargin" data-copy-text="${escapeHTML(directMsg)}">Copiar mensagem de boas-vindas</button>
            </div>`)
        }
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        notice('Não foi possível cadastrar', `<p>${escapeHTML(safeUiError(err))}</p>`)
      })
      return
    }
    if (form.id === 'corpPortalBulkEmpForm') {
      e.preventDefault()
      if (!bizCorpData?.id) return
      const rawText = String(form.elements.bulkLines.value || '').trim()
      const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
      if (!lines.length) return
      const items = []
      const badLines = []
      lines.forEach((line, idx) => {
        const parts = line.includes(';') ? line.split(';') : line.includes('\t') ? line.split('\t') : line.split(',')
        const [nm, cp, em, ph, dep] = parts.map(s => String(s || '').trim())
        if (!nm || !isValidCpfJs(cp) || !em || !em.includes('@')) {
          badLines.push(`Linha ${idx + 1} (${nm || line.slice(0, 28)}): verifique Nome, CPF válido e E-mail.`)
        } else {
          items.push({ full_name: nm, cpf: cp, email: em.toLowerCase(), phone: ph || '', department: dep || '' })
        }
      })
      if (badLines.length) {
        notice('Corrija as linhas antes de importar', `<p>Encontramos dados inválidos na lista:</p><ul style="margin:8px 0 0;padding-left:18px;font-size:13px">${badLines.slice(0, 8).map(b => `<li>${escapeHTML(b)}</li>`).join('')}</ul>`)
        return
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show(`Importando ${items.length} funcionário(s)…`)
      supabaseAdapter.corpBulkAddEmployees({ company_id: bizCorpData.id, items }).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        form.reset()
        const sess = getSession()
        if (sess) loadBizCorporateDashboard(sess, true)
        const errsHtml = Array.isArray(res.errors) && res.errors.length
          ? `<p style="margin-top:8px;color:#981b3b"><strong>Não importados (${res.errors.length}):</strong><br>${res.errors.slice(0, 6).map(escapeHTML).join('<br>')}</p>`
          : ''
        notice('Importação concluída! 📋', `<p><strong>${res.added_count || 0} colaborador(es)</strong> registrados com sucesso (${res.auto_activated_count || 0} ativados automaticamente e ${res.pending_count || 0} com credencial individual gerada na lista da equipe).</p>${errsHtml}`)
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        notice('Não foi possível importar', `<p>${escapeHTML(safeUiError(err))}</p>`)
      })
      return
    }
    if(form.id==='bizShowcase'){
      e.preventDefault()
      if(getSession()?.role!=='business'||!bizStore)return
      const payload=Object.fromEntries(new FormData(form))
      payload.sponsored=form.elements.sponsored.checked
      if(['website','menu','orders'].some(k=>payload[k]&&!shopWebLink(payload[k])))return notice('Confira os links','Use endereços HTTPS sem usuário ou senha.')
      if(!platformConfig.savePreview(bizStore,payload))return notice('Sem espaço','Não foi possível guardar a prévia.')
      const target=offers.find(o=>o.name===bizStore&&!o.hiddenByAdmin)
      if(target)navigate('#empresa/'+target.id)
      else notice('Prévia salva localmente','Ative uma oferta para visualizar sua vitrine.')
      return
    }
    if(form.dataset.bizEdit||form.id==='bizNewOffer'){
      const start=form.elements.allowedStart.value,end=form.elements.allowedEnd.value
      if((start||end)&&(!start||!end||start>=end)){
        e.preventDefault()
        return notice('Confira o horário','Preencha início e fim no mesmo dia, com o início antes do fim.')
      }
    }
    if (form.id === 'adminRefSettingsForm') {
      e.preventDefault()
      const payload = {
        enabled: !!form.elements.enabled.checked,
        goal_count: Number(form.elements.goal_count.value) || 8,
        reward_days: Number(form.elements.reward_days.value) || 30,
        reward_label: form.elements.reward_label.value.trim() || '1 mês grátis'
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show('Salvando regras de indicação…')
      supabaseAdapter.adminUpdateReferralSettings(payload).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (res?.ok) {
          adminRefSettings = { enabled: res.enabled, goal_count: res.goal_count, reward_days: res.reward_days, reward_label: res.reward_label }
          adminRefError = ''
          notice('Regras salvas! 🎉', `<p>Meta atual: <strong>${res.goal_count} amigos = ${escapeHTML(res.reward_label)}</strong> (${res.enabled?'Ativo':'Pausado'}).</p>`)
          render()
        } else {
          adminRefError = res?.error || 'Falha ao salvar regras.'
          notice('Erro', `<p>${escapeHTML(adminRefError)}</p>`)
          render()
        }
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        notice('Erro', `<p>${escapeHTML(safeUiError(err, 'Não foi possível concluir agora. Tente de novo.'))}</p>`)
      })
      return
    }
    if (form.id === 'adminPushForm') {
      e.preventDefault()
      const payload = {
        title: form.elements.title.value.trim(),
        body: form.elements.body.value.trim(),
        target_url: form.elements.target_url.value,
        kind: form.elements.kind.value,
        city: form.elements.city?.value?.trim() || '',
        neighborhood: form.elements.neighborhood?.value?.trim() || '',
        event_type: 'manual'
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show('Enviando aviso…')
      supabaseAdapter.sendAdminPush(payload).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (res?.broadcast) pushList.unshift(res.broadcast)
        if (typeof res?.vapid_configured === 'boolean') pushStatus.vapid_configured = res.vapid_configured
        if (typeof res?.subscriptions_count === 'number') pushStatus.subscriptions_count = res.subscriptions_count
        pushLoaded = true; pushError = ''
        form.reset()
        adminSuccessFx({
          title: 'Notificação disparada!',
          subtitle: res?.note || 'Aviso publicado com sucesso para os clientes.'
        })
        render()
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        pushError = safeUiError(err, 'Não foi possível enviar o aviso agora.')
        notice('Não foi possível enviar', `<p>${escapeHTML(pushError)}</p>`)
        render()
      })
      return
    }
    if (form.id === 'acceptPartnerRulesForm') {
      e.preventDefault()
      const sess = getSession()
      if (!sess) return
      markRulesAccepted(sess.email)
      if (sess.supabaseUid && typeof supabaseAdapter !== 'undefined') {
        supabaseAdapter.acceptPartnerRules(sess.supabaseUid, bizStore, rulesVer()).catch(() => {})
      }
      render()
      return
    }
    if (form.dataset.roleRecover) {
      e.preventDefault()
      const role = form.dataset.roleRecover
      const email = form.elements.email.value.trim()
      if (typeof pageLoader !== 'undefined') pageLoader.show('Enviando link de recuperação…')
      supabaseAdapter.sendPasswordReset(email, `${location.origin}/#nova-senha`)
        .then(() => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          form.reset()
          notice('E-mail enviado!', `<p>Se <strong>${escapeHTML(email)}</strong> estiver cadastrado, enviamos um link para criar sua nova senha.</p>`)
          navigate(role === 'admin' ? '#login-admin' : '#login-business')
        })
        .catch(() => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          form.reset()
          notice('Solicitação recebida', '<p>Se este e-mail estiver cadastrado, enviaremos um link para criar uma nova senha.</p>')
          navigate(role === 'admin' ? '#login-admin' : '#login-business')
        })
      return
    }
    if (form.id === 'newPasswordForm') {
      e.preventDefault()
      const p1 = form.elements.password.value
      const p2 = form.elements.confirmPassword.value
      if (p1 !== p2) {
        notice('Senhas diferentes', '<p>Digite exatamente a mesma senha nos dois campos.</p>')
        return
      }
      if (p1.length < 8 || !/[A-Za-zÀ-ÿ]/.test(p1) || !/\d/.test(p1)) {
        notice('Senha fraca', '<p>Use pelo menos 8 caracteres, com letra e número.</p>')
        return
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show('Salvando nova senha…')
      const isInvite = typeof supabaseAdapter !== 'undefined' && supabaseAdapter.getRecoveryType?.() === 'invite'
      supabaseAdapter.updateOwnPassword(p1)
        .then(() => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          form.reset()
          notice(isInvite ? 'Conta ativada!' : 'Senha atualizada!',
            isInvite
              ? '<p>Sua senha foi criada com sucesso! Entre agora no <strong>Painel do Lojista (Business)</strong> com seu e-mail e a senha que você acabou de definir.</p>'
              : '<p>Sua nova senha foi salva com sucesso. Você já pode entrar na sua conta.</p>')
          navigate('#login-business')
        })
        .catch(err => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          notice('Não foi possível salvar', `<p>${escapeHTML(safeUiError(err))}</p>`)
        })
      return
    }
    if (form.id === 'adminEditMemberForm') {
      e.preventDefault()
      const user_id = form.dataset.memberId
      const payload = {
        action: 'edit_profile',
        user_id,
        full_name: form.elements.fullName.value.trim(),
        phone: form.elements.phone.value.trim(),
        city: form.elements.city.value.trim(),
        neighborhood: form.elements.neighborhood.value.trim()
      }
      dialog.close()
      if (typeof pageLoader !== 'undefined') pageLoader.show('Salvando alterações…')
      supabaseAdapter.manageSubscription(payload)
        .then(() => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          const item = adminMembers.find(m => m.user_id === user_id)
          if (item) Object.assign(item, { full_name: payload.full_name, phone: payload.phone, city: payload.city, neighborhood: payload.neighborhood })
          notice('Associado atualizado!', '<p>Os dados do cliente foram salvos.</p>')
          render()
        })
        .catch(err => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          notice('Erro ao salvar', `<p>${escapeHTML(safeUiError(err))}</p>`)
        })
      return
    }
    if (form.dataset.lgpdReply) {
      e.preventDefault()
      const id = form.dataset.lgpdReply
      const admin_response = form.elements.response.value.trim()
      const status = form.elements.status.value
      const patch = {
        admin_response,
        status,
        resolved_at: status === 'done' ? new Date().toISOString() : null
      }
      supabaseAdapter.updatePrivacyRequest(id, patch)
        .then(() => {
          const item = lgpdRequests.find(r => r.id === id)
          if (item) Object.assign(item, patch)
          supabaseAdapter.logAccessEvent?.('lgpd_request_updated', 'privacy_request', id, { status })
          notice('Resposta salva', '<p>O titular verá a atualização no protocolo em <strong>Meu Perfil → Meus dados (LGPD)</strong>.</p>')
          render()
        })
        .catch(err => notice('Erro ao salvar', `<p>${escapeHTML(safeUiError(err))}</p>`))
      return
    }
    if (form.id === 'adminCreateBizForm') {
      e.preventDefault()
      if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getAuthSession?.()) {
        notice('Faça login no Admin', '<p>Entre com sua conta administradora para criar logins no Portal Parceiros.</p>')
        return
      }
      const isCorp = adminBizCreateType === 'corporate'
      const sendInvite = Boolean(form.elements.sendInvite?.checked)
      const payload = {
        action: 'create',
        account_type: isCorp ? 'corporate' : 'merchant',
        full_name: form.elements.fullName.value.trim(),
        email: form.elements.email.value.trim().toLowerCase(),
        password: sendInvite ? '' : (form.elements.password?.value || ''),
        send_invite: sendInvite,
        redirect_to: 'https://novaes-parceiros.vercel.app/#nova-senha'
      }
      if (isCorp) {
        payload.company_name = form.elements.companyName.value.trim()
        payload.max_seats = Math.max(1, Number(form.elements.maxSeats.value) || 30)
        payload.days = Number(form.elements.days.value)
        payload.features = {
          can_manage_employees: Boolean(form.elements.feat_employees?.checked),
          can_bulk_import: Boolean(form.elements.feat_bulk?.checked),
          can_view_plan: Boolean(form.elements.feat_plan?.checked)
        }
      } else {
        payload.store_name = form.elements.storeName.value
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show(sendInvite ? 'Enviando convite por e-mail…' : (isCorp ? 'Criando conta Empresarial…' : 'Criando login do Lojista…'))
      supabaseAdapter.manageMerchant(payload)
        .then(res => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          form.reset()
          if (isCorp) adminBizSendInvite = false
          bizAccounts = bizAccounts.filter(a => a.user_id !== res.user_id)
          bizAccounts.unshift({
            user_id: res.user_id,
            full_name: payload.full_name,
            email: payload.email,
            account_type: isCorp ? 'corporate' : 'merchant',
            store_name: isCorp ? '' : payload.store_name,
            company_id: res.company?.id || null,
            company_name: res.company?.company_name || payload.company_name || '',
            max_seats: res.company?.max_seats || payload.max_seats || 0,
            seats_used: 0,
            features: res.company?.features || payload.features || null
          })
          if (isCorp) loadAdminCorporate(true)
          supabaseAdapter.logAccessEvent?.(isCorp ? 'corp_account_created' : 'biz_account_created', 'business_account', payload.email, {
            type: payload.account_type,
            target: isCorp ? payload.company_name : payload.store_name,
            max_seats: payload.max_seats || null
          })
          adminSuccessFx({
            title: isCorp ? 'Conta Empresarial criada!' : 'Login do Lojista criado!',
            subtitle: isCorp ? `${payload.company_name} · ${payload.max_seats} vagas liberadas` : `${payload.store_name} · ${payload.email}`,
            highlightId: res.user_id
          })
          notice(isCorp ? 'Conta Empresarial criada!' : 'Login do Lojista criado!', isCorp
            ? `<p>Empresa: <strong>${escapeHTML(payload.company_name)}</strong><br>Limite travado em: <strong>${payload.max_seats} funcionários</strong><br>Modo de acesso: <strong>Empresa + CPF + E-mail (sem código!)</strong></p><p>${sendInvite ? `Enviamos convite para <strong>${escapeHTML(payload.email)}</strong> criar a senha.` : `Acesso liberado para <strong>${escapeHTML(payload.email)}</strong> com a senha definida.`} A empresa entra em <code>https://novaes-parceiros.vercel.app/</code> e cadastra cada funcionário com Nome, CPF e E-mail.</p>`
            : (sendInvite
              ? `<p>Enviamos um convite para <strong>${escapeHTML(payload.email)}</strong> criar a própria senha e entrar em <code>https://novaes-parceiros.vercel.app/</code>.</p>`
              : `<p><strong>${escapeHTML(payload.email)}</strong> já pode entrar em <code>https://novaes-parceiros.vercel.app/</code> com a senha definida.</p>`))
          render()
        })
        .catch(err => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          bizAccountsError = safeUiError(err)
          notice('Não foi possível criar', `<p>${escapeHTML(safeUiError(err))}</p>`)
          render()
        })
      return
    }
    if (form.dataset.bizPass) {
      e.preventDefault()
      const user_id = form.dataset.bizPass
      const password = form.elements.newPassword.value
      if (typeof pageLoader !== 'undefined') pageLoader.show('Alterando senha…')
      supabaseAdapter.manageMerchant({ action: 'update_password', user_id, password })
        .then(() => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          form.reset()
          supabaseAdapter.logAccessEvent?.('biz_password_updated', 'business_account', user_id, {})
          notice('Senha atualizada!', '<p>O lojista já pode entrar com a nova senha em <code>https://novaes-parceiros.vercel.app/</code>.</p>')
        })
        .catch(err => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          notice('Erro ao trocar senha', `<p>${escapeHTML(safeUiError(err))}</p>`)
        })
      return
    }
    if (form.dataset.grantBiz) {
      e.preventDefault()
      const email = form.elements.bizEmail.value.trim()
      if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getAuthSession?.()) {
        notice('Faça login no Admin', '<p>Entre com sua conta administradora para liberar acessos Business.</p>')
        return
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show('Liberando acesso Business…')
      supabaseAdapter.grantBusinessAccess(email)
        .then(msg => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          form.reset()
          notice('Acesso liberado!', `<p>${escapeHTML(typeof msg==='string'?msg:'Permissão Business concedida para '+email)}</p><p>O lojista já pode entrar em <code>https://novaes-parceiros.vercel.app/</code>.</p>`)
        })
        .catch(err => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          notice('Não foi possível liberar', `<p>${escapeHTML(safeUiError(err))}</p>`)
        })
      return
    }
    if (form.id === 'bizFeedbackForm') {
      e.preventDefault()
      const sess = getSession()
      const created = platformConfig.addFeedback({
        storeName: bizStore,
        authorEmail: sess?.email || '',
        topic: form.elements.topic.value,
        rating: fbRating,
        message: form.elements.message.value
      })
      if (!created) return
      form.reset()
      fbRating = 5
      if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.getAuthSession?.()) {
        supabaseAdapter.insertFeedback(created).catch(() => {})
      }
      notice('Comentário enviado!', '<p>Sua sugestão foi enviada em particular para a equipe NovaesWeb. Obrigado por ajudar a melhorar a plataforma!</p>')
      render()
      return
    }
    if (form.dataset.fbReply) {
      e.preventDefault()
      platformConfig.updateFeedback(form.dataset.fbReply, { adminReply: form.elements.reply.value.trim() })
      if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.getAuthSession?.()) {
        supabaseAdapter.updateFeedback(form.dataset.fbReply, { admin_reply: form.elements.reply.value.trim() }).catch(() => {})
      }
      notice('Resposta salva', '<p>O lojista verá sua resposta privada na aba Sugestões do painel Business.</p>')
      render()
      return
    }
    if (form.id === 'adminLeadRewardForm') {
      e.preventDefault()
      const leadId = form.elements.leadId.value
      const rewardText = form.elements.rewardText.value.trim()
      const rewardNote = form.elements.rewardNote.value.trim()
      const lead = platformConfig.state.leads.find(x => x.id === leadId)
      if (!lead) return
      platformConfig.updateLeadStatus(leadId, 'approved')
      const digits = String(lead.whatsapp || '').replace(/\D/g, '')
      const waNum = digits.startsWith('55') ? digits : '55' + digits
      const msg = `Olá ${lead.ownerName || ''}! 🎉 Indicação aceita no Novaes Connect! A empresa *${lead.businessName}* entrou para o clube e você ganhou *${rewardText}* ao mês!${rewardNote ? ' ' + rewardNote : ''}`
      const waUrl = digits ? `https://wa.me/${waNum}?text=${encodeURIComponent(msg)}` : ''
      if (dialog.open) dialog.close()
      if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.updateLeadStatus && !String(leadId).startsWith('lead-')) {
        supabaseAdapter.updateLeadStatus(leadId, 'approved').catch(() => {})
      }
      adminSuccessFx({ title: 'Indicação aceita!', subtitle: `Desconto de ${rewardText} registrado para ${lead.ownerName || 'o cliente'}.` })
      notice('Indicação aceita! 🎉', `
        <p>A indicação de <strong>${escapeHTML(lead.ownerName || 'cliente')}</strong> para <strong>${escapeHTML(lead.businessName)}</strong> foi marcada como <strong>Aprovada</strong>.</p>
        <p class="pnHint" style="margin:10px 0"><strong>Prêmio / desconto definido:</strong> ${escapeHTML(rewardText)}</p>
        <div style="display:grid;gap:8px;margin-top:12px">
          ${waUrl ? `<a class="pnWaBtn" style="justify-content:center;padding:11px 14px" href="${waUrl}" target="_blank" rel="noopener noreferrer">Enviar aviso no WhatsApp do cliente</a>` : ''}
          <button type="button" class="pnBtnGhost pnBtnWide pnNoMargin" data-copy-text="${escapeHTML(msg)}">Copiar mensagem de desconto</button>
        </div>`)
      render()
      return
    }
    if (form.id === 'storeSignupForm') {
      e.preventDefault()
      const lead = {
        businessName: form.elements.businessName.value.trim(),
        category: form.elements.category?.value || 'Cadastro de Loja',
        city: form.elements.city.value.trim(),
        neighborhood: form.elements.neighborhood.value.trim(),
        street: 'A combinar',
        number: 's/n',
        ownerName: form.elements.ownerName.value.trim(),
        whatsapp: form.elements.whatsapp.value.trim(),
        benefitIdea: form.elements.benefitIdea?.value.trim() || 'A definir com a loja',
        notes: `[LOJA - QUER ENTRAR NO CLUBE] ${form.elements.notes?.value.trim() || ''}`.trim(),
        occasions: []
      }
      if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.isConfigured()) {
        supabaseAdapter.insertLead(lead).then(() => notice('Cadastro da loja enviado! 🏪', `<p>Recebemos o pedido de <strong>${escapeHTML(lead.businessName)}</strong> para entrar grátis no clube! A equipe NovaesWeb vai falar com você pelo WhatsApp.</p>`)).catch(() => notice('Não foi possível enviar', '<p>Tente de novo em instantes.</p>'))
      } else {
        platformConfig.addLead(lead)
        notice('Cadastro registrado! 🏪', `<p>Recebemos o pedido de <strong>${escapeHTML(lead.businessName)}</strong>!</p>`)
      }
      form.reset()
      return
    }
    if (form.id === 'companyBenefitForm' || form.id === 'companyReferForm') {
      e.preventDefault()
      const kind = form.elements.kind?.value || 'empresa'
      const isRef = form.id === 'companyReferForm'
      const lead = {
        businessName: form.elements.businessName.value.trim(),
        category: isRef ? 'Indicação de empresa' : 'Benefício empresarial',
        city: form.elements.city?.value.trim() || 'Nova Santa Rita, RS',
        neighborhood: 'Centro',
        street: 'A combinar',
        number: 's/n',
        ownerName: form.elements.ownerName.value.trim(),
        whatsapp: form.elements.whatsapp.value.trim(),
        email: form.elements.email?.value.trim() || '',
        benefitIdea: isRef
          ? (kind === 'loja' ? 'Indicação de loja parceira' : 'Indicação de empresa (benefício RH)')
          : (kind === 'convenio' ? 'Convênio 20% para funcionários' : 'Empresa paga as vagas'),
        notes: isRef
          ? `[INDICAÇÃO DE CLIENTE] ${form.elements.notes?.value.trim() || 'Enviada pelo perfil do cliente'}`
          : `[EMPRESA - BENEFÍCIO FUNCIONÁRIOS] ${form.elements.notes?.value.trim() || ''}`.trim(),
        occasions: []
      }
      if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.isConfigured()) {
        supabaseAdapter.insertLead(lead).then(() => notice('Indicação enviada! 🎉', `<p>Recebemos sua indicação de <strong>${escapeHTML(lead.businessName)}</strong>! Se a empresa aceitar entrar no Novaes Connect, nossa equipe vai liberar seu desconto mensal e te avisar pelo WhatsApp.</p>`)).catch(() => notice('Não foi possível enviar', '<p>Tente de novo em instantes.</p>'))
      } else {
        platformConfig.addLead(lead)
        notice('Indicação registrada! 🎉', `<p>Se <strong>${escapeHTML(lead.businessName)}</strong> aceitar entrar no clube, você ganha desconto mensal!</p>`)
      }
      form.reset()
      return
    }
    if (form.id === 'partnerLeadForm') {
      e.preventDefault()
      if(leadStep!==3){
        form.querySelector('[data-lead-next]')?.click()
        return
      }
      if(form.dataset.sending)return
      const created = platformConfig.addLead(leadDraft)
      if (!created) {
        notice('Confira os dados', '<p>Volte aos passos anteriores e confira nome da empresa, endereço e WhatsApp com DDD.</p>')
        return
      }
      form.dataset.sending='1'
      form.querySelector('[type=submit]').disabled=true
      const finish=ok=>{
        leadRemote=ok
        leadSent=true
        if(form.isConnected) render()
      }
      if(typeof supabaseAdapter!=='undefined' && supabaseAdapter.isConfigured()){
        supabaseAdapter.insertLead(created).then(res=>finish(res?.ok!==false)).catch(()=>finish(false))
      }else finish(false)
      return
    }
    if (form.dataset.roleLogin) {
      e.preventDefault()
      const role = form.dataset.roleLogin
      const email = form.elements.email.value.trim()
      const password = form.elements.password.value
      const store = form.elements.store?.value || ''
      if (role === 'business') {
        try {
          if (form.elements.remember?.checked) localStorage.setItem('novaes.rememberBizEmail', email)
          else localStorage.removeItem('novaes.rememberBizEmail')
        } catch {}
      } else if (role === 'admin') {
        try {
          if (form.elements.remember?.checked) localStorage.setItem('novaes.rememberAdminEmail', email)
          else localStorage.removeItem('novaes.rememberAdminEmail')
        } catch {}
      }
      if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.isConfigured()) {
        const wait = panelLockLeft()
        if (wait > 0) {
          authFx.play('error')
          showPanelLoginError(form, `Muitas tentativas. Espere ${wait} segundo${wait===1?'':'s'} e tente de novo.`)
          return
        }
        authFx.play('submit')
        if (typeof pageLoader !== 'undefined') pageLoader.show(role === 'admin' ? 'Validando acesso Admin…' : 'Validando seu acesso…', 'Conectando com segurança ao servidor…')
        supabaseAdapter.signIn(email, password)
          .then(async auth => {
            const roles = await supabaseAdapter.getUserRoles(auth?.user?.id).catch(() => [])
            if (!roles.includes(role)) {
              if (typeof pageLoader !== 'undefined') pageLoader.hide()
              await supabaseAdapter.signOut()
              authFx.play('error')
              authFx.flashCard(form, 'isShake')
              showPanelLoginError(form, 'Esta conta não tem permissão para este portal.')
              return
            }
            if (typeof pageLoader !== 'undefined') pageLoader.show(role === 'admin' ? 'Abrindo Painel Admin…' : 'Abrindo seu painel…', 'Sincronizando seus dados…')
            let resolvedStore = store || auth?.user?.user_metadata?.store_name || ''
            let accountType = 'merchant'
            if (role === 'business' && auth?.user?.id) {
              const [link, accepted, corpDash] = await Promise.all([
                supabaseAdapter.getMyBusinessLink?.(auth.user.id).catch(() => null),
                supabaseAdapter.hasAcceptedPartnerRules?.(auth.user.id, rulesVer()).catch(() => false),
                supabaseAdapter.getMyCorporateDashboard?.().catch(() => null)
              ])
              if (link?.store_name) resolvedStore = link.store_name
              if (accepted) markRulesAccepted(email)
              bizCorpData = corpDash?.owned_company || null
              bizCorpCheckedUid = auth.user.id
              const hasCorp = Boolean(bizCorpData)
              const hasStore = Boolean(link?.store_name)
              accountType = hasCorp && hasStore ? 'both' : hasCorp ? 'corporate' : 'merchant'
              if (accountType === 'corporate') resolvedStore = ''
              bizPortalMode = 'auto'
            }
            clearPanelFails()
            setSession({ role, email, store: resolvedStore, accountType, supabaseUid: auth?.user?.id || '' })
            supabaseAdapter.logAccessEvent?.(role === 'admin' ? 'admin_login' : 'business_login', 'panel', role, {})
            if (role === 'admin') await platformConfig.syncAdminDataFromSupabase()
            authFx.play('success')
            authFx.flashCard(form, 'isSuccess')
            form.reset()
            setTimeout(() => {
              navigate(role === 'admin' ? '#admin' : '#business')
              if (typeof pageLoader !== 'undefined') pageLoader.hide(280)
            }, 220)
          })
          .catch(err => {
            if (typeof pageLoader !== 'undefined') pageLoader.hide()
            authFx.play('error')
            authFx.flashCard(form, 'isShake')
            const msg = friendlyPanelLoginError(err)
            if (!/conexão|internet/i.test(msg)) bumpPanelFails()
            const wait = panelLockLeft()
            showPanelLoginError(form, wait > 0 ? `Muitas tentativas. Espere ${wait} segundos e tente de novo.` : msg)
          })
        return
      }
      authFx.play('success')
      authFx.flashCard(form, 'isSuccess')
      setSession({ role, email, store })
      form.reset()
      setTimeout(() => navigate(role === 'admin' ? '#admin' : '#business'), 220)
      return
    }
    if (form.id === 'adminPlansForm') {
      e.preventDefault()
      const monthlyCents = Math.round(Number(form.elements.monthly.value) * 100)
      const annualCents = Math.round(Number(form.elements.annual.value) * 100)
      const firstMonthPromoCents = Math.round((Number(form.elements.firstMonthPromo?.value) || 0) * 100)
      const freeCouponsLimit = Number(form.elements.freeLimit.value)
      const monthlyCouponCap = Math.max(1, Math.min(60, Number(form.elements.monthlyCouponCap?.value) || 6))
      const storeMonthlyLimit = Math.max(1, Math.min(8, Number(form.elements.storeMonthlyLimit?.value) || 1))
      platformConfig.updatePlans({ monthlyCents, annualCents, firstMonthPromoCents, freeCouponsLimit, monthlyCouponCap, storeMonthlyLimit })
      if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.getAuthSession?.()) {
        Promise.all([
          supabaseAdapter.updatePlanPrice('individual_monthly', monthlyCents),
          supabaseAdapter.updatePlanPrice('individual_annual', annualCents),
          supabaseAdapter.updatePlanPrice('employee_monthly', Math.round(monthlyCents * 0.8)),
          supabaseAdapter.updatePlanPrice('family_monthly', Math.round(monthlyCents * 0.9)),
          supabaseAdapter.updatePlanPrice('trial_15', firstMonthPromoCents || 490),
          supabaseAdapter.updatePlatformSettings({ free_coupons_limit: freeCouponsLimit, first_month_promo_cents: firstMonthPromoCents, intro_trial_cents: firstMonthPromoCents, intro_trial_days: 15, monthly_coupon_cap: monthlyCouponCap, store_monthly_limit: storeMonthlyLimit })
        ]).catch(err => console.warn('Supabase plans update:', err.message))
      }
      notice('Regras salvas', '<p>Os valores, o 1º cupom grátis e o limite mensal de cupons foram atualizados.</p>')
      adminSuccessFx({ title: 'Regras e preços salvos!', subtitle: 'Atualizados no painel e no site.' })
      render()
    } else if (form.id === 'adminHeroForm') {
      e.preventDefault()
      const title = form.elements.heroTitle.value
      const subtitle = form.elements.heroSubtitle.value
      platformConfig.updateHero({ title, subtitle, photo: form.elements.heroPhoto.value })
      if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.getAuthSession?.()) {
        supabaseAdapter.updatePlatformSettings({ hero_title: title, hero_subtitle: subtitle }).catch(() => {})
      }
      notice('Banner atualizado', '<p>A página inicial já exibe o novo banner.</p>')
      render()
    } else if (form.id === 'adminCatForm') {
      e.preventDefault()
      if (platformConfig.addCategory(form.elements.catName.value)) { form.reset(); render() }
      else notice('Categoria já existe', '<p>Escolha outro nome.</p>')
    } else if (form.id === 'adminNewStoreForm') {
      e.preventDefault()
      const created = platformConfig.addStoreByAdmin({
        name: form.elements.name.value,
        category: form.elements.category.value,
        city: form.elements.city.value,
        neighborhood: form.elements.neighborhood.value,
        address: form.elements.address.value,
        openHour: form.elements.openHour.value,
        closeHour: form.elements.closeHour.value,
        description: form.elements.description.value,
        occasions: [...newStoreOcc],
        photo: pendingNewStorePhoto || form.elements.photo.value
      })
      pendingNewStorePhoto = ''
      newStoreOcc = ['familia', 'amigos']
      if (created) {
        adminTab = 'stores'
        adminSelectedStore = created.name
        // v98: Notifica automaticamente clientes do bairro sobre NOVA loja cadastrada
        if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.sendAdminPush) {
          supabaseAdapter.sendAdminPush({
            title: `Nova loja${created.neighborhood ? ` em ${created.neighborhood}` : ''}!`,
            body: `${created.name} (${created.category}) acabou de entrar no Novaes Connect!`,
            target_url: '#explorar',
            kind: 'offers',
            city: created.city || '',
            neighborhood: created.neighborhood || '',
            event_type: 'new_store'
          }).catch(() => {})
        }
        notice('Loja adicionada', `<p><strong>${escapeHTML(created.name)}</strong> foi cadastrada e clientes do bairro ${escapeHTML(created.neighborhood||'')} serão notificados da novidade.</p>`)
        adminSuccessFx({ title: 'Loja cadastrada!', subtitle: `${created.name} já aparece na sua lista.` })
        render()
      } else {
        notice('Nome já cadastrado', '<p>Já existe uma loja com esse nome.</p>')
      }
    } else if (form.id === 'partnerPayForm') {
      e.preventDefault()
      const payload = {
        invoice_type: form.elements.invoice_type.value,
        company_id: form.elements.company_id.value || undefined,
        store_name: form.elements.store_name.value || undefined,
        cpf_cnpj: form.elements.cpf_cnpj.value.trim(),
        name: form.elements.name.value.trim(),
        email: form.elements.email.value.trim(),
        billing_type: form.elements.billing_type.value || 'PIX'
      }
      if (dialog.open) dialog.close()
      if (typeof pageLoader !== 'undefined') pageLoader.show('Gerando fatura no Asaas…')
      supabaseAdapter.createPartnerMonthlyInvoice(payload).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        const inv = res?.invoice
        if (payload.invoice_type === 'store_vip' && bizStore) loadPartnerInvoicesForBiz(bizStore)
        if (payload.invoice_type === 'corporate' && bizCorpData?.id) loadPartnerInvoicesForCorp(bizCorpData.id)
        if (payload.billing_type === 'PIX' && res?.pix_qr_image) {
          const expMs = res?.expires_at ? new Date(res.expires_at).getTime() : (Date.now() + 5 * 60000)
          const fmtLeft = ms => {
            const s = Math.max(0, Math.floor(ms / 1000))
            return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`
          }
          notice('Pague com Pix · Limite de 5 minutos', `
            <div style="text-align:center" id="partnerPixBox">
              <div class="ckExpiryBox" style="text-align:left;margin-bottom:10px">
                <div class="ckExpiryTop"><span>⏳ Expira em:</span><strong id="partnerPixCountdown">${fmtLeft(expMs - Date.now())}</strong></div>
                <div class="ckExpiryBar" id="partnerPixBar"><i style="width:100%"></i></div>
                <small>Após 5 minutos sem pagamento, esta fatura expira e some dos pendentes.</small>
              </div>
              <p style="margin-bottom:8px">Escaneie o QR Code abaixo ou copie o código Pix:</p>
              <img src="data:image/png;base64,${res.pix_qr_image}" alt="QR Code Pix" style="width:200px;height:200px;border-radius:12px;border:1px solid #e2e8f0;margin:0 auto 10px;display:block">
              <textarea readonly rows="3" style="width:100%;font-size:11px;padding:8px;border:1px solid #cbd5e1;border-radius:10px">${escapeHTML(res.pix_payload||'')}</textarea>
              <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:10px">
                <button type="button" class="pnBtn pnBtnGreen pnNoMargin" data-copy-text="${escapeHTML(res.pix_payload||'')}">Copiar Pix</button>
                <button type="button" class="pnBtnGhost pnNoMargin" data-verify-partner-inv="${escapeHTML(inv?.id||'')}">Já paguei · verificar</button>
              </div>
              <small style="display:block;color:#64748b;margin-top:8px">Verificando automaticamente a cada 4 segundos…</small>
            </div>`)
          stopPartnerPayPolling()
          if (inv?.id) {
            partnerCountdownTimer = setInterval(() => {
              const box = document.getElementById('partnerPixBox')
              if (!box) { stopPartnerPayPolling(); return }
              const rem = expMs - Date.now()
              const t = box.querySelector('#partnerPixCountdown')
              const br = box.querySelector('#partnerPixBar i')
              if (t) t.textContent = fmtLeft(rem)
              if (br) br.style.width = `${Math.max(0, Math.min(100, (rem / 300000) * 100))}%`
              if (rem <= 0) {
                stopPartnerPayPolling()
                supabaseAdapter.expirePartnerMonthlyInvoice?.(inv.id)
                notice('Tempo esgotado (5 minutos)', '<p>Esta fatura expirou e foi removida dos pendentes. Clique em <strong>Pagar fatura do mês</strong> para gerar uma nova quando quiser!</p>')
                if (bizStore) loadPartnerInvoicesForBiz(bizStore)
                if (bizCorpData?.id) loadPartnerInvoicesForCorp(bizCorpData.id)
              }
            }, 1000)
            partnerPayTimer = setInterval(() => {
              if (!document.getElementById('partnerPixBox')) { stopPartnerPayPolling(); return }
              supabaseAdapter.verifyPartnerMonthlyInvoice(inv.id).then(chk => {
                if (chk?.status === 'paid') {
                  stopPartnerPayPolling()
                  notice('Pagamento confirmado! 🎉', '<p>Sua fatura mensal foi confirmada automaticamente e seu ciclo foi renovado por +31 dias!</p>')
                  if (bizStore) loadPartnerInvoicesForBiz(bizStore)
                  if (bizCorpData?.id) loadPartnerInvoicesForCorp(bizCorpData.id)
                }
              }).catch(() => {})
            }, 4000)
          }
        } else if (res?.invoice_url) {
          notice('Fatura gerada no Asaas!', `<p>Clique abaixo para concluir o pagamento com segurança:</p><p style="margin-top:10px"><a class="pnBtn pnBtnGreen pnBtnWide" href="${escapeHTML(res.invoice_url)}" target="_blank" rel="noopener noreferrer">Abrir fatura segura Asaas</a></p>`)
        }
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        notice('Não foi possível gerar a fatura', `<p>${escapeHTML(safeUiError(err))}</p>`)
      })
      return
    } else if (form.id === 'adminStoreGovForm') {
      e.preventDefault()
      const storeName = form.dataset.govStore
      const payload = {
        business_name: storeName,
        auto_approve: !!form.elements.auto_approve?.checked,
        client_club_enabled: !!form.elements.client_club_enabled?.checked,
        client_club_seats: Number(form.elements.client_club_seats?.value ?? 30) || 0,
        client_club_plan_code: form.elements.client_club_plan_code?.value || 'vip-30'
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show('Salvando controles da loja…')
      supabaseAdapter.saveStoreApprovalSetting(payload).then(row => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (dialog.open) dialog.close()
        adminStoreSettingsMap[String(storeName||'').trim().toLowerCase()] = row || payload
        adminStoreSettingsLoaded = true
        adminSuccessFx({ title: 'Controles salvos!', subtitle: payload.client_club_enabled ? `Meus Clientes VIP liberado (${payload.client_club_seats} vagas).` : 'Configurações de revisão atualizadas.' })
        render()
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        notice('Não foi possível salvar', `<p>${escapeHTML(safeUiError(err))}</p>`)
      })
      return
    }
    if (form.id === 'adminPartnerVipPlanForm') {
      e.preventDefault()
      const payload = {
        code: form.elements.code.value || 'vip-30',
        name: form.elements.name.value.trim(),
        price_cents: Math.round((Number(form.elements.price.value) || 0) * 100),
        included_seats: Number(form.elements.included_seats.value) || 30,
        description: form.elements.description.value.trim(),
        features: String(form.elements.features.value || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean),
        visible_to_merchants: !!form.elements.visible_to_merchants?.checked,
        active: true
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show('Salvando plano Meus Clientes VIP…')
      supabaseAdapter.savePartnerClientPlan(payload).then(row => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        partnerVipPlans = [row || payload]
        adminSuccessFx({ title: 'Plano Meus Clientes VIP salvo!', subtitle: 'Já aparece atualizado dentro do painel dos lojistas.' })
        render()
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        notice('Não foi possível salvar o plano', `<p>${escapeHTML(safeUiError(err))}</p>`)
      })
      return
    }
    if (form.id === 'apvReviewForm') {
      e.preventDefault()
      const subId = form.elements.subId.value
      const decision = form.elements.decision.value
      const feedback = form.elements.feedback.value.trim()
      const tags = [...form.querySelectorAll('input[name="tags"]:checked')].map(el => el.value)
      if (dialog.open) dialog.close()
      if (typeof pageLoader !== 'undefined') pageLoader.show(decision==='rejected'?'Registrando recusa…':'Enviando pedido de ajustes…')
      supabaseAdapter.reviewOfferSubmission(subId, { status: decision, admin_feedback: feedback, feedback_tags: tags })
        .then(row => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          const idx = adminApprovals.findIndex(s => s.id === subId)
          if (idx >= 0 && row) adminApprovals[idx] = row
          adminSuccessFx({
            title: decision === 'rejected' ? 'Publicação recusada' : 'Pedido de ajuste enviado!',
            subtitle: 'O lojista já vê seu retorno dentro do portal Parceiros.'
          })
          render()
        }).catch(err => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          notice('Não foi possível enviar', `<p>${escapeHTML(safeUiError(err))}</p>`)
        })
      return
    }
    if (form.id === 'bizAddVipForm') {
      e.preventDefault()
      if (!bizStore) return
      const cpfVal = form.elements.cpf.value.trim()
      if (!isValidCpfJs(cpfVal)) {
        notice('CPF inválido', '<p>Confira os 11 dígitos do CPF do cliente.</p>')
        return
      }
      const payload = {
        store_name: bizStore,
        full_name: form.elements.full_name.value.trim(),
        cpf: cpfVal,
        email: form.elements.email.value.trim().toLowerCase(),
        phone: form.elements.phone.value.trim(),
        note: form.elements.note.value.trim()
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show('Cadastrando cliente VIP…')
      supabaseAdapter.addPartnerVipClient(payload).then(res => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        form.reset()
        loadBizModerationAndVip(bizStore, false)
        const isAct = res?.status === 'active'
        notice(isAct ? 'Cliente VIP ativado! 🎉' : 'Vaga VIP criada! 🎟️', isAct
          ? `<p><strong>${escapeHTML(payload.full_name)}</strong> já tinha conta no app e foi ativado automaticamente (${res.seats_used}/${res.max_seats} vagas).</p>`
          : `<p>Envie este código individual para <strong>${escapeHTML(payload.full_name)}</strong>:</p><p style="font-size:20px;font-weight:900;letter-spacing:1px;text-align:center;margin:10px 0">${escapeHTML(res?.invite_code || '')}</p><p style="font-size:12.5px;color:#5f5470">Uso único vinculado ao CPF informado (${res.seats_used}/${res.max_seats} vagas ocupadas).</p>`)
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        notice('Não foi possível cadastrar', `<p>${escapeHTML(safeUiError(err))}</p>`)
      })
      return
    }
    if (form.dataset.bizEdit) {
      e.preventDefault()
      const offerId = form.dataset.bizEdit
      const curOffer = offers.find(o => o.id === offerId)
      const usageLimit = form.elements.usageLimit?.value || 'monthly'
      const editPayload = {
        discount: Math.max(1, Math.min(90, Number(form.elements.discount.value) || 10)),
        min: Math.max(0, Number(form.elements.min.value) || 0),
        terms: form.elements.terms.value.trim(),
        products: form.elements.products.value.trim(),
        rule: form.elements.rule.value.trim(),
        usageLimit,
        limit: limitLabelOf(usageLimit),
        allowedDays: Array.isArray(curOffer?.allowedDays) && curOffer.allowedDays.length ? [...curOffer.allowedDays] : [...weekDays],
        allowedStart: form.elements.allowedStart?.value || '',
        allowedEnd: form.elements.allowedEnd?.value || '',
        allowGroup: form.elements.allowGroup ? form.elements.allowGroup.checked : true,
        first: form.elements.first.checked,
        photo: curOffer?.photo || ''
      }
      const prevPayload = curOffer ? {
        discount: curOffer.discount,
        min: curOffer.min || 0,
        terms: curOffer.terms,
        products: curOffer.products,
        rule: curOffer.rule,
        usageLimit: inferLimitCode(curOffer),
        allowedDays: curOffer.allowedDays || [...weekDays],
        allowedStart: curOffer.allowedStart || '',
        allowedEnd: curOffer.allowedEnd || ''
      } : null
      if (bizStoreSetting?.auto_approve || !supabaseAdapter?.getAuthSession?.()) {
        platformConfig.updateOfferByOwner(offerId, editPayload)
        if (bizStoreSetting?.auto_approve && supabaseAdapter?.getAuthSession?.()) {
          supabaseAdapter.submitOfferForApproval({
            business_name: bizStore, offer_id: offerId, action_type: 'edit', payload: editPayload, previous_payload: prevPayload
          }).then(r => { if (r) supabaseAdapter.reviewOfferSubmission(r.id, { status: 'approved', admin_feedback: 'Auto-aprovada (publicação direta)' }).catch(() => {}) }).catch(() => {})
        }
        notice('Alterações salvas!', '<p>Publicação direta ativa — as mudanças já estão atualizadas.</p>')
        render()
        return
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show('Enviando alteração para revisão…')
      supabaseAdapter.submitOfferForApproval({
        business_name: bizStore,
        offer_id: offerId,
        action_type: 'edit',
        payload: editPayload,
        previous_payload: prevPayload
      }).then(row => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        if (row) bizSubmissions.unshift(row)
        notice('Alteração enviada para aprovação! ⏳', `<p>Sua edição de <strong>${escapeHTML(bizStore)}</strong> foi enviada para análise da <strong>NovaesWeb</strong>. Assim que aprovada, ela entra no ar automaticamente.</p>`)
        render()
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        notice('Não foi possível enviar', `<p>${escapeHTML(safeUiError(err))}</p>`)
      })
    } else if (form.id === 'bizNewOffer') {
      e.preventDefault()
      const usageLimit = form.elements.usageLimit?.value || 'once'
      const newPayload = {
        discount: Math.max(1, Math.min(90, Number(form.elements.discount.value) || 20)),
        min: Math.max(0, Number(form.elements.min.value) || 0),
        terms: form.elements.terms.value.trim(),
        products: form.elements.products.value.trim() || 'Itens selecionados',
        rule: form.elements.rule.value.trim() || 'Apresente o QR Code antes do pagamento.',
        usageLimit,
        limit: limitLabelOf(usageLimit),
        allowedDays: [...newOfferDays],
        allowedStart: form.elements.allowedStart?.value || '',
        allowedEnd: form.elements.allowedEnd?.value || '',
        allowGroup: form.elements.allowGroup ? form.elements.allowGroup.checked : true,
        photo: pendingNewOfferPhoto || form.elements.photo.value,
        first: form.elements.first.checked
      }
      const isResub = !!bizResubmitSubId
      const resubId = bizResubmitSubId
      const autoOn = !!bizStoreSetting?.auto_approve
      if (!supabaseAdapter?.getAuthSession?.() || autoOn) {
        const created = platformConfig.addOfferByOwner(bizStore, newPayload)
        if (autoOn && supabaseAdapter?.getAuthSession?.()) {
          supabaseAdapter.submitOfferForApproval({
            business_name: bizStore, action_type: 'new', payload: newPayload
          }).then(r => { if (r) supabaseAdapter.reviewOfferSubmission(r.id, { status: 'approved', admin_feedback: 'Auto-aprovada (publicação direta)' }).catch(() => {}) }).catch(() => {})
        }
        pendingNewOfferPhoto = ''
        newOfferDays = [...weekDays]
        bizResubmitSubId = ''
        bizResubmitOfferId = ''
        if (created) {
          bizTab = 'offers'
          notice('Promoção publicada! 🎉', `<p><strong>${created.discount}% OFF</strong> — ${escapeHTML(created.terms)} já está ativa.</p>`)
          render()
        }
        return
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show(isResub ? 'Reenviando para revisão…' : 'Enviando para aprovação…')
      const req = isResub
        ? supabaseAdapter.resubmitOfferForApproval(resubId, newPayload)
        : supabaseAdapter.submitOfferForApproval({ business_name: bizStore, action_type: 'new', payload: newPayload })
      req.then(row => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        pendingNewOfferPhoto = ''
        newOfferDays = [...weekDays]
        bizResubmitSubId = ''
        bizResubmitOfferId = ''
        if (row) {
          const i = bizSubmissions.findIndex(s => s.id === row.id)
          if (i >= 0) bizSubmissions[i] = row
          else bizSubmissions.unshift(row)
        }
        bizTab = 'offers'
        notice(isResub ? 'Reenviada para aprovação! ⏳' : 'Enviada para aprovação! ⏳', `<p>A equipe <strong>NovaesWeb</strong> recebeu <strong>${escapeHTML(bizStore)} · ${newPayload.discount}% OFF ${escapeHTML(newPayload.terms)}</strong> na fila de <strong>Aprovações</strong>. Você acompanha o status (e eventuais ajustes pedidos) na aba <strong>Promoções</strong>.</p>`)
        render()
      }).catch(err => {
        if (typeof pageLoader !== 'undefined') pageLoader.hide()
        notice('Não foi possível enviar', `<p>${escapeHTML(safeUiError(err))}</p>`)
      })
    } else if (form.id === 'bizValidateForm') {
      e.preventDefault()
      const cleanCode = String(form.elements.code.value || '').replace(/\D/g, '')
      if (cleanCode.length !== 6) {
        authFx.play('error')
        notice('Código inválido', '<p>Digite os 6 dígitos exibidos no celular do cliente.</p>')
        return
      }
      if (typeof pageLoader !== 'undefined') pageLoader.show('Verificando código…')
      supabaseAdapter.previewLiveQr(cleanCode)
        .then(res => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          if (!res?.ok) {
            authFx.play('error')
            bizPreviewToken = null
            notice('Código recusado', `<p>${escapeHTML(res?.message || 'Não foi possível validar este código.')}</p>`)
            render()
            return
          }
          authFx.play('tick')
          bizPreviewToken = res
          bizLastReceipt = null
          render()
        })
        .catch(() => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          authFx.play('error')
          notice('Erro de conexão', '<p>Não foi possível consultar o servidor agora.</p>')
        })
    } else if (form.id === 'bizConfirmRedeemForm') {
      e.preventDefault()
      if (!bizPreviewToken) return
      const isPrize = bizPreviewToken.token_kind && bizPreviewToken.token_kind !== 'coupon'
      const amount = isPrize ? 0 : Number(form.elements.amount.value)
      if (!isPrize && (!Number.isFinite(amount) || amount <= 0)) return
      const originalCents = Math.round(amount * 100)
      if (typeof pageLoader !== 'undefined') pageLoader.show('Confirmando utilização…')
      supabaseAdapter.redeemLiveQr(bizPreviewToken.numeric_code, originalCents)
        .then(res => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          if (!res?.ok) {
            authFx.play('error')
            notice('Não foi possível confirmar', `<p>${escapeHTML(res?.message || 'Verifique o código e tente novamente.')}</p>`)
            bizPreviewToken = null
            render()
            return
          }
          authFx.play('success')
          bizLastReceipt = res
          bizPreviewToken = null
          bizMetricsLoaded = false
          render()
        })
        .catch(() => {
          if (typeof pageLoader !== 'undefined') pageLoader.hide()
          authFx.play('error')
          notice('Erro ao confirmar', '<p>Não foi possível concluir a validação agora.</p>')
        })
    }
  })

  return {
    admin,
    business,
    'seja-parceiro': partnerSignup,
    'beneficio-empresa': companyBenefitSignup,
    'login-admin': () => roleLogin('admin'),
    'login-business': () => roleLogin('business'),
    'recuperar-admin': () => roleRecover('admin'),
    'recuperar-business': () => roleRecover('business'),
    'nova-senha': newPasswordScreen
  }
})()
