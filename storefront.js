function shopWebLink(value){
  try {
    const link=new URL(value)
    return link.protocol==='https:'&&!link.username&&!link.password ? link.href : ''
  } catch {return ''}
}
function shopActions(preview){
  const links=[['website','Site oficial'],['menu','Cardápio digital'],['orders','Fazer pedido']]
  return links.map(([key,label])=>{
    const url=shopWebLink(preview[key])
    return url?`<a class="nc-shop-link" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">${label} ↗ <small>${escapeHTML(new URL(url).hostname)}</small></a>`:''
  }).join('')
}
// Vitrine pública. Dados do catálogo são demonstrativos e nunca acionam contatos externos.
function storeOffers(o) {
  return offers.filter(item => !item.hiddenByAdmin && unitKey(item)===unitKey(o))
}

function storeHours(o) {
  if (o.promoStart && o.promoEnd) return escapeHTML(`${o.promoStart} – ${o.promoEnd}`)
  return [o.openHour, o.closeHour].map(hour => String(hour).padStart(2, '0') + 'h').join(' – ')
}
function liveHoursLabel(o) {
  const open = typeof isOpen === 'function' ? isOpen(o) : false
  const openAt = String(o.openHour ?? 9).padStart(2, '0') + 'h'
  const closeAt = String(o.closeHour ?? 19).padStart(2, '0') + 'h'
  return open ? `Aberto agora · fecha às ${closeAt}` : `Fechado · abre às ${openAt}`
}
function storeInstagram(o) {
  const preview = typeof platformConfig !== 'undefined' ? platformConfig.state.shopPreviews?.[o.name] || {} : {}
  const raw = String(preview.instagram || o.instagram || '').trim()
  if (!raw) return null
  const handle = raw.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/\/.*$/, '')
  if (!/^[A-Za-z0-9._]{2,30}$/.test(handle)) return null
  return { handle: '@' + handle, url: 'https://www.instagram.com/' + handle + '/' }
}
function storeRating(o) {
  const rating = Number(o.rating)
  const count = Number(o.reviewCount) || 0
  if (!Number.isFinite(rating) || rating <= 0) return { label: 'Sem avaliações ainda', stars: '' }
  const rounded = Math.round(rating * 10) / 10
  return {
    label: `${rounded.toFixed(1).replace('.', ',')} · ${count} ${count === 1 ? 'avaliação' : 'avaliações'}${o.demo ? ' · demonstração' : ''}`,
    stars: '★'.repeat(Math.max(1, Math.min(5, Math.round(rounded))))
  }
}
function storeTrust(o) {
  if (!o) return ''
  const open = typeof isOpen === 'function' ? isOpen(o) : false
  const rating = storeRating(o)
  const insta = storeInstagram(o)
  return `<section class="nc-trust" aria-label="Informações da loja">
    <div><small>Avaliações</small><strong>${rating.stars ? `<span class="nc-stars" aria-hidden="true">${rating.stars}</span> ` : ''}${escapeHTML(rating.label)}</strong></div>
    <div><small>Horário</small><strong class="${open ? 'nc-open' : ''}">${escapeHTML(liveHoursLabel(o))}</strong></div>
    ${insta ? `<a class="nc-insta" href="${escapeHTML(insta.url)}" target="_blank" rel="noopener noreferrer">Instagram ${escapeHTML(insta.handle)}</a>` : '<span class="nc-insta isMuted">Instagram indisponível</span>'}
  </section>`
}
function storeDays(o) {
  if (Array.isArray(o.allowedDays) && o.allowedDays.length && o.allowedDays.length < 7) {
    return o.allowedDays.join(', ')
  }
  return 'Todos os dias'
}

function storeAddress(o) {
  return escapeHTML([o.address, o.neighborhood, o.city||'Nova Santa Rita, RS'].join(' · '))
}

function storePhotos(o) {
  return [...new Set([o.photo, ...(o.gallery || []), ...storeOffers(o).map(item => item.photo)])]
}

function storeCover(o) {
  const open = typeof isOpen === 'function' ? isOpen(o) : false
  return `<div class="photo cover nc-cover">
    ${photo(o)}
    <button data-action="back" aria-label="Voltar">${icon('back')}</button>
    <span class="nc-openBadge ${open?'isOpen':'isClosed'}">${open?'Aberto agora':'Fechado'}</span>
    ${favorite(o)}
  </div>`
}

function storeUse(o) {
  return `<button class="primary" data-action="join" data-id="${o.id}">Usar este cupom ${icon('right')}</button>`
}

function storeBenefit(o) {
  return `<section class="nc-box nc-deal">
    <a href="#oferta/${o.id}">
      <span class="nc-tag">${icon('tag')}</span>
      <div><h3>${deal(o)}</h3><small>Ver oferta e regras</small></div>${icon('right')}
    </a>
    <p>${escapeHTML(o.rule)}</p>
    <small>${storeDays(o)} · ${storeHours(o)}</small>
    ${storeUse(o)}
  </section>`
}

