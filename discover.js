const options={radius:0,minimum:0,open:false,saved:false,map:false,occasion:''}
let pageSize=10
let heroSlide=0
let heroTimer=null
let featuredOffset=0
let featuredTimer=null
let featuredPaused=false
let nearbyEnabled=true

function getHeroSlides(){
  const st = typeof platformConfig!=='undefined' ? platformConfig.state : null
  const monthly = st ? money(st.monthlyCents/100) : 'R$ 13,90'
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
      sub: `Conheça o primeiro cupom. Depois, apenas ${monthly}/mês após pagamento confirmado.`,
      photo: 'assets/pizza2.jpg',
      cta: 'Usar cupom grátis',
      href: '#qr'
    },
    {
      eyebrow: 'INDIQUE E GANHE',
      title: 'Indique amigos e<br>veja suas recompensas.',
      sub: 'Compartilhe seu código exclusivo no perfil e economize ainda mais no comércio local.',
      photo: 'assets/coffee2.jpg',
      cta: 'Ver meu código',
      href: '#indicacoes'
    }
  ]
}
function startFeaturedRotation(){
  clearInterval(featuredTimer)
  featuredTimer = setInterval(()=>{
    if(!main.matches('.inicio') || featuredPaused || query.trim()) return
    const shelfEl = main.querySelector('#featuredShelf')
    if(!shelfEl) return
    if(companiesSponsored() || shelfEl.matches(':hover,:focus-within') || shelfEl.scrollLeft>0 || document.hidden)return
    const companies=bestOffers(localOffers()).sort(featurePriority)
    if(companies.length <= 5) return
    featuredOffset = (featuredOffset + 1) % companies.length
    results()
    const nextShelf = main.querySelector('#featuredShelf')
    if (nextShelf) {
      nextShelf.classList.remove('shelfSwap')
      void nextShelf.offsetWidth
      nextShelf.classList.add('shelfSwap')
    }
  }, 6000)
}
function startHeroCarousel(){
  clearInterval(heroTimer)
  heroTimer = setInterval(()=>{
    if(!main.matches('.inicio')) return clearInterval(heroTimer)
    if(main.querySelector('.heroCarousel:hover,.heroCarousel:focus-within')||document.hidden)return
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
  return `<select aria-label="Bairro" data-filter="district"><option value="">Todos os bairros</option>${areaDistricts().map(n=>`<option value="${escapeHTML(n.key)}" ${n.key===district||n.neighborhood===district?'selected':''}>${escapeHTML(n.label)}</option>`).join('')}</select>`
}
function categoryTiles(){
  return Object.entries(categories).slice(0,expanded?Infinity:8).map(([label,key])=>
    `<button data-cat="${label}">${icon(key)||icon('grid')}<span>${label}</span></button>`).join('')
}
function categoryChips(){
  const labels=Object.keys(categories)
  const shown=expanded?labels:labels.slice(0,8)
  return `<button type="button" data-cat="Todos">Tudo</button>${shown.map(label=>`<button type="button" data-cat="${escapeHTML(label)}">${escapeHTML(label)}</button>`).join('')}<button type="button" data-expand aria-expanded="${expanded}">${expanded?'Menos':'Mais'}</button>`
}
function homeFeature(o){
  if(!o) return ''
  return `<a class="homeFeature" id="featuredShelf" href="#empresa/${o.id}">
    <div class="photo">${photo(o)}<strong>${o.discount}% OFF</strong></div>
    <div class="homeFeatureCopy">
      <small>Destaque perto de você</small>
      <h2>${escapeHTML(o.name)}</h2>
      <p>${deal(o)}</p>
      ${distance(o)}
      <span class="homeFeatureCta">Ver oferta</span>
    </div>
  </a>`
}
function openNowList(list){
  if(!list.length) return ''
  return `<section><div class="sectionTitle"><h2>Abertas agora</h2><a data-order="distance" href="#explorar">Explorar ${icon('right')}</a></div>
    <div class="openList">${list.map(o=>card(o,true)).join('')}</div></section>`
}
function topBar(){
  return `<header class="top">${logo()}<div class="tools">${cityButton()}<a href="#beneficios" aria-label="Favoritos">${icon('heart')}</a><a class="notify" href="#avisos" aria-label="Notificações">${icon('bell')}</a></div></header>
  <div class="lookup">${search()}<small>${city===nationwide?'Todas as lojas, cidades e bairros':'Lojas da sua região, cidades e bairros vizinhos'}</small></div>`
}
function home(){
  const st = typeof platformConfig!=='undefined' ? platformConfig.state : null
  const monthly = st ? money(st.monthlyCents/100) : 'R$ 13,90'
  const hasFree = st ? st.freeCouponsLimit > 0 : true
  return `${topBar()}
    <div class="homeLead">
      <div class="homeCats" aria-label="Categorias">${categoryChips()}</div>
      ${typeof novaesClub!=='undefined'?novaesClub.homeStrip():''}
    </div>
    <div id="featured"></div>
    <div id="nearby"></div>
    <div id="sections" aria-live="polite"></div>
    <div class="homeExtras">
    <section class="occSection" aria-label="Pra onde vai hoje?">
      <div class="sectionTitle"><h2>Pra onde vai hoje?</h2><small class="occHint">Escolha a ocasião e veja lugares ideais</small></div>
      <div class="occRow">
        ${occasionOptions.map(([key,label])=>`<button type="button" class="occChip" data-occ="${key}">${label}</button>`).join('')}
      </div>
    </section>
    <div class="shortcuts">
      <a href="#hoje">${icon('tag')} Clube do dia</a>
      <a href="#roteiro">${icon('travel')} Criar roteiro</a><a href="#simulador">${icon('wallet')} Simular economia</a>
    </div></div>
    <div class="partnerLinks"><a href="#sugerir">Sugira uma empresa</a><a href="#seja-parceiro">Sou loja · entrar grátis →</a><a href="#beneficio-empresa">Sou empresa · benefício</a><a href="https://novaes-parceiros.vercel.app/" target="_blank" rel="noopener noreferrer">Já sou parceiro</a></div>
    ${novaesNotify.optInBarHtml()}
    <section class="walletCard">
      <div class="walletCopy">
        <span class="eyebrow">CARTEIRINHA DIGITAL</span>
        <h2>Vantagens de associado</h2>
        <p>${hasFree?'1º cupom grátis para testar. Depois, ':''}15 dias por R$ 4,90 e então ${monthly}/mês.</p>
        <div class="walletBtns">
          <a class="cta" href="#qr">${hasFree?'Testar grátis':'Ver planos'} ${icon('right')}</a>
          <a class="walletGhost" href="#carteira">Ver carteirinha</a>
        </div>
      </div>
      ${pass()}
    </section>${steps}
    <footer class="siteFooter">
      <div class="sfTop">
        <div class="sfBrand">${logo(false)}<span>Conectando pessoas, empresas e oportunidades.</span></div>
        <div class="sfLinks">
          <a href="#explorar">Explorar</a>
          <a href="#seja-parceiro">Sou loja</a>
          <a href="#beneficio-empresa">Sou empresa</a>
          <a href="#ajuda">Ajuda</a>
          <a href="#regras-parceria">Regras</a>
          <a href="#termos">Termos</a>
          <a href="#privacidade">Privacidade</a>
        </div>
      </div>
      <div class="sfBottom">
        <span>© 2026 NovaesWeb · Novaes Connect</span>
      </div>
    </footer>`
}
function explore(){
  return `<header class="top">${logo()}<div class="tools">${cityButton()}<a href="#beneficios" aria-label="Favoritos">${icon('heart')}</a><a class="notify" href="#avisos" aria-label="Notificações">${icon('bell')}</a></div></header>
  <div class="lookup">${search()}</div>
  <div class="sectionTitle"><h1>Explorar empresas</h1></div>
    <div class="quickFilters">
      <button type="button" data-quick="open" aria-pressed="${options.open}">Abertas</button>
      <button type="button" data-quick="min20" aria-pressed="${+options.minimum>=20}">20%+</button>
      <button type="button" data-quick="km2" aria-pressed="${+options.radius===2}">Até 2 km</button>
      <button type="button" data-toggle="saved" aria-pressed="${options.saved}">Favoritas</button>
    </div>
    <details class="filterBox" ${category!=='Todos'||options.occasion?'open':''}><summary>Filtros <span id="filterCount"></span>${icon('down')}</summary>
    <div class="refine">
      <label>Categoria<select data-filter="category">${['Todos',...Object.keys(categories)].map(c=>`<option ${c===category?'selected':''}>${c}</option>`).join('')}</select></label>
      <label>Ideal para<select data-filter="occasion"><option value="">Qualquer ocasião</option>${occasionOptions.map(([k,l])=>`<option value="${k}" ${options.occasion===k?'selected':''}>${l}</option>`).join('')}</select></label>
      <label>Bairro${districtSelect()}</label>
      <label>Distância<select data-filter="radius"><option value="0">Qualquer</option>${[1,2,3,5].map(v=>`<option value="${v}" ${options.radius==v?'selected':''}>Até ${v} km</option>`).join('')}</select></label>
      <label>Desconto<select data-filter="minimum"><option value="0">Todos</option>${[15,20,25,30,50].map(v=>`<option value="${v}" ${options.minimum==v?'selected':''}>${v}% ou mais</option>`).join('')}</select></label>
    </div>
    </details><div class="switches">${options.occasion?`<span class="occActive">Ideal para: ${occasionLabels[options.occasion]||options.occasion} <button type="button" data-clear-occ aria-label="Limpar ocasião">×</button></span>`:''}<button data-reset>Limpar</button></div>
    <div class="sectionTitle"><h2 id="count"></h2><select aria-label="Ordenar ofertas" id="order"><option value="distance">Mais próximas</option><option value="discount">Maior desconto</option><option value="name">Nome A–Z</option></select></div>
    <div id="sections" aria-live="polite"></div>`
}
function notifications(){
  if(typeof novaesNotify!=='undefined') return novaesNotify.renderScreen()
  return `${logo()}<h1>Notificações</h1><p>Prévia de avisos do clube · Demonstração</p>
    ${[offers.find(o=>o.discount===50),offers[0]].filter(Boolean).map(o=>`<section class="panel"><h3>${o.name}</h3><p>${deal(o)}</p><a class="cta" href="#oferta/${o.id}">Ver oferta ${icon('right')}</a></section>`).join('')}`
}
function results(){
  const listing=main.matches('.explorar')
  const term=normalize(query.trim())
  const activeFilters=[category!=='Todos',options.occasion,district,+options.minimum,+options.radius].filter(Boolean).length
  if(listing)main.querySelector('#filterCount').textContent=activeFilters?'('+activeFilters+')':''
  else{
    main.querySelector('#featured').innerHTML=''
    main.querySelector('#nearby').innerHTML=''
    main.classList.toggle('searching',!!term)
  }
  const place=placeFromTerm(term)
  const matches=(term?searchPool():localOffers()).filter(o=>
    !o.hiddenByAdmin &&
    (place || matchDistrict(o)) &&
    (!listing||((category==='Todos'||category===o.category) && (!options.occasion||(Array.isArray(o.occasions)&&o.occasions.includes(options.occasion))) && (!+options.radius||km(o)<=options.radius) &&
    o.discount>=options.minimum && (!options.open||isOpen(o)) && (!options.saved||favorites.has(o.id)))) &&
    (place || normalize([o.name,o.category,o.type,o.products,o.neighborhood,o.city,deal(o)].join(' ')).includes(term)))
  const companies=bestOffers(matches)
  const output=main.querySelector('#sections')
  if(listing)main.querySelector('#count').textContent=companies.length+(companies.length===1?' empresa':' empresas')
  if(!companies.length){
    output.innerHTML=emptyArea()
    return
  }
  const rank=(a,b)=>b.discount-a.discount
  const near=(a,b)=>km(a)-km(b)
  if(listing||term){
    companies.sort(!listing||order==='discount'?rank:order==='distance'?near:(a,b)=>a.name.localeCompare(b.name,'pt-BR'))
    output.innerHTML=(!listing?'<h2>Resultados da busca</h2>':'')+
      `<div class="grid">${companies.slice(0,pageSize).map(o=>card(o,listing)).join('')}</div>`+
      (companies.length>pageSize?'<button class="more" data-more>Mostrar mais</button>':'')
    return
  }
  const shelf=(title,list,extra='',idAttr='',sort='discount')=>list.length?`<section><div class="sectionTitle"><h2>${title}</h2><div style="display:flex;align-items:center;gap:8px">${extra}<a data-order="${sort}" href="#explorar">Explorar ${icon('right')}</a></div></div>
    <div class="shelf" ${idAttr}>${list.slice(0,5).map(o=>card(o)).join('')}</div></section>`:''
  companies.sort(featurePriority)
  const rotated=companies.length?[...companies.slice(featuredOffset%companies.length),...companies.slice(0,featuredOffset%companies.length)]:[]
  const usedStores = new Set()
  const takeShelf = (list, n=5) => {
    const out = []
    for (const o of list) {
      if (usedStores.has(o.name)) continue
      usedStores.add(o.name)
      out.push(o)
      if (out.length >= n) break
    }
    return out
  }
  const featuredList = takeShelf(rotated, 1)
  const nearbyList = takeShelf([...companies].sort(near))
  const nearbyBlock=`<section><div class="sectionTitle"><h2>Perto de você</h2><a href="#explorar">Explorar ${icon('right')}</a></div>
      <div class="nearbyGate">
        <div><h3>Ative a localização para ver o que tem perto de você</h3><p>Com a localização ligada, o site encontra sua cidade e puxa os bairros. Você também pode buscar Canoas, Sapucaia ou outro lugar.</p></div>
        <div class="nearbyActions">
          <button type="button" class="nearbyBtn" data-enable-nearby>${icon('pin')} Ativar localização</button>
          <button type="button" class="nearbyBtnGhost" data-action="city">Buscar cidade ou bairro</button>
        </div>
        <div id="nearbyStatus" class="nearbyStatus" role="status"></div>
      </div></section>`
  main.querySelector('#featured').innerHTML=homeFeature(featuredList[0])
  main.querySelector('#nearby').innerHTML=nearbyEnabled && city!==nationwide
    ? shelf('Perto de você',nearbyList,'','','distance')
    : nearbyBlock
  const openList=companies.filter(o=>isOpen(o) && !usedStores.has(o.name)).slice(0,6)
  output.innerHTML=openNowList(openList)
}
function bindDiscovery(){
  if(main.matches('.inicio')){
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      startHeroCarousel()
      startFeaturedRotation()
    }
  }
  const field=main.querySelector('.search input')
  const suggest=main.querySelector('.searchSuggest')
  field.value=query
  const renderSuggest=()=>{
    if(!suggest) return
    const term=normalize(field.value.trim())
    if(term.length<1){suggest.hidden=true;suggest.innerHTML='';return}
    const seen=new Set()
    const items=[]
    const pool=placeFromTerm(term) ? searchPool() : [...localOffers(), ...offers.filter(o=>normalize(branchCity(o)+' '+o.neighborhood).includes(term))]
    pool.forEach(o=>{
      const hay=normalize([o.name,o.category,o.neighborhood,o.city,o.type].join(' '))
      if(!hay.includes(term) && !placeFromTerm(term)) return
      const key=o.name+'|'+ (o.city||'')
      if(seen.has(key)) return
      seen.add(key)
      items.push(o)
    })
    const picks=items.slice(0,6)
    if(!picks.length){suggest.hidden=true;suggest.innerHTML='';return}
    suggest.hidden=false
    suggest.innerHTML=picks.map(o=>`<button type="button" role="option" data-suggest="${escapeHTML(o.name)}"><strong>${escapeHTML(o.name)}</strong><small>${escapeHTML(o.category)} · ${escapeHTML(o.neighborhood)} · ${escapeHTML((o.city||'').split(',')[0])}</small></button>`).join('')
  }
  field.oninput=()=>{query=field.value;pageSize=10;renderSuggest();results();if(query.trim().length===1) novaesMember.track?.('search')}
  field.onfocus=renderSuggest
  if(suggest) suggest.onclick=e=>{
    const btn=e.target.closest('[data-suggest]')
    if(!btn) return
    query=btn.dataset.suggest
    field.value=query
    suggest.hidden=true
    pageSize=10
    results()
  }
  const sort=main.querySelector('#order')
  if(sort){
    sort.value=order
    sort.onchange=()=>{order=sort.value;results()}
  }
  main.querySelectorAll('[data-filter]').forEach(field=>field.onchange=()=>{
    const key=field.dataset.filter
    if(key==='category')category=field.value
    else if(key==='district'){district=field.value;saveList('district',[district]);enableNearby();render();return}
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
    chooseCity()
    return
  }
  if(data.quick){
    if(data.quick==='open') options.open=!options.open
    if(data.quick==='min20') options.minimum=+options.minimum>=20?0:20
    if(data.quick==='km2') options.radius=+options.radius===2?0:2
    pageSize=10
    render()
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
    const chips=main.querySelector('.homeCats')
    const tiles=main.querySelector('.categories')
    if(chips) chips.innerHTML=categoryChips()
    if(tiles) tiles.innerHTML=categoryTiles()
    b.setAttribute('aria-expanded',expanded)
  }else if('reset' in data){resetFilters();district='';saveList('district',[]);render()}
  else if('more' in data){pageSize+=10;results()}
  else if(data.toggle){
    options[data.toggle]=!options[data.toggle]
    b.setAttribute('aria-pressed',options[data.toggle])
    results()
  }
})
