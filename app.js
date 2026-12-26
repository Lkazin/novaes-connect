const nationwide = 'Todo o Brasil'
function getCookieVal(name){
  try {
    const m = (document.cookie || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'))
    return m ? decodeURIComponent(m[1]) : ''
  } catch { return '' }
}
function setCookieVal(name, val, maxAgeSec = 31536000){
  try {
    const secure = location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `${name}=${encodeURIComponent(val)}; Max-Age=${maxAgeSec}; Path=/; SameSite=Lax${secure}`
  } catch {}
}
const savedCity = readList('city')[0] || getCookieVal('novaes_city') || ''
let city = cities.includes(savedCity)||savedCity===nationwide ? savedCity : nationwide
let expanded = false
let locReady = readList('locReady')[0]==='1' || getCookieVal('novaes_loc_ok')==='1' || Boolean(savedCity) || (()=>{ try { return sessionStorage.getItem('novaes.locOk')==='1' } catch { return false } })()
enableNearby()
const tabs = {
  inicio:['Início','home'], explorar:['Explorar','search'],qr:['Meu QR Code','qr'],
  economia:['Economia','wallet'], perfil:['Perfil','user']
}
const escapeHTML = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const neighborhoods=[...new Set(offers.map(o=>o.neighborhood))]
let district=readList('district')[0] || getCookieVal('novaes_district') || ''
if (district) locReady = true
const km=o=>Number(String(o.km).replace(',','.'))
function isOpen(o) {
  const hour=new Date().getHours()
  return o.closeHour>o.openHour ? hour>=o.openHour && hour<o.closeHour : hour>=o.openHour || hour<o.closeHour
}
const main = document.querySelector('main')
const nav = document.querySelector('nav')
const dialog = document.querySelector('dialog')

function readList(key) {
  try { const list=JSON.parse(localStorage.getItem('novaes.'+key));return Array.isArray(list)?list:[] } catch { return [] }
}
function saveList(key,items) {
  try { localStorage.setItem('novaes.'+key,JSON.stringify([...items])) } catch {}
}
const favorites = new Set(readList('saved'))
let recent = readList('recent')
let query = '', category = 'Todos', order=locReady && city!==nationwide ? 'distance' : 'discount'
const money = value => value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
function logo(light=false) {
  return `<span class="brandLockup${light?' brandLight':''}"><img src="assets/logo-pin.png" alt=""><b>Novaes Connect</b></span>`
}
function pass() {
  return `<div class="passCard" aria-hidden="true"><div class="passTop">${logo(true)}<span class="passBadge">CLUB</span></div><div class="passChipRow"><i class="passChip"></i><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,.75)" stroke-width="2"><path d="M5 12.5a7 7 0 0 1 0-1M8.5 14.5a4 4 0 0 1 0-5M12 16.5a8 8 0 0 1 0-9"/><path d="M15.5 18a11 11 0 0 1 0-12"/></svg></div><div class="passNum">•••• &nbsp;•••• &nbsp;•••• &nbsp;0042</div><div class="passBottom"><div><small>TITULAR</small><b>Membro Novaes</b></div><div><small>PLANO</small><b>Digital</b></div></div></div>`
}
function favorite(o) {
  return `<button class="save" aria-label="Salvar oferta de ${escapeHTML(o.name)}" data-id="${o.id}" data-action="favorite" aria-pressed="${favorites.has(o.id)}">${icon('heart')}</button>`
}
const search = () => `<div class="searchWrap"><label class="search">${icon('search')}<input type="search" aria-label="Buscar loja, bairro ou cidade" placeholder="Buscar loja, bairro ou cidade" autocomplete="off"></label><div class="searchSuggest" hidden role="listbox" aria-label="Sugestões de busca"></div></div>`
const photo = o => o.photo ? `<img loading="lazy" src="${o.photo.startsWith('data:')||/^https?:\/\//.test(o.photo)?o.photo:'assets/'+o.photo+'.jpg'}" alt="">` : '<span class="acai"></span>'
const cityButton = () => {
  const label = !locReady ? 'Ativar localização' : city===nationwide ? 'Todos os lugares' : city
  return `<button class="location" data-action="city">${icon('pin')}<span>${escapeHTML(label)}<small>${escapeHTML(districtLabel())}</small></span>${icon('down')}</button>`
}
function markLocReady(){
  locReady=true
  saveList('locReady',['1'])
  try { sessionStorage.setItem('novaes.locOk','1') } catch {}
  setCookieVal('novaes_loc_ok','1')
}
function applyPlace(nextCity, nextDistrict=''){
  city=nextCity||nationwide
  district=nextDistrict||''
  saveList('city',[city])
  saveList('district',[district])
  setCookieVal('novaes_city', city)
  setCookieVal('novaes_district', district)
  markLocReady()
  enableNearby()
  resetFilters()
  order=city===nationwide?'discount':'distance'
  if(dialog.open) dialog.close()
  if(typeof novaesNotify!=='undefined' && novaesNotify.syncLocationSubscription) novaesNotify.syncLocationSubscription()
  render()
}
function chooseCity() {
  const states=[...new Set(cities.map(c=>c.slice(-2)))].sort()
  notice('Ative sua localização',`<p>Precisamos da sua localização para saber onde você está e puxar as lojas e os bairros da região. Você também pode buscar Canoas, Sapucaia, Porto Alegre ou qualquer outro lugar.</p>
    <button class="nearbyBtn locAskBtn" data-action="gps">${icon('pin')} Ativar localização</button>
    <small id="gpsStatus" role="status">A localização fica só no aparelho, para achar a cidade e os bairros perto de você.</small>
    <div class="citySearch"><input autofocus aria-label="Cidade, bairro ou lugar" type="search" placeholder="Buscar cidade ou bairro">
    <select aria-label="Estado"><option value="">UF</option>${states.map(uf=>`<option>${uf}</option>`).join('')}</select></div>
    <label class="district">Bairro ${districtSelect()}</label>
    <button class="country" data-place="-1">${icon('pin')} Todos os lugares</button>
    <div class="places"></div>`)
  dialog.querySelector('form button').textContent='Fechar'
  dialog.querySelector('form').onsubmit = () => { markLocReady() }
  const input=dialog.querySelector('.citySearch input')
  const state=dialog.querySelector('.citySearch select')
  dialog.querySelector('.district select').onchange=e=>{
    district=e.target.value
    saveList('district',[district])
    setCookieVal('novaes_district', district)
    markLocReady()
    enableNearby()
    if(typeof novaesNotify!=='undefined' && novaesNotify.syncLocationSubscription) novaesNotify.syncLocationSubscription()
    dialog.close()
    render()
  }
  function list() {
    const term=normalize(input.value.trim())
    const districts=areaDistricts().filter(item=>!term || normalize(item.label+' '+item.neighborhood+' '+item.city).includes(term))
    const placeChoices=term || state.value
      ? cities.filter(c=>(!state.value || c.endsWith(state.value)) && normalize(c.split(',')[0]).includes(term)).slice(0,40)
      : listedPlaces()
    const list=dialog.querySelector('.places')
    const districtHtml=districts.map(item=>`<button data-district-pick="${escapeHTML(item.key)}" aria-pressed="${item.key===district}">${escapeHTML(item.label)}<small>Bairro</small>${icon('right')}</button>`).join('')
    const cityHtml=placeChoices.map(c=>`<button data-place="${cityIds.get(c)}" aria-pressed="${c===city}">${escapeHTML(c)}${catalogCities().some(x=>normalize(x)===normalize(c))?'<small>Com lojas</small>':''}${icon('right')}</button>`).join('')
    list.innerHTML=(districtHtml+cityHtml) || '<p>Nenhum lugar encontrado. Confira o estado selecionado.</p>'
    list.scrollTop=0
  }
  input.oninput=list
  state.onchange=list
  list()
  input.focus()
}
const cityIds=new Map(cities.map((c,i)=>[c,i]))
const distance = o => {
  const showCity=city===nationwide || normalize(branchCity(o))!==normalize(city)
  const place=showCity ? `${o.neighborhood} · ${branchCity(o).split(',')[0]}` : o.neighborhood
  return `<span class="distance">${icon('pin')}${escapeHTML(place)}${!o.km?'':' · '+escapeHTML(o.km)+' km'}</span>`
}
const deal = o => `${o.discount}% de desconto ${escapeHTML(o.terms)}`
function card(o, row=false) {
  const visits = typeof novaesClub!=='undefined' ? novaesClub.cashierVisits(o.name) : 0
  const isNew = typeof platformConfig!=='undefined' ? platformConfig.isCustomStore(o.name) : false
  const badge = o.sponsored ? '<span class="badgeTag isNew">Patrocinado</span>' : !row ? (o.founding ? '<span class="badgeTag isFounder">Parceiro Fundador</span>' : o.clubExclusive ? '<span class="badgeTag isClub">Exclusivo do clube</span>' : isNew ? '<span class="badgeTag isNew">Novo</span>' : visits >= 1 ? '<span class="badgeTag isPopular">Mais acessada</span>' : o.first ? '<span class="badgeTag isFirst">1ª compra</span>' : o.discount >= 30 ? '<span class="badgeTag isHot">Destaque</span>' : '') : ''
  const openLabel = isOpen(o) ? 'aberto' : 'fechado'
  return `<div class="tile"><a class="card ${row?'row':''}" href="#empresa/${o.id}">
    <div class="photo">${photo(o)}${badge}${row?'':`<strong>${o.discount}% OFF</strong>`}</div>
    <div class="copy"><h3>${escapeHTML(o.name)}</h3><small>${escapeHTML(o.category)}${visits>=1?` · ${visits} no caixa`:''}${row?` · ${openLabel}`:''}</small>${Array.isArray(o.occasions)&&o.occasions.length?`<div class="occTags">${o.occasions.slice(0,2).map(k=>`<span>${occasionLabels[k]||k}</span>`).join('')}</div>`:''}
    <p>${deal(o)}</p>${distance(o)}</div>${row?`<b class="rowOff">${o.discount}%</b>`:''}${row?icon('right'):''}</a>${favorite(o)}</div>`
}
const normalize = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const steps = `<section class="steps"><h2>Como utilizar</h2><ol>
  <li><b>Associe-se</b>Faça parte do Novaes Connect.</li>
  <li><b>Gere seu QR Code</b>Acesse seus benefícios e gere o código.</li>
  <li><b>Apresente no estabelecimento</b>Mostre o código no caixa para receber o desconto.</li>
</ol></section>`
function benefits() {
  const saved=offers.filter(o=>favorites.has(o.id))
  const st=typeof accountStatus==='function'?accountStatus():{signed:false,statusLabel:'Modo visitante'}
  return `${logo()}<section class="wallet gradient"><div><h1>Meus benefícios</h1>
    <p>${escapeHTML(st.signed?st.statusLabel:'Modo visitante · 1º cupom grátis')}</p>${st.signed?`<a class="cta" href="#carteira">Ver assinatura ${icon('right')}</a>`:`<button data-action="club">Conhecer o clube ${icon('right')}</button>`}</div>${pass()}</section>
    <h2>Ofertas salvas (${saved.length})</h2>
    ${saved.length?`<div class="grid">${saved.map(o=>card(o)).join('')}</div>`:
    `<div class="empty panel">${icon('heart')}<h3>Salve suas ofertas favoritas</h3><p>Toque no coração para encontrar a oferta aqui.</p><a href="#explorar">Explorar ofertas</a></div>`}
    <a class="primary" href="#qr">${st.signed?'Ir para Meu QR Code':'Usar meu 1º cupom grátis'}</a>`
}
let eventOrder=''
const portalMode = document.documentElement.dataset.portal || (
  /admweb|admin/i.test(location.hostname) ? 'admin' :
  /parceiros|business/i.test(location.hostname) ? 'business' :
  'cliente'
)
const publicSiteUrl = 'https://novaes-connect.vercel.app/'
function render(){
  const route=location.hash.slice(1)
  const legal=typeof legalDocs!=='undefined'?legalDocs.screens:{}
  let screens={inicio:home,explorar:explore,beneficios:benefits,avisos:notifications,sugerir:novaesNotify.suggestScreen,roteiro:outing,hoje:dayClub,...accountScreens,...panelScreens,...legal}
  let defaultTab='inicio'
  if(portalMode==='cliente'){
    delete screens.admin
    delete screens.business
    delete screens['login-admin']
    delete screens['login-business']
    delete screens['recuperar-admin']
    delete screens['recuperar-business']
  } else if(portalMode==='business'){
    defaultTab='business'
    screens={
      business:panelScreens.business,
      'login-business':panelScreens['login-business'],
      'recuperar-business':panelScreens['recuperar-business'],
      'nova-senha':panelScreens['nova-senha'],
      ...legal
    }
  } else if(portalMode==='admin'){
    defaultTab='admin'
    screens={
      admin:panelScreens.admin,
      'login-admin':panelScreens['login-admin'],
      'recuperar-admin':panelScreens['recuperar-admin'],
      'nova-senha':panelScreens['nova-senha'],
      ...legal
    }
  }
  const o=(portalMode==='full'||portalMode==='cliente')?offers.find(item=>route==='empresa/'+item.id || route==='oferta/'+item.id):null
  const tab=Object.hasOwn(screens,route)?route:defaultTab
  const tabAlias={
    carteira:'perfil',beneficios:'perfil',login:'perfil',cadastro:'perfil',recuperar:'perfil',indicacoes:'perfil','ativar-empresa':'perfil',
    simulador:'economia',hoje:'inicio',roteiro:'inicio',sugerir:'inicio',avisos:'inicio','seja-parceiro':'perfil','beneficio-empresa':'perfil',ajuda:'perfil',termos:'perfil',privacidade:'perfil'
  }
  const active=Object.hasOwn(tabs,tab)?tab:(tabAlias[tab]||'')
  nav.hidden=portalMode==='business'||portalMode==='admin'||!!o || ['admin','business','login-admin','login-business','recuperar-admin','recuperar-business','nova-senha'].includes(tab)
  nav.innerHTML=Object.entries(tabs).map(([key,[label,symbol]])=>
    `<a href="#${key}" ${key===active?'aria-current="page"':''}>${icon(symbol)}${label}</a>`).join('')
  main.className=o?(route.startsWith('empresa/')?'storefront':'detail'):tab
  if(o){
    novaesMember.track?.('store')
    recent=[o.id,...recent.filter(id=>id!==o.id)].slice(0,4)
    saveList('recent',recent)
  }
  main.innerHTML=o?(main.className==='detail'?detail(o):storefront(o)):screens[tab]()
  if(!o && ['inicio','explorar'].includes(tab)) bindDiscovery()
  if(typeof novaesNotify!=='undefined') novaesNotify.updateBellBadges()
  main.focus({preventScroll:true})
  window.scrollTo(0,history.state?.y||0)
}
function openWelcome(){
  const monthly = typeof platformConfig!=='undefined' ? money(platformConfig.state.monthlyCents/100) : 'R$ 13,90'
  const hasFree = typeof platformConfig!=='undefined' ? platformConfig.state.freeCouponsLimit > 0 : true
  try { localStorage.setItem('novaes.welcomeSeen','1') } catch {}
  notice('', `<button type="button" class="closeWelcome" data-wl-close aria-label="Fechar">×</button><div class="wlBox">
    <img class="wlLogo" src="assets/logo-novaes.png" alt="Novaes Connect">
    <h2>Economize de verdade nas melhores lojas da sua cidade</h2>
    <p class="wlLead">Descubra descontos exclusivos e use na hora pelo QR Code, sem burocracia.</p>
    <div class="wlGrid">
      <div><b>Até 50% OFF</b><span>Em ${Object.keys(categories).length} categorias locais</span></div>
      <div><b>${hasFree?'1º cupom grátis':'Acesso total'}</b><span>${hasFree?`Teste antes · depois ${monthly}/mês`:`${monthly}/mês após pagar`}</span></div>
      <div><b>6 cupons</b><span>Por mês, 1 por loja</span></div>
      <div><b>15 dias</b><span>Por R$ 4,90 na primeira assinatura</span></div>
    </div>
    <div class="wlActions">
      <button type="button" class="primary wlBtn" data-wl-close>Explorar ofertas agora</button>
      <a class="wlPartner" href="#seja-parceiro" data-wl-close>Sou loja · Entrar 100% grátis</a>
      <a class="wlPartner" href="#beneficio-empresa" data-wl-close>Sou empresa · Benefício para funcionários</a>
    </div>
  </div>`)
  dialog.classList.add('wlDialog')
  dialog.querySelector('h2#title').hidden = true
  dialog.querySelector('form').hidden = true
}
const pageLoader = (() => {
  let hideTimer = null
  let seq = 0
  function show(title = 'Carregando…', subtitle = '') {
    clearTimeout(hideTimer)
    const el = document.getElementById('appLoader')
    if (!el) return
    const portal = document.documentElement.dataset.portal || 'cliente'
    const eye = document.getElementById('appLoaderEyebrow')
    const ttl = document.getElementById('appLoaderTitle')
    const sub = document.getElementById('appLoaderText')
    if (eye) eye.textContent = portal === 'admin' ? 'NOVAESWEB · ADMIN' : portal === 'business' ? 'PORTAL PARCEIROS & EMPRESARIAL' : 'NOVAES CONNECT'
    if (ttl) ttl.textContent = title
    if (sub) {
      sub.textContent = subtitle || (portal === 'admin' ? 'Preparando o painel administrativo…' : 'Preparando sua página…')
    }
    el.classList.remove('isHiding')
    el.hidden = false
  }
  function hide(delay = 0) {
    const el = document.getElementById('appLoader')
    if (!el || el.hidden) return
    clearTimeout(hideTimer)
    const doHide = () => {
      el.classList.add('isHiding')
      hideTimer = setTimeout(() => {
        el.hidden = true
        el.classList.remove('isHiding')
      }, 170)
    }
    if (delay > 0) hideTimer = setTimeout(doHide, delay)
    else doHide()
  }
  function transition(title, subtitle, fn, minMs = 260) {
    const mySeq = ++seq
    show(title, subtitle)
    requestAnimationFrame(() => {
      setTimeout(() => {
        if (typeof fn === 'function') fn()
        setTimeout(() => { if (mySeq === seq) hide() }, minMs)
      }, 45)
    })
  }
  return { show, hide, transition }
})()
function hasCookieFlag(){
  try { return /(?:^|;\s*)novaes_cookie_ok=1(?:;|$)/.test(document.cookie || '') } catch { return false }
}
function persistCookieAccepted(){
  try { localStorage.setItem('novaes.cookieOk','1') } catch {}
  try { sessionStorage.setItem('novaes.cookieOk','1') } catch {}
  try {
    const secure = location.protocol === 'https:' ? '; Secure' : ''
    document.cookie = `novaes_cookie_ok=1; Max-Age=31536000; Path=/; SameSite=Lax${secure}`
  } catch {}
}
function cookieAccepted(){
  try { if(localStorage.getItem('novaes.cookieOk')==='1') return true } catch {}
  try { if(sessionStorage.getItem('novaes.cookieOk')==='1') return true } catch {}
  if(hasCookieFlag()) return true
  return false
}
function dismissCookieBar(e){
  if(e && e.stopPropagation) e.stopPropagation()
  persistCookieAccepted()
  document.querySelectorAll('#cookieBar, .cookieBar').forEach(el => el.remove())
}
function showCookieBar(){
  if(cookieAccepted() || document.getElementById('cookieBar')) return
  const bar=document.createElement('aside')
  bar.id='cookieBar'
  bar.className='cookieBar'
  bar.setAttribute('role','dialog')
  bar.setAttribute('aria-label','Aviso de cookies')
  bar.innerHTML=`<p>Usamos armazenamento local para manter seu login, cidade, favoritos e este aviso. Não vendemos esses dados. <a href="#privacidade">Ver privacidade</a></p>
    <button type="button" class="cookieOk" data-cookie-ok>Entendi</button>`
  bar.querySelector('[data-cookie-ok]')?.addEventListener('click', dismissCookieBar)
  document.body.appendChild(bar)
}
function notice(title,html){
  dialog.classList.remove('wlDialog')
  dialog.querySelector('h2#title').hidden = false
  dialog.querySelector('form').hidden = false
  dialog.querySelector('h2').textContent=title
  dialog.querySelector('#message').innerHTML=html
  dialog.querySelector('form button').textContent='Entendi'
  dialog.showModal()
}
function navigate(hash){
  if(dialog.open) dialog.close()
  history.replaceState({...history.state,category,query,y:scrollY},'')
  if(['#inicio','#explorar'].includes(hash)) resetFilters()
  if(hash==='#explorar' && eventOrder) {order=eventOrder;eventOrder=''}
  history.pushState({inside:true},'',hash)
  render()
}
function locate(){
  const status=dialog.querySelector('#gpsStatus') || main.querySelector('#nearbyStatus')
  const fail=()=>{ if(status) status.textContent='Não foi possível localizar. Busque sua cidade ou bairro na lista.' }
  if(!navigator.geolocation) return fail()
  if(status) status.textContent='Consultando localização…'
  navigator.geolocation.getCurrentPosition(({coords:{latitude,longitude}})=>{
    let best=Infinity,index=0
    coordinates.forEach(([lat,lon],i)=>{
      const d=(lat-latitude)**2+((lon-longitude)*Math.cos(latitude*Math.PI/180))**2
      if(d<best){best=d;index=i}
    })
    if(best>4) return fail()
    applyPlace(cities[index]||nationwide)
  },fail,{timeout:10000, enableHighAccuracy:true})
}
document.addEventListener('click',e=>{
  if(e.target.closest('[data-cookie-ok]')){
    dismissCookieBar(e)
    return
  }
  const link=e.target.closest('a[href^="#"]')
  if(link && !e.defaultPrevented && !e.ctrlKey && !e.metaKey && !e.shiftKey){
    e.preventDefault()
    eventOrder=link.dataset.order||''
    navigate(link.hash)
    return
  }
  const button=e.target.closest('button')
  if(!button)return
  const {action,place,id}=button.dataset
  if('demoCity' in button.dataset){applyPlace('Nova Santa Rita, RS');return}
  if(button.dataset.districtPick){
    district=button.dataset.districtPick
    saveList('district',[district])
    setCookieVal('novaes_district', district)
    markLocReady()
    enableNearby()
    if(typeof novaesNotify!=='undefined' && novaesNotify.syncLocationSubscription) novaesNotify.syncLocationSubscription()
    if(dialog.open) dialog.close()
    render()
    return
  }
  if(place!==undefined){
    applyPlace(cities[Number(place)]||nationwide)
    return
  }
  switch(action){
    case 'back': if(history.state?.inside)history.back();else navigate('#inicio');break
    case 'favorite':
      if(favorites.has(id))favorites.delete(id);else { favorites.add(id); novaesMember.track?.('favorite') }
      novaesMember.persistFavorites?.()
      novaesNotify.checkFavorites?.()
      main.querySelectorAll('[data-action=favorite]').forEach(b=>b.setAttribute('aria-pressed',favorites.has(b.dataset.id)))
      if(main.matches('.beneficios,.perfil') || (main.matches('.explorar')&&options.saved))render()
      break
    case 'city':chooseCity();break
    case 'gps':
      if(!dialog.open) chooseCity()
      locate()
      break
    case 'club':openWelcome();break
    case 'join': {
      const item=offers.find(o=>o.id===id)
      if(availableNow(item))useBenefit(item)
      else notice('Oferta indisponível','Confira os horários e dias de validade no estabelecimento.')
      break
    }
  }
})
history.scrollRestoration='manual'
window.addEventListener('popstate',()=>{
  if(dialog.open)dialog.close()
  category=history.state?.category||'Todos'
  query=history.state?.query||''
  render()
})
const splashEl = document.querySelector('.splash')
if (splashEl) {
  const dropSplash = () => splashEl.remove()
  splashEl.addEventListener('animationend', dropSplash, { once: true })
  setTimeout(dropSplash, 1200)
}
if(typeof supabaseAdapter!=='undefined' && supabaseAdapter.captureRecoveryFromHash) supabaseAdapter.captureRecoveryFromHash()
const hasOAuthReturn = /access_token=|error_description=/.test((location.hash||'') + (location.search||''))
if(hasOAuthReturn && typeof supabaseAdapter!=='undefined' && supabaseAdapter.captureOAuthFromHash){
  if (typeof pageLoader !== 'undefined') pageLoader.show('Entrando com o Google…', 'Sincronizando sua conta…')
  supabaseAdapter.captureOAuthFromHash().then(res => {
    if (typeof pageLoader !== 'undefined') pageLoader.hide(180)
    if (res?.user) {
      document.dispatchEvent(new Event('novaes-auth'))
      render()
    } else if (res?.error) {
      render()
      notice('Não foi possível entrar com o Google', `<p>${escapeHTML(res.error)}</p>`)
    } else {
      render()
    }
  })
}
if(typeof platformConfig!=='undefined')platformConfig.applyToCatalog()
if(!hasOAuthReturn) render()
setTimeout(showCookieBar, 1300)
if(portalMode==='cliente' && !locReady && !hasOAuthReturn) setTimeout(()=>{ if(!dialog.open) chooseCity() }, 1400)
novaesMember.syncFavorites?.()
document.addEventListener('novaes-auth', () => { novaesMember.syncFavorites?.() })
if(typeof platformConfig!=='undefined' && platformConfig.syncPublicFromSupabase){
  platformConfig.syncPublicFromSupabase().then(ok => {
    novaesNotify.checkFavorites?.()
    if(ok && (main.matches('.inicio,.explorar,.carteira,.admin,.hoje,.roteiro,.detail,.storefront,.perfil,.qr') || location.hash.startsWith('#oferta/') || location.hash.startsWith('#empresa/')) && !main.querySelector('input:focus,select:focus')) render()
    else if(ok && main.matches('.inicio,.explorar')) results()
  })
}

