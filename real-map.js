/* Novaes Connect — Mapa Interativo Real (OpenStreetMap Slippy Tiles, zero deps JS, CSP-safe) */
const novaesMap = (() => {
  const TILE_SIZE = 256
  let zoom = 14
  let centerLat = -29.8555
  let centerLon = -51.2738
  let selectedId = ''
  let lastCity = ''
  let currentItems = []
  let activeHost = null
  let dragging = false
  let dragStart = null

  function latLonToWorld(lat, lon, z) {
    const scale = TILE_SIZE * Math.pow(2, z)
    const sinLat = Math.sin(lat * Math.PI / 180)
    const x = ((lon + 180) / 360) * scale
    const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale
    return { x, y }
  }
  function worldToLatLon(x, y, z) {
    const scale = TILE_SIZE * Math.pow(2, z)
    const lon = (x / scale) * 360 - 180
    const n = Math.PI - (2 * Math.PI * y) / scale
    const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))
    return { lat, lon }
  }

  function cityCenterOf(cityName) {
    if (typeof cities !== 'undefined' && typeof coordinates !== 'undefined') {
      const idx = cities.indexOf(cityName)
      if (idx >= 0 && coordinates[idx]) return { lat: coordinates[idx][0], lon: coordinates[idx][1] }
    }
    return { lat: -29.8555, lon: -51.2738 } // Nova Santa Rita, RS fallback
  }

  // Posiciona lojas demo de forma determinística ao redor do centro da cidade escolhida
  function storeLatLon(o, base, i) {
    if (typeof o.lat === 'number' && typeof o.lon === 'number') return { lat: o.lat, lon: o.lon }
    const distKm = Math.max(0.25, Math.min(4.5, Number(String(o.km || '1').replace(',', '.')) || 1))
    let hash = 0
    const seed = String(o.id || o.name || i)
    for (let k = 0; k < seed.length; k++) hash = ((hash << 5) - hash + seed.charCodeAt(k)) | 0
    const angle = ((Math.abs(hash) % 360) * Math.PI) / 180
    const dLat = (Math.cos(angle) * distKm) / 111.32
    const dLon = (Math.sin(angle) * distKm) / (111.32 * Math.max(0.3, Math.cos(base.lat * Math.PI / 180)))
    return { lat: base.lat + dLat, lon: base.lon + dLon }
  }

  function renderHtml(items, cityName) {
    const label = cityName === (typeof nationwide !== 'undefined' ? nationwide : 'Todo o Brasil')
      ? 'Nova Santa Rita, RS'
      : cityName
    return `<div class="rmapWrap">
      <div class="rmapHead">
        <span><strong>Mapa interativo</strong> · ${typeof escapeHTML === 'function' ? escapeHTML(label) : label} (${items.length} loja${items.length === 1 ? '' : 's'})</span>
        <small>Arraste ou dê zoom · Posições ilustrativas</small>
      </div>
      <div class="rmapViewport" id="rmapView" role="region" aria-label="Mapa de empresas parceiras"></div>
      <div class="rmapAttr">Mapa © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a></div>
    </div>`
  }

  function paint() {
    const vp = activeHost
    if (!vp || !vp.isConnected) return
    const w = vp.clientWidth || 340
    const h = vp.clientHeight || 340
    const cWorld = latLonToWorld(centerLat, centerLon, zoom)
    const topLeftX = cWorld.x - w / 2
    const topLeftY = cWorld.y - h / 2
    const maxTile = Math.pow(2, zoom)

    const minTX = Math.floor(topLeftX / TILE_SIZE)
    const maxTX = Math.floor((topLeftX + w) / TILE_SIZE)
    const minTY = Math.floor(topLeftY / TILE_SIZE)
    const maxTY = Math.floor((topLeftY + h) / TILE_SIZE)

    const tiles = []
    for (let tx = minTX; tx <= maxTX; tx++) {
      for (let ty = minTY; ty <= maxTY; ty++) {
        if (ty < 0 || ty >= maxTile) continue
        const wrapX = ((tx % maxTile) + maxTile) % maxTile
        const left = Math.round(tx * TILE_SIZE - topLeftX)
        const top = Math.round(ty * TILE_SIZE - topLeftY)
        const sub = ['a', 'b', 'c'][(wrapX + ty) % 3]
        tiles.push(`<img class="rmapTile" src="https://${sub}.tile.openstreetmap.org/${zoom}/${wrapX}/${ty}.png" alt="" style="left:${left}px;top:${top}px" loading="lazy">`)
      }
    }

    const base = cityCenterOf(lastCity)
    const esc = typeof escapeHTML === 'function' ? escapeHTML : (s => String(s))
    const pins = currentItems.map((o, i) => {
      const ll = storeLatLon(o, base, i)
      const pw = latLonToWorld(ll.lat, ll.lon, zoom)
      const px = Math.round(pw.x - topLeftX)
      const py = Math.round(pw.y - topLeftY)
      if (px < -60 || px > w + 60 || py < -60 || py > h + 60) return ''
      return `<button type="button" class="rmapPin${selectedId === o.id ? ' isSel' : ''}" data-rmap-pin="${esc(o.id)}" style="left:${px}px;top:${py}px" title="${esc(o.name)}">${o.discount}% OFF</button>`
    }).join('')

    const sel = currentItems.find(o => o.id === selectedId)
    let popup = ''
    if (sel) {
      const ll = storeLatLon(sel, base, currentItems.indexOf(sel))
      const code = typeof getStoreCode === 'function' ? `#${getStoreCode(sel.name)} · ` : ''
      const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${ll.lat.toFixed(5)},${ll.lon.toFixed(5)}`
      popup = `<div class="rmapPopup">
        <div>
          <strong>${esc(code + sel.name)}</strong>
          <small>${sel.discount}% OFF · ${esc(sel.neighborhood)} · ${esc(sel.km)} km</small>
        </div>
        <div class="rmapPopupActions">
          <a class="rmapGo" href="#empresa/${esc(sel.id)}">Ver loja</a>
          <a class="rmapRoute" href="${mapsUrl}" target="_blank" rel="noopener noreferrer">Traçar rota</a>
          <button type="button" class="rmapClose" data-rmap-close aria-label="Fechar">×</button>
        </div>
      </div>`
    }

    vp.innerHTML = `${tiles.join('')}${pins}
      <div class="rmapControls">
        <button type="button" data-rmap-zoom="1" aria-label="Aproximar mapa">+</button>
        <button type="button" data-rmap-zoom="-1" aria-label="Afastar mapa">−</button>
        <button type="button" data-rmap-reset aria-label="Centralizar na cidade" title="Centralizar">⌖</button>
      </div>
      ${popup}`
  }

  function mount(items, cityName) {
    const vp = document.getElementById('rmapView')
    if (!vp) return
    activeHost = vp
    currentItems = items || []
    if (lastCity !== cityName) {
      lastCity = cityName
      const c = cityCenterOf(cityName)
      centerLat = c.lat
      centerLon = c.lon
      zoom = 13
      selectedId = currentItems[0]?.id || ''
    }
    paint()

    vp.addEventListener('pointerdown', e => {
      if (e.target.closest('button, a')) return
      dragging = true
      const c = latLonToWorld(centerLat, centerLon, zoom)
      dragStart = { x: e.clientX, y: e.clientY, wx: c.x, wy: c.y }
      vp.setPointerCapture?.(e.pointerId)
    })
    vp.addEventListener('pointermove', e => {
      if (!dragging || !dragStart) return
      const dx = e.clientX - dragStart.x
      const dy = e.clientY - dragStart.y
      const ll = worldToLatLon(dragStart.wx - dx, dragStart.wy - dy, zoom)
      centerLat = Math.max(-80, Math.min(80, ll.lat))
      centerLon = ll.lon
      paint()
    })
    const stopDrag = () => { dragging = false; dragStart = null }
    vp.addEventListener('pointerup', stopDrag)
    vp.addEventListener('pointercancel', stopDrag)

    vp.addEventListener('click', e => {
      const pin = e.target.closest('[data-rmap-pin]')
      if (pin) {
        selectedId = pin.dataset.rmapPin
        paint()
        return
      }
      const zBtn = e.target.closest('[data-rmap-zoom]')
      if (zBtn) {
        zoom = Math.max(10, Math.min(17, zoom + Number(zBtn.dataset.rmapZoom)))
        paint()
        return
      }
      if (e.target.closest('[data-rmap-reset]')) {
        const c = cityCenterOf(lastCity)
        centerLat = c.lat
        centerLon = c.lon
        zoom = 13
        paint()
        return
      }
      if (e.target.closest('[data-rmap-close]')) {
        selectedId = ''
        paint()
      }
    })
  }

  return { renderHtml, mount }
})()
