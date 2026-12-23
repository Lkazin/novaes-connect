/* Roleta semanal do clube. Prêmios baratos das lojas parceiras. */
const novaesClub = (() => {
  let catalog = []
  let play = null
  let stampCounts = {}
  let loaded = false
  let spinning = false
  let activeQr = null
  let qrTimer = null
  let qrPoll = null
  let lastSpin = null

  const esc = s => typeof escapeHTML === 'function' ? escapeHTML(s) : String(s ?? '')
  const signedIn = () => typeof supabaseAdapter !== 'undefined' && !!supabaseAdapter.getAuthSession?.()?.access_token

  function programOf(name) {
    return catalog.find(p => p.store_name === name) || null
  }
  function cashierVisits(name) {
    return Number(stampCounts[name]) || 0
  }
  function rouletteStores() {
    return catalog.filter(p => p.roulette_enabled && Array.isArray(p.prizes) && p.prizes.length)
  }
  function slices() {
    const list = []
    rouletteStores().forEach(store => {
      store.prizes.forEach(prize => list.push({ store: store.store_name, label: prize.label }))
    })
    list.push({ store: '', label: 'Não foi dessa vez' })
    return list.slice(0, 8)
  }

  async function loadPublic(force = false) {
    if (loaded && !force) return
    if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getPublicLoyaltyCatalog) {
      loaded = true
      return
    }
    try {
      const [cat, counts] = await Promise.all([
        supabaseAdapter.getPublicLoyaltyCatalog(),
        supabaseAdapter.getStoreStampCounts?.()
      ])
      catalog = Array.isArray(cat) ? cat : []
      stampCounts = counts && typeof counts === 'object' && !Array.isArray(counts) ? counts : {}
    } catch {
      catalog = []
    }
    loaded = true
  }

  async function loadPlay(force = false) {
    if (!signedIn() || !supabaseAdapter.getMyClubPlay) {
      play = null
      return
    }
    if (play && !force) return
    try {
      const res = await supabaseAdapter.getMyClubPlay()
      play = res?.ok ? res : null
    } catch {
      play = null
    }
  }

  async function boot() {
    await loadPublic()
    await loadPlay()
    if (typeof main !== 'undefined' && (main.matches('.inicio,.roleta,.storefront') || location.hash.startsWith('#empresa/'))) {
      if (typeof render === 'function' && !main.querySelector('input:focus,select:focus')) render()
    }
  }

  function homeStrip() {
    const cap = typeof platformConfig !== 'undefined' ? (platformConfig.state.monthlyCouponCap || 6) : 6
    const remaining = typeof accountStatus === 'function' && accountStatus()?.hasActivePaidPlan
      ? cap
      : cap
    const spin = play?.spin
    const canSpin = play?.can_spin
    const prizeLine = spin?.won
      ? `${spin.prize_label} · ${spin.store_name}`
      : spin
        ? 'Você já girou nesta semana'
        : canSpin
          ? 'Seu giro da semana está liberado'
          : 'Entre com plano ativo para girar'
    return `<section class="clubPlay" aria-label="Jogo do clube">
      <a class="clubPlayCard" href="#qr">
        <small>Cupons do mês</small>
        <strong>${cap} por mês</strong>
        <span>1 cupom por loja · o saldo volta no dia 1</span>
      </a>
      <a class="clubPlayCard isSpin" href="#roleta">
        <small>Roleta da semana</small>
        <strong>${spin?.won ? 'Prêmio liberado' : '1 giro'}</strong>
        <span>${esc(prizeLine)}</span>
      </a>
    </section>`
  }

  function storeBlock(o) {
    const prog = programOf(o.name)
    if (!prog?.roulette_enabled) return ''
    const prizes = (prog.prizes || []).map(p => esc(p.label)).join(' · ')
    return `<section class="nc-box clubStore">
      <small>Roleta do clube</small>
      <h2>Esta loja entra na roleta da semana</h2>
      <p>${prizes || 'Prêmios simples da casa, como bebida, adicional ou sobremesa.'}</p>
      <a class="primary" href="#roleta">Ver a roleta ${typeof icon === 'function' ? icon('right') : ''}</a>
    </section>`
  }

  function wheelHtml() {
    const items = slices()
    const step = 360 / items.length
    const gradient = items.map((item, i) => {
      const color = i === items.length - 1 ? '#efe6fb' : (i % 2 ? '#7900ff' : '#c4007a')
      return `${color} ${i * step}deg ${(i + 1) * step}deg`
    }).join(',')
    return `<div class="clubWheelWrap">
      <div class="clubWheelPointer" aria-hidden="true"></div>
      <div class="clubWheel" id="clubWheel" style="background:conic-gradient(${gradient})">
        ${items.map((item, i) => `<span style="transform:rotate(${i * step + step / 2}deg)"><b>${esc(item.label)}</b></span>`).join('')}
      </div>
    </div>`
  }

  function qrScreen() {
    if (!activeQr) return ''
    const code = activeQr.numeric_code
    const svg = typeof qrSvg !== 'undefined' ? qrSvg.render('NC:' + code, 212) : ''
    const left = Math.max(0, Math.ceil((new Date(activeQr.expires_at).getTime() - Date.now()) / 1000))
    return `<section class="acPanel acTicket clubQr">
      <small>Prêmio da roleta</small>
      <h2>${esc(activeQr.store_name)}</h2>
      <p>${esc(activeQr.offer_title)}</p>
      <div class="acQrBox">${svg}</div>
      <strong class="acNumCode">${String(code).replace(/(\d{3})(\d{3})/, '$1 $2')}</strong>
      <p>Mostre no caixa · ${left}s</p>
      <button type="button" class="primary" data-club="cancelQr">Cancelar código</button>
    </section>`
  }

  function screen() {
    loadPublic().then(() => loadPlay()).then(() => {
      if (main.matches('.roleta') && !spinning && !activeQr) {
        const root = main.querySelector('.clubRoulette')
        if (root && !root.dataset.ready) render()
      }
    })
    if (activeQr && new Date(activeQr.expires_at).getTime() > Date.now()) {
      startQrWatch()
      return `${typeof logo === 'function' ? logo() : ''}<div class="clubRoulette" data-ready="1"><h1>Roleta da semana</h1>${qrScreen()}</div>`
    }
    const spin = play?.spin || lastSpin
    const prizes = rouletteStores()
    const status = !signedIn()
      ? 'Entre na sua conta para girar.'
      : play && !play.subscriber
        ? 'A roleta é para associados com plano ativo.'
        : spin?.won && spin.status === 'available'
          ? `Você ganhou ${spin.prize_label} em ${spin.store_name}.`
          : spin
            ? (spin.won ? 'Este prêmio já foi retirado.' : 'Não foi dessa vez. O próximo giro libera na segunda.')
            : prizes.length
              ? 'Um giro por semana. Os prêmios são simples e saem da própria loja.'
              : 'As lojas ainda estão cadastrando os prêmios.'
    return `${typeof logo === 'function' ? logo() : ''}
    <div class="clubRoulette" data-ready="${loaded ? '1' : ''}">
      <div class="nfHead"><div><h1>Roleta da semana</h1><p>${esc(status)}</p></div></div>
      ${wheelHtml()}
      <div class="clubSpinActions">
        ${spin?.won && spin.status === 'available'
          ? `<button type="button" class="primary" data-club="prizeQr">Gerar QR do prêmio</button>`
          : `<button type="button" class="primary" data-club="spin" ${spinning || !prizes.length ? 'disabled' : ''}>${spinning ? 'Girando…' : 'Girar agora'}</button>`}
        <a class="clubGhost" href="#inicio">Voltar ao início</a>
      </div>
      <section class="clubPrizeList">
        <h2>Prêmios desta semana</h2>
        ${prizes.length ? prizes.map(store => `<article><strong>${esc(store.store_name)}</strong><small>${(store.prizes || []).map(p => esc(p.label)).join(' · ')}</small></article>`).join('') : '<p>Nenhuma loja ativou a roleta ainda.</p>'}
      </section>
    </div>`
  }

  function startQrWatch() {
    clearInterval(qrTimer)
    clearInterval(qrPoll)
    qrTimer = setInterval(() => {
      if (!activeQr) return
      if (new Date(activeQr.expires_at).getTime() <= Date.now()) {
        activeQr = null
        if (main.matches('.roleta')) render()
        return
      }
      const clock = main.querySelector('.clubQr p:last-of-type')
      if (clock) clock.textContent = `Mostre no caixa · ${Math.max(0, Math.ceil((new Date(activeQr.expires_at).getTime() - Date.now()) / 1000))}s`
    }, 1000)
    qrPoll = setInterval(async () => {
      if (!activeQr?.token_id || !supabaseAdapter.getLiveQrStatus) return
      try {
        const st = await supabaseAdapter.getLiveQrStatus(activeQr.token_id)
        if (st?.status === 'used') {
          clearInterval(qrTimer); clearInterval(qrPoll)
          activeQr = null
          play = null
          if (typeof novaesNotify !== 'undefined') {
            novaesNotify.push({ title: 'Prêmio retirado', body: `${st.offer_title || 'Prêmio'} confirmado em ${st.store_name}.`, url: '#roleta', kind: 'offers' })
          }
          if (typeof notice === 'function') notice('Prêmio confirmado', `<p>O caixa validou <strong>${esc(st.offer_title || 'seu prêmio')}</strong> em <strong>${esc(st.store_name || '')}</strong>.</p>`)
          loadPlay(true).then(() => { if (main.matches('.roleta')) render() })
        } else if (st?.status === 'expired' || st?.status === 'cancelled') {
          activeQr = null
          if (main.matches('.roleta')) render()
        }
      } catch {}
    }, 3000)
  }

  async function spin() {
    if (spinning) return
    if (!signedIn()) {
      if (typeof notice === 'function') notice('Entre na sua conta', '<p>A roleta fica disponível depois do login.</p>')
      return
    }
    spinning = true
    render()
    const wheel = document.querySelector('#clubWheel')
    if (wheel) wheel.classList.add('isSpinning')
    try {
      const res = await supabaseAdapter.spinWeeklyRoulette()
      await new Promise(r => setTimeout(r, 1600))
      spinning = false
      if (!res?.ok) {
        if (typeof notice === 'function') notice('Roleta', `<p>${esc(res?.message || 'Não foi possível girar agora.')}</p>`)
        render()
        return
      }
      lastSpin = res
      play = null
      await loadPlay(true)
      if (typeof novaesNotify !== 'undefined') {
        novaesNotify.push({
          title: res.won ? 'Você ganhou na roleta' : 'Roleta da semana',
          body: res.won ? `${res.prize_label} em ${res.store_name}` : 'Não foi dessa vez. O próximo giro libera na segunda.',
          url: '#roleta',
          kind: 'offers'
        })
      }
      render()
    } catch {
      spinning = false
      if (typeof notice === 'function') notice('Erro de conexão', '<p>Não foi possível girar a roleta agora.</p>')
      render()
    }
  }

  async function makePrizeQr() {
    const spin = play?.spin || lastSpin
    const id = spin?.id || spin?.spin_id
    if (!id) return
    try {
      if (typeof pageLoader !== 'undefined') pageLoader.show('Gerando QR do prêmio…')
      const res = await supabaseAdapter.generateRouletteQr(id)
      if (typeof pageLoader !== 'undefined') pageLoader.hide()
      if (!res?.ok) {
        if (typeof notice === 'function') notice('Prêmio', `<p>${esc(res?.message || 'Não foi possível gerar o código.')}</p>`)
        return
      }
      activeQr = res
      render()
    } catch {
      if (typeof pageLoader !== 'undefined') pageLoader.hide()
      if (typeof notice === 'function') notice('Erro de conexão', '<p>Não foi possível gerar o QR do prêmio.</p>')
    }
  }

  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-club]')
    if (!btn) return
    const act = btn.dataset.club
    if (act === 'spin') spin()
    if (act === 'prizeQr') makePrizeQr()
    if (act === 'cancelQr') {
      if (activeQr?.token_id) supabaseAdapter.cancelLiveQr?.(activeQr.token_id)
      activeQr = null
      render()
    }
  })

  document.addEventListener('novaes-auth', () => { play = null; loadPlay(true).then(() => { if (main.matches('.inicio,.roleta')) render() }) })
  setTimeout(boot, 200)

  return { homeStrip, storeBlock, screen, cashierVisits, programOf, loadPublic, boot }
})()