function storefront(o) {
  const preview=platformConfig.state.shopPreviews?.[o.name]||{}
  const accent=/^#[0-9a-f]{6}$/i.test(preview.accent)?preview.accent:'#7900ff'
  const initials = o.name.split(/\s+/).slice(0,2).map(word => word[0]).join('')
  const open = isOpen(o)
  const menu = /pizza|restaur|sorvet|açaí|cafeter|padaria|hambúrg|hamburg/i.test(o.category)
  const deals = storeOffers(o)
  const mainDeal = deals.find(item => item.id===o.id) || deals[0] || o
  return `${storeCover(o)}
  <div class="nc-shop">
    <header class="nc-heading">
      <span aria-hidden="true" class="nc-logo" style="border:4px solid ${accent}">${escapeHTML(initials)}</span>
      <div><small>${escapeHTML(o.category)} · ${escapeHTML(o.neighborhood)} · ${o.km} km · <strong class="nc-code">Código #${typeof getStoreCode==='function'?getStoreCode(o.name):''}</strong></small><h1>${escapeHTML(o.name)}</h1>${o.founding?'<span class="badgeTag isFounder">Parceiro Fundador</span>':''}${o.clubExclusive?'<span class="badgeTag isClub">Exclusivo do clube</span>':''}</div>
    </header>
    <p class="nc-hoursLine">${escapeHTML(storeRating(o).label)} · ${escapeHTML(liveHoursLabel(o))}</p>
    <section class="nc-box nc-deal nc-dealHero">
      <div class="nc-dealTop"><b>${mainDeal.discount}% OFF</b><span>${escapeHTML(mainDeal.terms)}</span></div>
      <p>${escapeHTML(mainDeal.rule)}</p>
      <small>1 cupom por loja neste mês · mostre o QR no caixa</small>
      ${storeUse(mainDeal)}
    </section>
    ${deals.filter(item => item.id!==mainDeal.id).map(storeBenefit).join('')}
    <p>${escapeHTML(preview.about||o.description)}</p>
    ${preview.sponsored?'<small>Patrocinado · Prévia local</small>':''}
    ${shopActions(preview)}
    ${Array.isArray(o.occasions)&&o.occasions.length?`<div class="occTags nc-occ">${o.occasions.map(k=>`<span>${occasionLabels[k]||k}</span>`).join('')}</div>`:''}
    ${storeTrust(o)}
    <div class="nc-meta"><b class="${open?'nc-open':''}">${open?'Aberto agora':'Fechado'}</b> · Todos os dias, ${o.openHour}h – ${o.closeHour}h</div>
    <div class="nc-controls">
      <button data-store="address">${icon('pin')} Localização</button>
      <button class="nc-waInline" data-store="whatsapp">WhatsApp</button>
      <button data-store="share"><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8 11l7-5M8 13l7 5"/></svg>Compartilhar</button>
    </div>
    <h2>Galeria</h2>
    <div class="nc-gallery">${storePhotos(o).map((asset,i)=>`<button class="photo" data-store="zoom" data-index="${i}" aria-label="Ampliar foto ${i+1} de ${escapeHTML(o.name)}">${photo({...o,photo:asset})}</button>`).join('')}</div>
    <h2>Visite a empresa</h2>
    <div class="nc-box">
      <p>${storeAddress(o)}</p>
      <button class="nc-menu" data-store="menu">${menu?'Cardápio digital':'Produtos e serviços'} ${icon('right')}</button>
      <details><summary>Contatos e redes sociais</summary>
        <p>Empresa fictícia. Os canais abaixo são ilustrativos.</p>
        <dl><dt>Telefone</dt><dd>(00) 0000-0000</dd><dt>WhatsApp</dt><dd>(00) 90000-0000</dd>
        <dt>Instagram</dt><dd>${escapeHTML(storeInstagram(o)?.handle || 'Indisponível')}</dd>
        <dt>Site oficial</dt><dd>${o.id}.example</dd></dl>
      </details>
    </div>
  </div>`
}

