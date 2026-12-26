/* Novaes Connect — Notificações reais (Desktop, Chrome, Android PWA) + Som + Toast */
const novaesNotify = (() => {
  const PREF_KEY = 'novaes.notifyPrefs'
  const INBOX_KEY = 'novaes.notifyInbox'
  const OPT_DISMISSED_KEY = 'novaes.notifyOptDismissed'
  const WATCH_KEY = 'novaes.favoriteOffers'
  const DRAFT_KEY = 'novaes.companyDrafts'
  const LOCAL_SUGGESTIONS = 'novaes.companySuggestions'

  const isClientPortal = () => {
    const mode = document.documentElement.dataset.portal || 'full'
    return mode === 'full' || mode === 'cliente'
  }

  const defaultPrefs = {
    sound: true,
    vibrate: true,
    offers: true,
    favorites: true,
    account: true
  }

  function loadPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem(PREF_KEY) || '{}')
      const merged = { ...defaultPrefs, ...saved }
      if (!localStorage.getItem('novaes.favSmartOn')) {
        merged.favorites = true
        localStorage.setItem('novaes.favSmartOn', '1')
        localStorage.setItem(PREF_KEY, JSON.stringify(merged))
      }
      return merged
    } catch {
      return { ...defaultPrefs }
    }
  }
  function savePrefs(p) {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(p)) } catch {}
  }

  let prefs = loadPrefs()
  let swReg = null
  let deferredInstall = null
  let audioCtx = null

  function isDemoAlert(item) {
    const id = String(item?.id || '')
    return id === 'welcome-notif' || id.startsWith('promo-')
  }

  function isRouletteAlert(item) {
    const title = String(item?.title || '')
    const body = String(item?.body || '')
    const url = String(item?.url || '')
    return /roleta/i.test(title) || /roleta/i.test(body) || url === '#roleta'
  }

  function keepInboxItem(item) {
    return item && !isDemoAlert(item) && !isRouletteAlert(item)
  }

  function loadInbox() {
    try {
      const saved = JSON.parse(localStorage.getItem(INBOX_KEY) || 'null')
      if (Array.isArray(saved)) {
        const clean = saved.filter(keepInboxItem)
        if (clean.length !== saved.length) saveInbox(clean)
        return clean
      }
    } catch {}
    return []
  }
  function saveInbox(items) {
    try { localStorage.setItem(INBOX_KEY, JSON.stringify(items.slice(0, 30))) } catch {}
  }

  let inbox = []
  const ensureInbox = () => {
    if (!inbox.length) inbox = loadInbox()
    const clean = inbox.filter(keepInboxItem)
    if (clean.length !== inbox.length) {
      inbox = clean
      saveInbox(inbox)
    }
    return inbox
  }

  const supported = () => typeof window !== 'undefined' && 'Notification' in window
  const permission = () => (supported() ? Notification.permission : 'unsupported')
  const unreadCount = () => ensureInbox().filter(i => !i.read).length

  function timeAgo(ts) {
    const min = Math.max(1, Math.round((Date.now() - ts) / 60000))
    if (min < 2) return 'Agora'
    if (min < 60) return `${min} min`
    const h = Math.round(min / 60)
    if (h < 24) return `${h} h`
    return `${Math.round(h / 24)} d`
  }

  // Chime agradável via Web Audio API (sem arquivos externos, compatível com CSP)
  function playChime() {
    if (!prefs.sound) return
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext
      if (!Ctx) return
      if (!audioCtx) audioCtx = new Ctx()
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {})
      const now = audioCtx.currentTime
      const notes = [
        { freq: 659.25, t: 0, dur: 0.14, gain: 0.11 },   // E5
        { freq: 880.00, t: 0.11, dur: 0.22, gain: 0.12 }, // A5
        { freq: 1174.66, t: 0.23, dur: 0.34, gain: 0.08 } // D6
      ]
      for (const n of notes) {
        const osc = audioCtx.createOscillator()
        const g = audioCtx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(n.freq, now + n.t)
        g.gain.setValueAtTime(0.0001, now + n.t)
        g.gain.exponentialRampToValueAtTime(n.gain, now + n.t + 0.02)
        g.gain.exponentialRampToValueAtTime(0.0001, now + n.t + n.dur)
        osc.connect(g)
        g.connect(audioCtx.destination)
        osc.start(now + n.t)
        osc.stop(now + n.t + n.dur + 0.02)
      }
    } catch {}
    if (prefs.vibrate && navigator.vibrate) {
      try { navigator.vibrate([120, 60, 120]) } catch {}
    }
  }

  function ensureToastStack() {
    let el = document.querySelector('.nfToastStack')
    if (!el) {
      el = document.createElement('div')
      el.className = 'nfToastStack'
      el.setAttribute('aria-live', 'polite')
      document.body.appendChild(el)
    }
    return el
  }

  function showToast(title, body, url = '#avisos') {
    const stack = ensureToastStack()
    const card = document.createElement('div')
    card.className = 'nfToast'
    const esc = typeof escapeHTML === 'function' ? escapeHTML : (s => String(s))
    card.innerHTML = `
      <img src="assets/icon-192.png" alt="">
      <div class="nfToastBody">
        <strong>${esc(title)}</strong>
        <span>${esc(body)}</span>
      </div>
      <button type="button" class="nfToastClose" aria-label="Fechar">×</button>
      <span class="nfToastBar"></span>`
    const close = () => {
      card.classList.add('isOut')
      setTimeout(() => card.remove(), 220)
    }
    card.addEventListener('click', e => {
      if (e.target.closest('.nfToastClose')) { close(); return }
      close()
      if (url && typeof navigate === 'function') navigate(url.startsWith('#') ? url : '#avisos')
    })
    stack.appendChild(card)
    setTimeout(close, 5400)
  }

  async function showNativeNotification(title, body, url = '/#avisos', tag = 'novaes-alert') {
    if (!supported() || Notification.permission !== 'granted') return false
    const cleanUrl = url.startsWith('#') ? '/' + url : url
    const opts = {
      body,
      icon: 'assets/icon-192.png',
      badge: 'assets/icon-192.png',
      tag,
      renotify: true,
      silent: !prefs.sound,
      vibrate: prefs.vibrate ? [120, 60, 120] : undefined,
      data: { url: cleanUrl }
    }
    try {
      const reg = swReg || (navigator.serviceWorker && await navigator.serviceWorker.getRegistration())
      if (reg && reg.showNotification) {
        await reg.showNotification(title, opts)
        return true
      }
    } catch {}
    try {
      const n = new Notification(title, opts)
      n.onclick = () => {
        window.focus()
        if (url && typeof navigate === 'function') navigate(url.startsWith('#') ? url : '#avisos')
        n.close()
      }
      return true
    } catch {
      return false
    }
  }

  function updateBellBadges() {
    const count = unreadCount()
    document.querySelectorAll('.notify').forEach(btn => {
      let badge = btn.querySelector('.notifyBadge')
      if (count > 0) {
        if (!badge) {
          badge = document.createElement('span')
          badge.className = 'notifyBadge'
          badge.setAttribute('aria-label', `${count} não lidas`)
          btn.appendChild(badge)
        }
        badge.textContent = count > 9 ? '9+' : String(count)
      } else if (badge) {
        badge.remove()
      }
    })
  }

  async function push({ title, body, url = '#avisos', kind = 'account', tag, silentToast = false, id, event_type }) {
    if (!isClientPortal()) return
    if (isRouletteAlert({ title, body, url })) return
    if (isUpdateNoiseAlert({ title, body, event_type })) return
    const items = ensureInbox()
    if (id && items.some(i => i.id === id)) return
    if (kind === 'offers' && !prefs.offers) return
    if (kind === 'account' && !prefs.account) return

    items.unshift({
      id: id || ('n-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
      kind,
      title,
      body,
      url,
      ts: Date.now(),
      read: false
    })
    saveInbox(items)
    updateBellBadges()

    if (!silentToast) showToast(title, body, url)
    playChime()
    await showNativeNotification(title, body, url, tag || ('novaes-' + kind))
  }

  function markAllRead() {
    const items = ensureInbox()
    items.forEach(i => { i.read = true })
    saveInbox(items)
    updateBellBadges()
    if (typeof supabaseAdapter !== 'undefined' && supabaseAdapter.markMyNotificationsRead && supabaseAdapter.getAuthSession?.()?.access_token) {
      supabaseAdapter.markMyNotificationsRead().catch(() => {})
    }
  }

  async function syncAccountInbox() {
    if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getMyNotifications || !supabaseAdapter.getAuthSession?.()?.access_token) return
    try {
      const res = await supabaseAdapter.getMyNotifications()
      if (!res?.ok || !Array.isArray(res.items)) return
      const items = ensureInbox().filter(keepInboxItem)
      const known = new Set(items.map(i => String(i.id)))
      let changed = items.length !== ensureInbox().length
      res.items.slice().reverse().forEach(row => {
        if (isRouletteAlert(row)) return
        const id = 'acct-' + row.id
        if (known.has(id)) return
        known.add(id)
        items.unshift({
          id,
          kind: row.kind || 'account',
          title: row.title,
          body: row.body,
          url: row.url || '#avisos',
          ts: Date.parse(row.created_at) || Date.now(),
          read: !!row.read
        })
        changed = true
      })
      if (changed) {
        inbox = items
        saveInbox(items)
        updateBellBadges()
        if (typeof main !== 'undefined' && main.matches('.avisos') && typeof render === 'function') render()
      }
    } catch {}
  }

  function markRead(id) {
    const items = ensureInbox()
    const hit = items.find(i => i.id === id)
    if (hit && !hit.read) {
      hit.read = true
      saveInbox(items)
      updateBellBadges()
    }
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
    const rawData = window.atob(base64)
    const outputArray = new Uint8Array(rawData.length)
    for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i)
    return outputArray
  }

  function isUpdateNoiseAlert(item) {
    if (!item) return true
    const et = String(item.event_type || '').toLowerCase()
    if (['store_update', 'offer_edit', 'showcase', 'edit', 'update'].includes(et)) return true
    const txt = `${item.title || ''} ${item.body || ''}`.toLowerCase()
    return /dados da loja atualizados|promo[cç][aã]o atualizada|alterou regra|alterou hor[aá]rio|vitrine atualizada/.test(txt)
  }

  function normGeoClient(v) {
    return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
  }

  function getClientGeo() {
    const rawCity = typeof city !== 'undefined' && city && city !== (typeof nationwide !== 'undefined' ? nationwide : 'Todo o Brasil') ? String(city) : ''
    const rawDistrict = typeof district !== 'undefined' && district ? String(district) : ''
    if (rawDistrict.includes('||')) {
      const [dNb, dCity] = rawDistrict.split('||')
      return {
        city: (dCity || rawCity || '').trim(),
        neighborhood: (dNb || '').trim()
      }
    }
    return { city: rawCity.trim(), neighborhood: rawDistrict.trim() }
  }

  function matchesClientGeo(row) {
    const geo = getClientGeo()
    const rc = normGeoClient(row?.city || '')
    const rn = normGeoClient(row?.neighborhood || '')
    if (!rc && !rn) return true
    const cc = normGeoClient(geo.city)
    const cn = normGeoClient(geo.neighborhood)
    if (!cc && !cn) return true
    if (rc && cc && rc !== cc) return false
    if (rn && cn && rn !== cn) return false
    return true
  }

  async function ensurePushSubscribed() {
    if (!isClientPortal() || !supported() || Notification.permission !== 'granted') return false
    const vapidKey = window.NOVAES_SUPABASE_CONFIG?.vapidPublicKey || ''
    if (!vapidKey || typeof supabaseAdapter === 'undefined' || !supabaseAdapter.registerPushSubscription) return false
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false
    try {
      const reg = swReg || await navigator.serviceWorker.ready
      if (!reg?.pushManager) return false
      let sub = await reg.pushManager.getSubscription()
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey)
        })
      }
      const json = sub.toJSON ? sub.toJSON() : null
      if (!json?.endpoint || !json?.keys?.p256dh || !json?.keys?.auth) return false
      const geo = getClientGeo()
      await supabaseAdapter.registerPushSubscription({
        endpoint: json.endpoint,
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
        userAgent: navigator.userAgent || '',
        city: geo.city,
        neighborhood: geo.neighborhood
      })
      return true
    } catch {
      return false
    }
  }

  function syncLocationSubscription() {
    if (isClientPortal() && supported() && Notification.permission === 'granted') {
      ensurePushSubscribed().catch(() => {})
    }
  }

  async function requestPermission() {
    if (!supported()) {
      showToast('Navegador sem suporte', 'Use Chrome, Edge ou instale o app no Android para receber alertas.')
      return 'unsupported'
    }
    try {
      const res = await Notification.requestPermission()
      if (res === 'granted') {
        try { localStorage.setItem(OPT_DISMISSED_KEY, '1') } catch {}
        await ensurePushSubscribed()
        playChime()
        await showNativeNotification(
          'Notificações ativadas!',
          'Você vai receber somente novas lojas cadastradas e novas promoções ativas do seu bairro.',
          '/#avisos',
          'novaes-enabled'
        )
        showToast('Notificações ativadas!', 'Tudo pronto no seu dispositivo.', '#avisos')
      } else if (res === 'denied') {
        showToast('Permissão bloqueada', 'Libere as notificações no cadeado do navegador para ativar.')
      }
      return res
    } catch {
      return 'denied'
    }
  }

  async function sendTest() {
    const item = {
      title: 'Novaes Connect · Teste concluído',
      body: 'Som, aviso interno e notificação do dispositivo funcionando perfeitamente!',
      url: '#avisos',
      kind: 'account',
      tag: 'novaes-test-' + Date.now()
    }
    await push(item)
    if (supported() && Notification.permission !== 'granted') {
      showToast('Dica', 'Clique em "Ativar notificações" acima para receber fora da aba.', '#avisos')
    }
  }

  function isStandalone() {
    return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true
  }
  function isIos() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent || '')
  }

  async function promptInstall() {
    if (deferredInstall) {
      try {
        deferredInstall.prompt()
        await deferredInstall.userChoice
        deferredInstall = null
        if (typeof render === 'function') render()
      } catch {}
    } else if (isIos()) {
      if (typeof notice === 'function') {
        notice('Instalar no iPhone', '<p>No Safari, toque em <strong>Compartilhar</strong> (ícone da seta para cima) e depois em <strong>Adicionar à Tela de Início</strong>.</p><p>Depois abra o app pela tela inicial para ativar as notificações.</p>')
      }
    } else {
      if (typeof notice === 'function') {
        notice('Instalar no Android ou PC', '<p>No menu do Chrome (<strong>⋮</strong>), toque em <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong> para usar o Novaes Connect como app.</p>')
      }
    }
  }

  function optInBarHtml() {
    if (!isClientPortal() || !supported() || permission() !== 'default') return ''
    try { if (localStorage.getItem(OPT_DISMISSED_KEY) === '1') return '' } catch {}
    return `<div class="nfOptBar" role="region" aria-label="Ativar notificações">
      <img src="assets/icon-192.png" alt="">
      <div><strong>Ativar avisos e som?</strong><small>Receba promoções e confirmação de pagamento no celular ou PC.</small></div>
      <button type="button" class="nfOptGo" data-nf="enable">Ativar</button>
      <button type="button" class="nfOptNo" data-nf="dismissOpt" aria-label="Fechar">×</button>
    </div>`
  }

  // A primeira leitura cria a referência. Alterações posteriores aparecem só na central.
  function checkFavorites(reset = false) {
    if (!isClientPortal() || !prefs.favorites) return
    let known
    try { known = JSON.parse(localStorage.getItem(WATCH_KEY) || 'null') } catch {}
    const old = new Map(Array.isArray(known) ? known.filter(Array.isArray) : [])
    const key = o => o.businessId || JSON.stringify([o.name, o.city, o.address])
    const saved = new Set(offers.filter(o => favorites.has(o.id)).map(key))
    const next = new Map()
    for (const store of saved) {
      const previous = old.get(store)
      const ids = new Set(Array.isArray(previous) ? previous : [])
      for (const o of offers) {
        if (key(o) !== store || o.hiddenByAdmin || o.active === false || ids.has(o.id)) continue
        ids.add(o.id)
        if (!reset && previous) {
          const id = 'favorite-' + o.id
          const items = ensureInbox()
          if (items.some(n => n.id === id)) continue
          items.unshift({ id, title: 'Nova oferta · ' + o.name, body: deal(o),
            kind: 'favorites', url: '#oferta/' + o.id, ts: Date.now(), read: false })
          items.length = Math.min(items.length, 30)
          saveInbox(items)
        }
      }
      next.set(store, [...ids])
    }
    try { localStorage.setItem(WATCH_KEY, JSON.stringify([...next])) } catch {}
    updateBellBadges()
  }

  function drafts() {
    try {
      const list = JSON.parse(localStorage.getItem(DRAFT_KEY))
      if (Array.isArray(list)) return list.filter(s => typeof s === 'string').slice(0, 10)
    } catch {}
    return []
  }
  function suggestScreen() {
    const list = drafts()
    return `<div class="nfPage nfSuggest">
      <div class="nfHead"><div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><button type="button" class="nvBackBtn" data-action="back" aria-label="Voltar">${typeof icon==='function'?icon('back'):'←'}<span>Voltar</span></button><h1 style="margin:0">Sugira uma empresa</h1></div><a class="nfMarkBtn" href="#explorar">Explorar</a></div>
      <p>Qual estabelecimento da sua cidade você gostaria de ver com desconto no <strong>Novaes Connect</strong>? Envie sua sugestão para nossa equipe convidar a loja.</p>
      <form class="nfCard" id="nfSuggestion">
        <label>Nome da empresa<input name="company" required maxlength="90" placeholder="Ex.: Pizzaria da Praça"></label>
        <label>Cidade e estado<input name="town" required maxlength="90" value="${escapeHTML(city === 'Todo o Brasil' ? '' : city)}" placeholder="Ex.: Nova Santa Rita, RS"></label>
        <label>Categoria<select name="segment">${[...Object.keys(categories),'Outra'].map(c=>`<option>${escapeHTML(c)}</option>`).join('')}</select></label>
        <label>Bairro ou @instagram da loja (opcional)<input name="social" maxlength="90" placeholder="Ex.: Centro ou @loja"></label>
        <label>Qual benefício gostaria de usar? (opcional)<textarea name="idea" maxlength="220" rows="3" placeholder="Exemplo: desconto no almoço durante a semana"></textarea></label>
        <small>Sua sugestão vai direto para a equipe NovaesWeb analisar e convidar o estabelecimento.</small>
        <button type="submit" class="nfBtnPrimary">Enviar sugestão</button>
      </form>
      <p role="status" id="nfDraftStatus"></p>
      ${list.length ? '<h2>Minhas sugestões enviadas</h2>' : ''}
      ${list.map((text,i)=>`<article class="nfCard"><p>${escapeHTML(text)}</p>
        <div class="nfActions">
        ${navigator.share?'<button type="button" class="nfBtnSoft" data-share-draft>Compartilhar</button>':''}
        <button type="button" class="nfBtnSoft" data-copy-draft="${i}">Copiar texto</button>
        <button type="button" class="nfBtnSoft" data-delete-draft="${i}">Remover</button></div></article>`).join('')}
    </div>`
  }
  function persistDrafts(list,message) {
    try { localStorage.setItem(DRAFT_KEY,JSON.stringify(list)) }
    catch { const el=document.querySelector('#nfDraftStatus'); if(el) el.textContent='Não foi possível salvar neste navegador.'; return }
    render()
    const el=document.querySelector('#nfDraftStatus')
    if(el) el.textContent=message
  }
  document.addEventListener('submit',async e=>{
    if(e.target.id!=='nfSuggestion') return
    e.preventDefault()
    const form = e.target
    const values = new FormData(form)
    const [company,town,segment,social,idea] = ['company','town','segment','social','idea'].map(k=>String(values.get(k)||'').trim())
    const status = document.querySelector('#nfDraftStatus')
    if(!company || !town) { if(status) status.textContent='Preencha o nome da empresa e a cidade.'; return }
    const text = `Sugestão: ${company} (${segment}) em ${town}${social?' · '+social:''}.${idea?' Benefício desejado: '+idea:''}`
    const list=drafts()
    if(list.includes(text)) { if(status) status.textContent='Você já enviou esta sugestão.'; return }

    const submitBtn = form.querySelector('button[type="submit"]')
    if(submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Enviando…' }
    let sentRemote = false
    if(typeof supabaseAdapter !== 'undefined' && typeof supabaseAdapter.insertLead === 'function' && supabaseAdapter.isConfigured?.()) {
      try {
        await supabaseAdapter.insertLead({
          businessName: company,
          category: segment || 'Outra',
          city: town,
          neighborhood: social && !social.startsWith('@') ? social : null,
          ownerName: 'Indicação de cliente',
          whatsapp: 'Sugestão pelo app',
          social: social || null,
          benefitIdea: idea || null,
          notes: '[Sugestão enviada por cliente em #sugerir]'
        })
        sentRemote = true
      } catch {}
    }
    try {
      const rows=JSON.parse(localStorage.getItem(LOCAL_SUGGESTIONS)||'[]')
      if(!rows.some(r=>r.text===text)){
        localStorage.setItem(LOCAL_SUGGESTIONS,JSON.stringify([{text,createdAt:new Date().toISOString()},...rows].slice(0,20)))
      }
    } catch {}
    const nextList = [text,...list].slice(0, 10)
    persistDrafts(nextList, sentRemote ? 'Sugestão enviada com sucesso para a equipe NovaesWeb!' : 'Sugestão salva neste dispositivo!')
    if(typeof notice === 'function' && sentRemote) {
      notice('Sugestão enviada!', `<p>Recebemos sua indicação de <strong>${escapeHTML(company)}</strong> em <strong>${escapeHTML(town)}</strong>. Nossa equipe vai avaliar para convidar a empresa ao clube!</p>`)
    }
  })
  document.addEventListener('click',async e=>{
    const button=e.target.closest('.nfSuggest article button')
    if(!button)return
    const text=button.closest('article').querySelector('p').textContent
    if(button.hasAttribute('data-share-draft')){
      try { await navigator.share({title:'Sugestão para o Novaes Connect',text}) }
      catch(error){ if(error.name!=='AbortError')button.textContent='Compartilhamento indisponível' }
    } else if(button.hasAttribute('data-copy-draft')){
      try { await navigator.clipboard.writeText(text);button.textContent='Copiado!' }
      catch {button.textContent='Selecione o texto acima para copiar'}
    } else if(button.hasAttribute('data-delete-draft')){
      persistDrafts(drafts().filter(d=>d!==text),'Sugestão removida da lista local.')
    }
  })
  function renderScreen() {
    checkFavorites()
    const perm = permission()
    const items = ensureInbox()
    const unread = items.filter(i => !i.read).length
    const esc = typeof escapeHTML === 'function' ? escapeHTML : (s => String(s))

    const statusBadge = perm === 'granted'
      ? '<span class="nfStatusPill isOk">● ATIVAS NESTE DISPOSITIVO</span>'
      : perm === 'denied'
        ? '<span class="nfStatusPill isWarn">● BLOQUEADAS NO NAVEGADOR</span>'
        : perm === 'unsupported'
          ? '<span class="nfStatusPill isWarn">● NÃO SUPORTADO NESTE NAVEGADOR</span>'
          : '<span class="nfStatusPill">● FALTA ATIVAR</span>'

    const heroTitle = perm === 'granted'
      ? 'Notificações ativadas com sucesso'
      : perm === 'denied'
        ? 'Como liberar no navegador'
        : perm === 'unsupported'
          ? 'Use Chrome ou Android para alertas'
          : 'Ative as notificações do Google / navegador'

    const geoNow = getClientGeo()
    const geoTag = geoNow.neighborhood
      ? ` · Bairro: <strong>${esc(geoNow.neighborhood)}</strong>${geoNow.city ? ` (${esc(geoNow.city)})` : ''}`
      : (geoNow.city ? ` · Cidade: <strong>${esc(geoNow.city)}</strong>` : '')
    const heroDesc = perm === 'granted'
      ? `Você recebe somente novidades do site público: <strong>novas lojas cadastradas</strong> e <strong>novas promoções ativas</strong>${geoTag}. Edições ou alterações nas lojas aparecem só quando você entra no site.`
      : perm === 'denied'
        ? 'O navegador bloqueou os alertas deste site. Siga os passos abaixo para liberar novamente:'
        : 'Ative para receber somente novidades de <strong>novas lojas</strong> e <strong>novas promoções ativas</strong> no seu bairro — sem avisos de edições ou atualizações internas.'

    const deniedSteps = perm === 'denied'
      ? `<ol class="nfHelpSteps">
          <li>Toque no ícone de <strong>cadeado / ajustes</strong> ao lado do endereço do site.</li>
          <li>Abra <strong>Permissões</strong> → <strong>Notificações</strong>.</li>
          <li>Altere para <strong>Permitir</strong> e recarregue a página.</li>
        </ol>`
      : ''

    const installCard = !isStandalone()
      ? `<section class="nfCard nfInstall">
          <div>
            <strong>Instalar Novaes Connect como app</strong>
            <small>${isIos() ? 'Adicione à Tela de Início do iPhone para acesso rápido.' : 'Experiência em tela cheia no Android e preparo para Play Store.'}</small>
          </div>
          <button type="button" data-nf="install">${deferredInstall ? 'Instalar agora' : 'Como instalar'}</button>
        </section>`
      : ''

    const swLine = (typeof location !== 'undefined' && location.protocol === 'https:')
      ? 'Pronto para <strong>Android / Chrome / Desktop</strong>. Avisos funcionam com o app aberto ou em segundo plano; alertas com o app totalmente fechado dependem do próximo passo (Web Push no servidor).'
      : 'No ambiente local, som, toast e alertas nativos funcionam normalmente. No site publicado (<strong>HTTPS</strong>), o Service Worker também prepara a instalação no Android.'

    const prefRow = (key, title, desc) => `
      <div class="nfPrefRow">
        <div><strong>${title}</strong><small>${desc}</small></div>
        <button type="button" class="nfSwitch" role="switch" aria-checked="${!!prefs[key]}" aria-label="${title}" data-nf-pref="${key}"></button>
      </div>`

    return `<div class="nfPage">
      ${typeof logo === 'function' ? logo() : ''}
      <div class="nfHead">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <button type="button" class="nvBackBtn" data-action="back" aria-label="Voltar">${typeof icon==='function'?icon('back'):'←'}<span>Voltar</span></button>
          <div>
            <h1 style="margin:0">Notificações</h1>
            <p>${unread ? `${unread} aviso${unread > 1 ? 's' : ''} não lido${unread > 1 ? 's' : ''}` : 'Tudo em dia por aqui'}</p>
          </div>
        </div>
        ${unread ? `<button type="button" class="nfMarkBtn" data-nf="markAll">Marcar todas como lidas</button>` : ''}
      </div>

      <section class="nfCard nfHero">
        <div class="nfHeroTop">
          <div class="nfIconCircle${perm === 'granted' ? ' isOk' : perm === 'denied' ? ' isWarn' : ''}">${typeof icon === 'function' ? icon('bell') : '🔔'}</div>
          <div class="nfHeroBody">
            ${statusBadge}
            <strong>${heroTitle}</strong>
            <p>${heroDesc}</p>
            ${deniedSteps}
          </div>
        </div>
        ${perm === 'default' ? `<div class="nfActions">
          <button type="button" class="nfBtnPrimary" data-nf="enable">Ativar notificações</button>
        </div>` : ''}
      </section>

      ${installCard}

      <section class="nfCard nfPrefs">
        <h3>Preferências de alerta</h3>
        ${prefRow('sound', 'Som ao receber aviso', 'Toca um toque suave quando chega uma notificação.')}
        ${prefRow('vibrate', 'Vibração no celular', 'Vibra rapidamente no Android junto com o alerta.')}
        ${prefRow('offers', 'Novas lojas e promoções do bairro', 'Receba automaticamente quando uma loja nova ou nova promoção ativa chegar no seu bairro.')}
        ${prefRow('favorites', 'Favoritos inteligentes', 'Ligado de fábrica. Ao abrir o app, a central mostra somente novas ofertas das empresas que você favoritou.')}
        ${prefRow('account', 'Minha assinatura e QR Code', 'Confirmação dos seus pagamentos, cupons e segurança.')}
      </section>
      <p class="nfNote">Alterações ou atualizações em lojas já cadastradas não enviam notificação — você confere tudo direto no site quando entrar.</p>

      <a href="#sugerir" class="nfBtnSoft">Sugira uma empresa</a>
      <div class="nfListHead"><h2>Central de avisos (${items.length})</h2></div>
      <div class="nfList">
        ${items.length ? items.map(i => `
          <a class="nfItem${i.read ? '' : ' isUnread'}" href="${esc(i.url || '#inicio')}" data-nf-read="${esc(i.id)}">
            <span class="nfDot" aria-hidden="true"></span>
            <div class="nfItemBody">
              <div class="nfItemTop"><strong>${esc(i.title)}</strong><small>${timeAgo(i.ts)}</small></div>
              <p>${esc(i.body)}</p>
              <span class="nfItemCta">Abrir ${typeof icon === 'function' ? icon('right') : '→'}</span>
            </div>
          </a>`).join('') : '<p class="nfNote">Nenhum aviso real por enquanto. Cupons e favoritos aparecem aqui.</p>'}
      </div>

      <p class="nfNote">${swLine}</p>
    </div>`
  }

  // Registro do Service Worker (somente no portal cliente)
  function init() {
    if (!isClientPortal()) return
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('sw.js').then(reg => {
        swReg = reg
        if (supported() && Notification.permission === 'granted') ensurePushSubscribed()
      }).catch(() => {})
      navigator.serviceWorker.addEventListener('message', event => {
        if (event.data?.type === 'NOVAES_NAVIGATE' && event.data.url) {
          const hash = event.data.url.includes('#') ? '#' + event.data.url.split('#')[1] : '#avisos'
          if (typeof navigate === 'function') navigate(hash)
        }
      })
    }

    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault()
      deferredInstall = e
      if (typeof main !== 'undefined' && main.matches('.avisos') && typeof render === 'function') render()
    })
    window.addEventListener('appinstalled', () => {
      deferredInstall = null
      push({
        id: 'app-installed',
        title: 'App instalado!',
        body: 'O Novaes Connect agora está na sua tela inicial.',
        url: '#inicio',
        kind: 'account'
      })
    })

    // Cliques globais nos botões de notificação
    document.addEventListener('click', async e => {
      const readLink = e.target.closest('[data-nf-read]')
      if (readLink) markRead(readLink.dataset.nfRead)

      const prefBtn = e.target.closest('[data-nf-pref]')
      if (prefBtn) {
        const key = prefBtn.dataset.nfPref
        prefs[key] = !prefs[key]
        if (key === 'favorites' && prefs.favorites) checkFavorites(true)
        savePrefs(prefs)
        prefBtn.setAttribute('aria-checked', String(!!prefs[key]))
        if (key === 'sound' && prefs.sound) playChime()
        return
      }

      const btn = e.target.closest('[data-nf]')
      if (!btn) return
      const act = btn.dataset.nf
      if (act === 'enable') {
        await requestPermission()
        if (typeof render === 'function') render()
      } else if (act === 'dismissOpt') {
        try { localStorage.setItem(OPT_DISMISSED_KEY, '1') } catch {}
        btn.closest('.nfOptBar')?.remove()
      } else if (act === 'test') {
        await sendTest()
        if (typeof main !== 'undefined' && main.matches('.avisos') && typeof render === 'function') render()
      } else if (act === 'soundTest') {
        const prev = prefs.sound
        prefs.sound = true
        playChime()
        prefs.sound = prev
      } else if (act === 'markAll') {
        markAllRead()
        if (typeof render === 'function') render()
      } else if (act === 'install') {
        await promptInstall()
      }
    })

    // Atualiza o sininho após cada renderização e sincroniza avisos do Admin
    setTimeout(()=>{ checkFavorites(); updateBellBadges(); syncAccountInbox() }, 120)
    document.addEventListener('novaes-auth', () => { syncAccountInbox() })
    if (typeof supabaseAdapter !== 'undefined' && typeof supabaseAdapter.fetchPushBroadcasts === 'function') {
      setTimeout(() => {
        supabaseAdapter.fetchPushBroadcasts(10).then(rows => {
          if (!Array.isArray(rows) || !rows.length) return
          const seenKey = 'novaes.seenBroadcastIds'
          let seen = []
          try { seen = JSON.parse(localStorage.getItem(seenKey) || '[]') } catch {}
          const seenSet = new Set(seen)
          let changed = false
          rows.slice().reverse().forEach(r => {
            const bid = 'bc-' + r.id
            if (!seenSet.has(bid)) {
              seenSet.add(bid)
              changed = true
              if (isUpdateNoiseAlert(r)) return
              if (!matchesClientGeo(r)) return
              push({
                id: bid,
                title: r.title,
                body: r.body,
                url: r.target_url || '#avisos',
                kind: r.kind || 'offers',
                event_type: r.event_type || 'manual',
                silentToast: seen.length === 0
              })
            }
          })
          if (changed) {
            try { localStorage.setItem(seenKey, JSON.stringify([...seenSet].slice(-60))) } catch {}
          }
        }).catch(() => {})
      }, 1600)
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init)
  } else {
    init()
  }

  return {
    checkFavorites,
    suggestScreen,
    push,
    playChime,
    requestPermission,
    sendTest,
    markAllRead,
    unreadCount,
    updateBellBadges,
    syncAccountInbox,
    syncLocationSubscription,
    optInBarHtml,
    renderScreen,
    permission,
    promptInstall
  }
})()
