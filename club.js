/* Contagem de visitas no caixa e faixa de cupons da home. */
const novaesClub = (() => {
  let stampCounts = {}
  let loaded = false

  function cashierVisits(name) {
    return Number(stampCounts[name]) || 0
  }

  async function loadPublic(force = false) {
    if (loaded && !force) return
    if (typeof supabaseAdapter === 'undefined' || !supabaseAdapter.getStoreStampCounts) {
      loaded = true
      return
    }
    try {
      const counts = await supabaseAdapter.getStoreStampCounts()
      stampCounts = counts && typeof counts === 'object' && !Array.isArray(counts) ? counts : {}
    } catch {
      stampCounts = {}
    }
    loaded = true
  }

  async function boot() {
    await loadPublic()
    if (typeof main !== 'undefined' && main.matches('.inicio,.explorar')) {
      if (typeof results === 'function' && !main.querySelector('input:focus,select:focus')) results()
    }
  }

  function homeStrip() {
    const cap = typeof platformConfig !== 'undefined' ? (platformConfig.state.monthlyCouponCap || 6) : 6
    return `<section class="clubPlay" aria-label="Cupons do clube">
      <a class="clubPlayCard" href="#qr">
        <small>Cupons do mês</small>
        <strong>${cap} por mês</strong>
        <span>1 cupom por loja · o saldo volta no dia 1</span>
      </a>
    </section>`
  }

  setTimeout(boot, 200)

  return { homeStrip, cashierVisits, loadPublic, boot }
})()