function detail(o) {
  const minimum = o.min ? money(o.min) : 'Sem mínimo'
  return `${storeCover(o)}
    <div class="nc-shop">
      <a class="nc-company" href="#empresa/${storeOffers(o)[0]?.id||o.id}">${escapeHTML(o.name)} ${icon('right')}</a>
      <p>${escapeHTML(o.neighborhood)} · ${escapeHTML(o.city||'Nova Santa Rita, RS')} · ${o.km} km</p>
      ${storeTrust(o)}
      <section class="nc-highlight">
        <h1>${o.discount}% OFF</h1>
        <p>${escapeHTML(o.terms)}</p>
        ${o.clubExclusive?'<p><strong>Oferta exclusiva do clube</strong> · só para associados Novaes Connect.</p>':''}
        <p>${icon('users')} 1º cupom grátis para testar · 15 dias por R$ 4,90 · depois ${typeof platformConfig!=='undefined'?money(platformConfig.state.monthlyCents/100):'R$ 13,90'}/mês</p>
      </section>
      ${storeUse(o)}
      <a class="nc-waBtn" href="https://wa.me/?text=${encodeURIComponent(`Olha essa oferta no Novaes Connect! ${escapeHTML(o.name)}${typeof getStoreCode==='function'?` (#${getStoreCode(o.name)})`:''}: ${deal(o)} — https://novaes-connect.vercel.app/#oferta/${o.id}`)}" target="_blank" rel="noopener noreferrer">Chamar amigos no WhatsApp</a>
      <h2>Regras da oferta</h2>
      <section class="nc-box">
        <p>${escapeHTML(o.rule)} Não cumulativo com outras promoções.</p>
        <dl>
          <dt>Participam</dt><dd>${escapeHTML(o.products)}</dd>
          <dt>Válido até</dt><dd>${o.expires}</dd>
          <dt>Dias permitidos</dt><dd>${storeDays(o)}</dd>
          <dt>Horário permitido</dt><dd>${storeHours(o)}</dd>
          <dt>Limite</dt><dd>${escapeHTML(o.limit)}</dd>
          <dt>Na mesa / em grupo</dt><dd>${o.allowGroup === false ? 'Apenas 1 uso por mesa/pedido' : 'Cada pessoa com o app pode usar (mostrando seu próprio QR Code)'}</dd>
          <dt>Compra mínima</dt><dd>${minimum}</dd>
          <dt>Primeira compra</dt><dd>${o.first?'Obrigatória':'Não exigida'}</dd>
        </dl>
      </section>
      <details class="nc-box nc-calculator"><summary>Simular minha economia</summary>
        <label>Valor dos itens participantes (R$)
          <input id="store-amount" data-store-amount="${o.id}" type="text" inputmode="decimal" maxlength="12" value="100,00">
        </label>
        <output for="store-amount">${storeSavings(o,'100,00')}</output>
      </details>
      ${steps}
    </div>`
}

function storeSavings(o, amount) {
  const value = amount.trim()
  const cents = Math.round(Number(value.replace(',', '.')) * 100)
  if (!/^\d{1,9}([.,]\d{1,2})?$/.test(value) || cents < 1) return 'Informe um valor positivo, como 50,00.'
  if (cents < Math.round(o.min * 100)) return 'Compra mínima de ' + money(o.min) + '.'
  const discount = Math.round(cents * o.discount / 100)
  return `Você economizaria ${money(discount/100)} e pagaria ${money((cents-discount)/100)}.`
}

document.addEventListener('input', event => {
  const field = event.target.closest('[data-store-amount]')
  if (!field) return
  const o = offers.find(item => item.id === field.dataset.storeAmount)
  field.closest('details').querySelector('output').textContent = storeSavings(o,field.value)
})

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-store]')
  if (!button) return
  const o = offers.find(item => location.hash === '#empresa/' + item.id || location.hash === '#oferta/' + item.id)
  if (!o) return
  switch(button.dataset.store) {
    case 'whatsapp': {
      const code = typeof getStoreCode === 'function' ? ` (#${getStoreCode(o.name)})` : ''
      const msg = `Olha esse desconto no Novaes Connect! ${escapeHTML(o.name)}${code}: ${deal(o)} — https://novaes-connect.vercel.app/#empresa/${o.id}`
      window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer')
      break
    }
    case 'address':
      notice('Localização demonstrativa', `<p>${storeAddress(o)}</p><p>Distância ilustrativa de ${o.km} km. Este endereço fictício não possui rota real.</p>`)
      break
    case 'zoom': {
      const asset = storePhotos(o)[Number(button.dataset.index)]
      notice(o.name, `<div class="photo nc-zoom">${photo({...o,photo:asset})}</div>`)
      break
    }
    case 'menu':
      notice(button.textContent.trim(), storeOffers(o).map(item => `<p><strong>${item.products}</strong><br>${deal(item)}</p>`).join('') + '<small>Catálogo demonstrativo. Pedidos indisponíveis.</small>')
      break
    case 'share': {
      const url = location.href
      const title = o.name + ' · Novaes Connect (demonstração)'
      try {
        if (navigator.share) await navigator.share({title, text:title, url})
        else {
          await navigator.clipboard.writeText(url)
          notice('Link copiado', 'O link da prévia local funciona apenas neste dispositivo.')
        }
      } catch (error) {
        if (error.name !== 'AbortError') notice('Copie o link local', `<input aria-label="Link local" readonly value="${escapeHTML(url)}">`)
      }
      break
    }
  }
})
