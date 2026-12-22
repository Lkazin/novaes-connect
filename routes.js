// Descoberta pública. Condições visuais nunca autorizam um resgate.
const demoCity='Nova Santa Rita, RS'
const branchCity=o=>o.city||demoCity
const unitKey=o=>[branchCity(o),o.locationId||o.unitId||o.businessId||o.name,o.address].join('|')
function enableNearby(){nearbyEnabled=city!==nationwide}
function localOffers(){
  return offers.filter(o=>!o.hiddenByAdmin && o.active!==false && !expired(o) &&
    (city===nationwide || normalize(branchCity(o))===normalize(city)) && (!district||o.neighborhood===district))
}
function areaDistricts(){
  return [...new Set(offers.filter(o=>!o.hiddenByAdmin&&(city===nationwide||branchCity(o)===city)).map(o=>o.neighborhood).filter(Boolean))].sort()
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
  const noCity=!offers.some(o=>!o.hiddenByAdmin&&(city===nationwide||branchCity(o)===city))
  return `<section class="empty panel"><h3>${noCity?'Ainda não temos empresas em '+escapeHTML(city):'Nenhuma oferta com estes filtros'}</h3>
    ${noCity?'<button class="primary" data-demo-city>Ver lojas de demonstração (Nova Santa Rita, RS)</button><button data-action="city">Escolher outra cidade</button><button data-place="-1">Ver todo o Brasil</button>':'<button data-reset>Limpar busca e filtros</button>'}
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
