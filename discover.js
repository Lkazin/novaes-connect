const options={radius:0,minimum:0,open:false,saved:false,map:false,occasion:''}
let pageSize=10
let heroSlide=0
let heroTimer=null
let featuredOffset=Math.floor(Date.now()/60000)%5
let featuredTimer=null
let featuredPaused=false
let nearbyEnabled=sessionStorage.getItem('novaes.nearby')==='1'

function getHeroSlides(){
  const st = typeof platformConfig!=='undefined' ? platformConfig.state : null
  const monthly = st ? money(st.monthlyCents/100) : 'R$ 12,00'
  return [
    {
      eyebrow: 'CLUBE DE BENEFÍCIOS',
      title: st ? escapeHTML(st.heroTitle).replace(/\n/g,'<br>') : 'Descubra vantagens<br>perto de você.',
      sub: st ? escapeHTML(st.heroSubtitle) : `Até 50% de desconto no comércio local.`,
      photo: st ? platformConfig.resolvePhoto(st.heroPhoto) : 'assets/burger.jpg',
      cta: 'Conhecer o clube',
      action: 'data-action="club"'
    },
    {
      eyebrow: '1º CUPOM GRÁTIS',
      title: 'Teste sem pagar<br>antes de assinar.',
      sub: `Experimente 1 benefício real. Depois, apenas ${monthly}/mês após pagamento confirmado.`,
      photo: 'assets/pizza2.jpg',
      cta: 'Usar cupom grátis',
      href: '#qr'
    },
    {
      eyebrow: 'INDIQUE E GANHE',
      title: '3 amigos indicados<br>= 1 mês grátis.',
      sub: 'Compartilhe seu código exclusivo no perfil e economize ainda mais no comércio local.',
      photo: 'assets/coffee2.jpg',
      cta: 'Ver meu código',
      href: '#perfil'
    }
  ]
}
function startFeaturedRotation(){
  clearInterval(featuredTimer)
  featuredTimer = setInterval(()=>{
    if(!main.matches('.inicio') || featuredPaused || query.trim()) return
    const shelfEl = main.querySelector('#featuredShelf')
    if(!shelfEl) return
    const list = offers.filter(o => !o.hiddenByAdmin && (!district || o.neighborhood === district))
    const companies = [...new Map(list.slice().reverse().map(o => [o.name, o])).values()].reverse()
    if(companies.length <= 5) return
    featuredOffset = (featuredOffset + 1) % companies.length
    const rotated = [...companies.slice(featuredOffset), ...companies.slice(0, featuredOffset)].slice(0, 5)
    shelfEl.classList.remove('shelfSwap')
    void shelfEl.offsetWidth
    shelfEl.innerHTML = rotated.map(o => card(o)).join('')
    shelfEl.classList.add('shelfSwap')
  }, 6000)
}
function startHeroCarousel(){
  clearInterval(heroTimer)
  heroTimer = setInterval(()=>{
    if(!main.matches('.inicio')) return clearInterval(heroTimer)
    const slides = getHeroSlides()
    heroSlide = (heroSlide + 1) % slides.length
    const wrap = main.querySelector('.heroCarousel')
    if(wrap) wrap.outerHTML = renderHeroCarousel()
  }, 6000)
}
function renderHeroCarousel(){
  const slides = getHeroSlides()
  const s = slides[heroSlide % slides.length]
  const btn = s.href
    ? `<a class="heroCta" href="${s.href}">${s.cta} ${icon('right')}</a>`
    : `<button ${s.action}>${s.cta} ${icon('right')}</button>`
  return `<div class="heroCarousel">
    <section class="hero gradient" style="background-image:linear-gradient(92deg,#4c0099 0%,#7b00ad 34%,#cc006c99 60%,transparent 86%),url('${s.photo}')">
      <span class="eyebrow">${s.eyebrow}</span>
      <h1>${s.title}</h1>
      <p>${s.sub}</p>
      ${btn}
    </section>
    <div class="heroDots" role="tablist" aria-label="Banners">
      ${slides.map((_,i)=>`<button type="button" data-hero-dot="${i}" aria-label="Banner ${i+1}" aria-current="${i===heroSlide}"></button>`).join('')}
    </div>
  </div>`
}
function resetFilters(){
  Object.assign(options,{radius:0,minimum:0,open:false,saved:false,map:false,occasion:''})
  pageSize=10
  category='Todos'
  query=''
}
function districtSelect(){
  return `<select aria-label="Bairro" data-filter="district"><option value="">Todos os bairros</option>${neighborhoods.map(n=>`<option ${n===district?'selected':''}>${n}</option>`).join('')}</select>`
}
function categoryTiles(){
  return Object.entries(categories).slice(0,expanded?Infinity:8).map(([label,key])=>
    `<button data-cat="${label}">${icon(key)||icon('grid')}<span>${label}</span></button>`).join('')
}
function topBar(){
  const hideStrip = localStorage.getItem('novaes.stripClosed') === '1'
  const strip = !hideStrip && main.matches('.inicio')
    ? `<div class="promoStrip"><span>Teste seu <b>1º cupom grátis</b> no comércio local · Tem uma loja? <a href="#seja-parceiro">Cadastre 100% grátis →</a></span><button type="button" data-close-strip aria-label="Fechar aviso">×</button></div>`
    : ''
  return `${strip}<header class="top">${logo()}<div class="tools">${cityButton()}<a href="#beneficios" aria-label="Favoritos">${icon('heart')}</a><a class="notify" href="#avisos" aria-label="Notificações">${icon('bell')}</a></div></header>
  <div class="lookup">${search()}<small>Empresas e ofertas de demonstração</small></div>`
}
function home(){
  const st = typeof platformConfig!=='undefined' ? platformConfig.state : null
  const monthly = st ? money(st.monthlyCents/100) : 'R$ 12,00'
  const hasFree = st ? st.freeCouponsLimit > 0 : true
  return `${topBar()}
    ${renderHeroCarousel()}
    <section class="occSection" aria-label="Pra onde vai hoje?">
      <div class="sectionTitle"><h2>Pra onde vai hoje?</h2><small class="occHint">Escolha a ocasião e veja lugares ideais</small></div>
      <div class="occRow">
        ${occasionOptions.map(([key,label])=>`<button type="button" class="occChip" data-occ="${key}">${label}</button>`).join('')}
      </div>
    </section>
    <div class="sectionTitle"><h2>Categorias</h2><button data-expand aria-expanded="${expanded}">${expanded?'Mostrar menos':'Ver todas ('+Object.keys(categories).length+')'} ${icon('down')}</button></div>
    <div class="categories">${categoryTiles()}</div>
    <div id="sections" aria-live="polite"></div>
    <section class="walletCard">
      <div class="walletCopy">
        <span class="eyebrow">CARTEIRINHA DIGITAL</span>
        <h2>Vantagens de associado</h2>
        <p>${hasFree?'1º cupom grátis para testar. Depois, ':''}${monthly}/mês após pagamento confirmado.</p>
        <div class="walletBtns">
          <a class="cta" href="#qr">${hasFree?'Testar grátis':'Ver planos'} ${icon('right')}</a>
          <a class="walletGhost" href="#carteira">Ver carteirinha</a>
        </div>
      </div>
      ${pass()}
    </section>${steps}
    <footer class="siteFooter">
      <div class="sfGrid">
        <div>
          ${logo(false)}
          <p>Conectando pessoas, empresas e oportunidades no comércio local.</p>
        </div>
        <div>
          <b>Plataforma</b>
          <a href="#inicio">Início</a>
          <a href="#explorar">Explorar empresas</a>
          <a href="#qr">Meu QR Code</a>
          <a href="#economia">Minha economia</a>
        </div>
        <div>
          <b>Informações</b>
          <a href="#perfil">Meu perfil</a>
          <a href="#avisos">Notificações</a>
          <a href="#beneficios">Ofertas salvas</a>
          <a href="#seja-parceiro">Cadastrar minha empresa</a>
          <a href="#regras-parceria">Regras da Parceria</a>
          <a href="#termos">Termos de Uso</a>
          <a href="#privacidade">Política de Privacidade</a>
        </div>
      </div>
      <div class="sfBottom">
        <span>© 2026 NovaesWeb · Todos os direitos reservados.</span>
        <span>Novaes Connect · Clube de benefícios</span>
      </div>
    </footer>`
}
function explore(){
  return `${topBar()}<div class="sectionTitle"><h1>Explorar empresas</h1><button data-map>${icon(options.map?'grid':'pin')}${options.map?'Lista':'Mapa'}</button></div>
    <div class="refine">
      <label>Categoria<select data-filter="category">${['Todos',...Object.keys(categories)].map(c=>`<option ${c===category?'selected':''}>${c}</option>`).join('')}</select></label>
      <label>Ideal para<select data-filter="occasion"><option value="">Qualquer ocasião</option>${occasionOptions.map(([k,l])=>`<option value="${k}" ${options.occasion===k?'selected':''}>${l}</option>`).join('')}</select></label>
      <label>Bairro${districtSelect()}</label>
      <label>Distância<select data-filter="radius"><option value="0">Qualquer</option>${[1,2,3,5].map(v=>`<option value="${v}" ${options.radius==v?'selected':''}>Até ${v} km</option>`).join('')}</select></label>
      <label>Desconto<select data-filter="minimum"><option value="0">Todos</option>${[15,20,25,30,50].map(v=>`<option value="${v}" ${options.minimum==v?'selected':''}>${v}% ou mais</option>`).join('')}</select></label>
    </div>
    <div class="switches">${options.occasion?`<span class="occActive">Ideal para: ${occasionLabels[options.occasion]||options.occasion} <button type="button" data-clear-occ aria-label="Limpar ocasião">×</button></span>`:''}<button data-toggle="open" aria-pressed="${options.open}">Abertas agora</button><button data-toggle="saved" aria-pressed="${options.saved}">${icon('heart')} Favoritas</button><button data-reset>Limpar</button></div>
    <div class="sectionTitle"><h2 id="count"></h2><select aria-label="Ordenar ofertas" id="order"><option value="distance">Mais próximas</option><option value="discount">Maior desconto</option><option value="name">Nome A–Z</option></select></div>
    <div id="sections" aria-live="polite"></div>`
}
function notifications(){
  return `${logo()}<h1>Notificações</h1><p>Prévia de avisos do clube · Demonstração</p>
    ${[offers.find(o=>o.discount===50),offers[0]].filter(Boolean).map(o=>`<section class="panel"><h3>${o.name}</h3><p>${deal(o)}</p><a class="cta" href="#oferta/${o.id}">Ver oferta ${icon('right')}</a></section>`).join('')}`
}
function demoMap(items){
  return `<p class="mapHint">Mapa ilustrativo · Posições fictícias em ${city}. Toque no desconto para abrir a empresa.</p>
    <div class="mapView">${items.map((o,i)=>`<a href="#empresa/${o.id}" title="${o.name}" aria-label="${o.name}, ${o.discount}%" style="transform:translateY(${i%2?9:-6}px)">${o.discount}%</a>`).join('')}</div>`
}
function results(){
  const listing=main.matches('.explorar')
  const term=normalize(query.trim())
  const matches=offers.filter(o=>
    !o.hiddenByAdmin &&
    (!district||o.neighborhood===district) &&
    (!listing||((category==='Todos'||category===o.category) && (!options.occasion||(Array.isArray(o.occasions)&&o.occasions.includes(options.occasion))) && (!+options.radius||km(o)<=options.radius) &&
    o.discount>=options.minimum && (!options.open||isOpen(o)) && (!options.saved||favorites.has(o.id)))) &&
    normalize([o.name,o.category,o.type,o.products,o.neighborhood,deal(o)].join(' ')).includes(term))
  const companies=[...new Map(matches.slice().reverse().map(o=>[o.name,o])).values()].reverse()
  const output=main.querySelector('#sections')
  if(listing)main.querySelector('#count').textContent=companies.length+(companies.length===1?' empresa':' empresas')
  if(!companies.length){
    output.innerHTML='<div class="empty panel">Nenhuma empresa encontrada.<button data-reset>Limpar busca e filtros</button></div>'
    return
  }
  const rank=(a,b)=>b.discount-a.discount
  const near=(a,b)=>km(a)-km(b)
  if(listing||term){
    companies.sort(!listing||order==='discount'?rank:order==='distance'?near:(a,b)=>a.name.localeCompare(b.name,'pt-BR'))
    output.innerHTML=(listing&&options.map?demoMap(companies):'')+
      (!listing?'<h2>Resultados da busca</h2>':'')+
      `<div class="grid">${companies.slice(0,pageSize).map(o=>card(o,listing)).join('')}</div>`+
      (companies.length>pageSize?'<button class="more" data-more>Mostrar mais</button>':'')
    return
  }
  const shelf=(title,list,extra='',idAttr='')=>list.length?`<section><div class="sectionTitle"><h2>${title}</h2><div style="display:flex;align-items:center;gap:8px">${extra}<a href="#explorar">Explorar ${icon('right')}</a></div></div>
    <div class="shelf" ${idAttr}>${list.slice(0,5).map(o=>card(o)).join('')}</div></section>`:''
  const rotated=companies.length?[...companies.slice(featuredOffset%companies.length),...companies.slice(0,featuredOffset%companies.length)]:[]
  const visitsOf = o => typeof platformConfig!=='undefined' ? platformConfig.getStoreVisits(o.name) : 0
  const mostVisited = companies.filter(o => visitsOf(o) >= 5).sort((a,b) => visitsOf(b) - visitsOf(a))
  const newestFirst = [...companies].sort((a,b) => {
    const aNew = typeof platformConfig!=='undefined' && platformConfig.isCustomStore(a.name) ? 1 : 0
    const bNew = typeof platformConfig!=='undefined' && platformConfig.isCustomStore(b.name) ? 1 : 0
    return bNew - aNew
  })
  const nearbyBlock=nearbyEnabled
    ? shelf('Empresas próximas',[...companies].sort(near))
    : `<section><div class="sectionTitle"><h2>Empresas próximas</h2><a href="#explorar">Explorar ${icon('right')}</a></div>
      <div class="nearbyGate">
        <div><h3>Quer ver empresas perto de você?</h3><p>Ative a localização do dispositivo ou escolha sua cidade para ordenar por distância.</p></div>
        <div class="nearbyActions">
          <button type="button" class="nearbyBtn" data-enable-nearby>${icon('pin')} Ativar localização</button>
          <button type="button" class="nearbyBtnGhost" data-action="city">Escolher cidade</button>
        </div>
        <div id="nearbyStatus" class="nearbyStatus" role="status"></div>
      </div></section>`
  const tastes=new Set(offers.filter(o=>favorites.has(o.id)||recent.includes(o.id)).map(o=>o.category))
  const picks=companies.filter(o=>tastes.has(o.category))
  output.innerHTML=shelf('Ofertas em destaque',rotated,'<span class="autoTag">Troca automática · 6s</span>','id="featuredShelf"')+
    shelf('Mais acessadas',mostVisited,'<span class="autoTag">5+ clientes do clube</span>')+
    nearbyBlock+
    shelf('Melhores descontos',[...companies].sort(rank))+
    shelf('Novos parceiros',newestFirst)+
    shelf('Disponíveis hoje',companies.filter(o=>isOpen(o)||new Date().getHours()<o.openHour))+
    shelf('Para você',picks.length?picks:companies.slice(3).concat(companies))
}
function bindDiscovery(){
  if(main.matches('.inicio')){
    startHeroCarousel()
    startFeaturedRotation()
    main.addEventListener('pointerenter', e => { if(e.target.closest?.('#featuredShelf')) featuredPaused = true }, true)
    main.addEventListener('pointerleave', e => { if(e.target.closest?.('#featuredShelf')) featuredPaused = false }, true)
  }
  const field=main.querySelector('.search input')
  field.value=query
  field.oninput=()=>{query=field.value;pageSize=10;results()}
  const sort=main.querySelector('#order')
  if(sort){
    sort.value=order
    sort.onchange=()=>{order=sort.value;results()}
  }
  main.querySelectorAll('[data-filter]').forEach(field=>field.onchange=()=>{
    const key=field.dataset.filter
    if(key==='category')category=field.value
    else if(key==='district'){district=field.value;saveList('district',[district]);render();return}
    else options[key]=field.value
    pageSize=10
    results()
  })
  results()
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(!b)return
  const data=b.dataset
  if('closeStrip' in data){
    try{localStorage.setItem('novaes.stripClosed','1')}catch{}
    b.closest('.promoStrip')?.remove()
    return
  }
  if('wlClose' in data){
    dialog.close()
    return
  }
  if('heroDot' in data){
    heroSlide=Number(data.heroDot)||0
    const wrap=main.querySelector('.heroCarousel')
    if(wrap) wrap.outerHTML=renderHeroCarousel()
    startHeroCarousel()
    return
  }
  if('shuffle' in data){
    featuredOffset+=3
    results()
    return
  }
  if('enableNearby' in data){
    const status=main.querySelector('#nearbyStatus')
    const unlock=()=>{
      nearbyEnabled=true
      try{sessionStorage.setItem('novaes.nearby','1')}catch{}
      results()
    }
    if(!navigator.geolocation){
      if(status) status.textContent='Geolocalização indisponível neste navegador. Mostrando empresas da cidade selecionada.'
      setTimeout(unlock,600)
      return
    }
    if(status) status.textContent='Consultando localização do dispositivo…'
    navigator.geolocation.getCurrentPosition(({coords:{latitude,longitude}})=>{
      let best=Infinity,index=0
      if(typeof coordinates!=='undefined'){
        coordinates.forEach(([lat,lon],i)=>{
          const d=(lat-latitude)**2+((lon-longitude)*Math.cos(latitude*Math.PI/180))**2
          if(d<best){best=d;index=i}
        })
        if(best<=4){city=cities[index];saveList('city',[city]);district='';saveList('district',[])}
      }
      unlock()
    },()=>{
      if(status) status.textContent='Permissão negada ou indisponível. Escolha sua cidade ou explore o catálogo.'
      setTimeout(unlock,900)
    },{timeout:8000})
    return
  }
  if(data.occ){
    resetFilters()
    options.occasion=data.occ
    history.pushState({inside:true},'','#explorar')
    render()
    return
  }
  if('clearOcc' in data){
    options.occasion=''
    render()
    return
  }
  if(data.cat){
    resetFilters()
    category=data.cat
    history.pushState({inside:true,category},'','#explorar')
    render()
  }else if('expand' in data){
    expanded=!expanded
    main.querySelector('.categories').innerHTML=categoryTiles()
    b.setAttribute('aria-expanded',expanded)
    b.innerHTML=(expanded?'Mostrar menos':'Ver todas ('+Object.keys(categories).length+')')+icon('down')
  }else if('map' in data){options.map=!options.map;render()}
  else if('reset' in data){resetFilters();district='';saveList('district',[]);render()}
  else if('more' in data){pageSize+=10;results()}
  else if(data.toggle){
    options[data.toggle]=!options[data.toggle]
    b.setAttribute('aria-pressed',options[data.toggle])
    results()
  }
})
