// Descoberta pública. Condições visuais nunca autorizam um resgate.
const demoCity='Nova Santa Rita, RS'
const branchCity=o=>o.city||demoCity
const unitKey=o=>[branchCity(o),o.locationId||o.unitId||o.businessId||o.name,o.address].join('|')
const metroCities=['Nova Santa Rita, RS','Canoas, RS','Sapucaia do Sul, RS','Esteio, RS','Porto Alegre, RS','Cachoeirinha, RS','Gravataí, RS','São Leopoldo, RS','Novo Hamburgo, RS']
function enableNearby(){nearbyEnabled=city!==nationwide}
function cityCoord(name){
  const i=cities.indexOf(name)
  return i>=0 ? coordinates[i] : null
}
function kmBetween(a,b){
  if(!a||!b) return Infinity
  const toRad=v=>v*Math.PI/180
  const dLat=toRad(b[0]-a[0]), dLon=toRad(b[1]-a[1])
  const s=Math.sin(dLat/2)**2+Math.cos(toRad(a[0]))*Math.cos(toRad(b[0]))*Math.sin(dLon/2)**2
  return 6371*2*Math.atan2(Math.sqrt(s),Math.sqrt(1-s))
}
function nearbyCityNames(fromCity, radiusKm=28){
  const origin=cityCoord(fromCity)
  if(!origin) return [fromCity]
  return cities.filter((name,i)=>kmBetween(origin, coordinates[i])<=radiusKm)
}
function inCityArea(o){
  if(city===nationwide) return true
  const here=normalize(branchCity(o))
  if(here===normalize(city)) return true
  if(metroCities.some(name=>normalize(name)===normalize(city))){
    return metroCities.some(name=>normalize(name)===here)
  }
  return nearbyCityNames(city).some(name=>normalize(name)===here)
}
function districtKey(neighborhood, place){
  return neighborhood && place ? neighborhood+'||'+place : ''
}
function matchDistrict(o){
  if(!district) return true
  if(district.includes('||')){
    const [name, place]=district.split('||')
    return o.neighborhood===name && branchCity(o)===place
  }
  return o.neighborhood===district
}
function districtLabel(value=district){
  if(!value) return 'Todos os bairros'
  if(value.includes('||')){
    const [name, place]=value.split('||')
    return name+' · '+place.split(',')[0]
  }
  return value
}
function catalogCities(){
  return [...new Set(offers.filter(o=>!o.hiddenByAdmin).map(branchCity).filter(Boolean))]
}
function listedPlaces(){
  const names=new Set([...metroCities, ...catalogCities()])
  if(city && city!==nationwide) nearbyCityNames(city).forEach(name=>{
    if(catalogCities().some(c=>normalize(c)===normalize(name)) || metroCities.includes(name)) names.add(name)
  })
  return [...names].sort((a,b)=>a.localeCompare(b,'pt-BR'))
}
function placeFromTerm(term){
  if(!term || term.length<4) return null
  const cityHit=listedPlaces().concat(catalogCities()).find(name=>{
    const short=normalize(name.split(',')[0])
    return short===term || short.startsWith(term) || normalize(name).includes(term)
  })
  if(cityHit) return {city:cityHit}
  const districtHit=offers.find(o=>!o.hiddenByAdmin && normalize(o.neighborhood)===term)
  if(districtHit) return {neighborhood:districtHit.neighborhood}
  return null
}
function localOffers(){
  return offers.filter(o=>!o.hiddenByAdmin && o.active!==false && !expired(o) && inCityArea(o) && matchDistrict(o))
}
function searchPool(){
  const term=normalize(query.trim())
  const place=placeFromTerm(term)
  const base=offers.filter(o=>!o.hiddenByAdmin && o.active!==false && !expired(o))
  if(place?.city) return base.filter(o=>normalize(branchCity(o))===normalize(place.city))
  if(place?.neighborhood) return base.filter(o=>normalize(o.neighborhood)===normalize(place.neighborhood))
  return localOffers()
}
function areaDistricts(){
  const list=offers.filter(o=>!o.hiddenByAdmin && inCityArea(o))
  const multi=city===nationwide || new Set(list.map(branchCity)).size>1
  const map=new Map()
  list.forEach(o=>{
    if(!o.neighborhood) return
    const key=multi ? districtKey(o.neighborhood, branchCity(o)) : o.neighborhood
    const label=multi ? o.neighborhood+' · '+branchCity(o).split(',')[0] : o.neighborhood
    if(!map.has(key)) map.set(key,{key,label,neighborhood:o.neighborhood,city:branchCity(o)})
  })
  return [...map.values()].sort((a,b)=>a.label.localeCompare(b.label,'pt-BR'))
}
function expired(o,date=new Date()){
  const iso=String(o.expires||'').replace(/^(\d{2})\/(\d{2})\/(\d{4})$/,'$3-$2-$1')
  return /^\d{4}-\d\d-\d\d$/.test(iso)&&date>new Date(iso+'T23:59:59.999')
}
function promoWindow(o,now=new Date()){
  const start=o.allowedStart||o.promoStart||'00:00'
  const end=o.allowedEnd||o.promoEnd||'24:00'
  const at=now.getHours()*60+now.getMinutes()
  const minutes=s=>Number(s.slice(0,2))*60+Number(s.slice(3,5))
  const from=minutes(start),until=minutes(end)
  const overnight=until<from && at<until
  const day=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'][(now.getDay()+(overnight?6:0))%7]
  const valid=!o.allowedDays?.length||o.allowedDays.includes(day)
  const active=valid&&(from===until || (until>from?at>=from&&at<until:at>=from||overnight))
  return {active,upcoming:valid&&at<from,start,end}
}
function availableNow(o){
  return !!o && !o.hiddenByAdmin && o.active!==false && !expired(o) && promoWindow(o).active
}
function todayWindow(o){
  const w=promoWindow(o)
  return (w.active||w.upcoming)&&(isOpen(o)||new Date().getHours()<o.openHour)
}
function bestOffers(list){
  const best=new Map()
  for(const o of list){
    const key=unitKey(o),old=best.get(key)
    if(!old || (availableNow(o)!==availableNow(old)?availableNow(o):Number(o.discount)>Number(old.discount))) best.set(key,o)
  }
  return [...best.values()]
}
function featurePriority(a,b){
  return Number(!!b.sponsored)-Number(!!a.sponsored) || b.discount-a.discount
}
function emptyArea(){
  const noCity=!offers.some(o=>!o.hiddenByAdmin&&inCityArea(o))
  return `<section class="empty panel"><h3>${noCity?'Ainda não temos empresas em '+escapeHTML(city):'Nenhuma oferta com estes filtros'}</h3>
    ${noCity?'<button class="primary" data-action="gps">Ativar localização</button><button data-action="city">Escolher cidade ou bairro</button><button data-place="-1">Ver todos os lugares</button>':'<button data-reset>Limpar busca e filtros</button>'}
    <a href="#sugerir">Sugerir uma empresa</a></section>`
}
function localHead(title,sub){
  return `<div class="localHead"><a href="#inicio">${icon('back')} Início</a>${cityButton()}</div><h1>${title}</h1><p>${sub}</p>`
}
function dayClub(){
  const list=bestOffers(localOffers().filter(o=>o.promoStart||o.allowedStart||o.allowedEnd||o.promoEnd))
  const rows=list.filter(o=>todayWindow(o)).sort(featurePriority)
  return localHead('Clube do dia','Ofertas com horário especial. Confira as regras antes de sair.')+
    (rows.length?`<div class="grid">${rows.map(o=>{
      const w=promoWindow(o)
      return `<div><p class="dayTime">${w.active?'Até '+w.end:'Das '+w.start+' às '+w.end}</p>${card(o)}</div>`
    }).join('')}</div>`:'<section class="panel">Nenhuma promoção por horário disponível hoje. <a href="#explorar">Ver outras ofertas →</a></section>')
}
let outingKind='familia',outingOffset=0
function outing(){
  const pool=bestOffers(localOffers().filter(o=>o.occasions?.includes(outingKind))).sort((a,b)=>km(a)-km(b))
  const start=outingOffset%Math.max(1,pool.length)
  const choices=pool.slice(start).concat(pool.slice(0,start)).slice(0,3)
  return localHead('Roteiro econômico','Escolha uma ocasião e estime a economia em até três paradas. Use apenas valores de produtos participantes.')+
    `<div class="switches">${occasionOptions.map(([id,label])=>`<button data-kind="${id}" aria-pressed="${id===outingKind}">${label}</button>`).join('')}</div>
    ${choices.length?`<div class="tripList">${choices.map((o,i)=>`<div class="panel">
      <a href="#oferta/${o.id}">${photo(o)}<span><b>${i+1}. ${escapeHTML(o.name)}</b><small>${deal(o)}</small></span>${icon('right')}</a>
      <label>Gasto previsto (R$)<input data-budget="${o.id}" type="number" inputmode="decimal" step="0.01" min="0" max="999999" placeholder="0,00"></label>
      <small>${o.min?'Mínimo de '+money(o.min)+' · ':''}${availableNow(o)?'Sujeito às regras da oferta':'Fora do horário promocional'}</small>
    </div>`).join('')}</div>
    <p class="tripTotal" role="status">Economia estimada · ${money(0)}</p>
    ${pool.length>3?'<button class="primary" data-reroll>Trocar sugestões</button>':''}`:emptyArea()}`
}
document.addEventListener('input',e=>{
  if(!e.target.matches('[data-budget]'))return
  let cents=0
  for(const field of main.querySelectorAll('[data-budget]')){
    const item=offers.find(o=>o.id===field.dataset.budget)
    const amount=field.valueAsNumber
    if(field.validity.valid&&amount>=Number(item.min||0)&&availableNow(item))cents+=Math.round(amount*item.discount)
  }
  main.querySelector('.tripTotal').textContent='Economia estimada · '+money(cents/100)
})
document.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(!b)return
  if(b.dataset.kind){outingKind=b.dataset.kind;outingOffset=0}
  else if(b.hasAttribute('data-reroll'))outingOffset++
  else return
  render()
})
function companiesSponsored(){return localOffers().some(o=>o.sponsored)}
