// Favoritos da conta e métricas de uso do associado.
const novaesMember = (() => {
  const usageKey = 'novaes.usage'
  const emptyUsage = () => ({ searches: 0, storeViews: 0, favorites: 0, qrOpens: 0 })

  function readUsage() {
    try {
      const raw = JSON.parse(localStorage.getItem(usageKey) || 'null')
      return raw && typeof raw === 'object' ? { ...emptyUsage(), ...raw } : emptyUsage()
    } catch {
      return emptyUsage()
    }
  }

  function writeUsage(next) {
    try { localStorage.setItem(usageKey, JSON.stringify(next)) } catch {}
  }

  function currentUserId() {
    return typeof supabaseAdapter !== 'undefined' ? supabaseAdapter.getAuthSession?.()?.user?.id || '' : ''
  }

  async function track(kind) {
    const usage = readUsage()
    if (kind === 'search') usage.searches += 1
    if (kind === 'store') usage.storeViews += 1
    if (kind === 'favorite') usage.favorites += 1
    if (kind === 'qr') usage.qrOpens += 1
    writeUsage(usage)
    const uid = currentUserId()
    if (uid && typeof supabaseAdapter !== 'undefined' && supabaseAdapter.saveMyUsage) {
      supabaseAdapter.saveMyUsage(usage).catch(() => {})
    }
    return usage
  }

  function usage() {
    return readUsage()
  }

  function usagePanel() {
    const data = readUsage()
    return `<section class="acPanel usagePanel">
      <h2>Métricas de uso</h2>
      <div class="usageGrid">
        <div><small>Buscas</small><strong>${data.searches}</strong></div>
        <div><small>Lojas vistas</small><strong>${data.storeViews}</strong></div>
        <div><small>Favoritos</small><strong>${data.favorites}</strong></div>
        <div><small>QR Codes</small><strong>${data.qrOpens}</strong></div>
      </div>
      <p>${currentUserId() ? 'Os números acompanham a sua conta neste aparelho e no servidor, quando a sincronização estiver disponível.' : 'Entre na conta para guardar estas métricas junto do seu perfil.'}</p>
    </section>`
  }

  async function syncFavorites() {
    if (typeof favorites === 'undefined') return
    const uid = currentUserId()
    if (!uid || typeof supabaseAdapter === 'undefined' || !supabaseAdapter.listMyFavorites) return
    try {
      const remote = await supabaseAdapter.listMyFavorites()
      if (!Array.isArray(remote)) return
      const local = [...favorites]
      remote.forEach(id => favorites.add(id))
      saveList('saved', favorites)
      const missing = local.filter(id => !remote.includes(id))
      if (missing.length && supabaseAdapter.replaceMyFavorites) {
        await supabaseAdapter.replaceMyFavorites([...favorites])
      }
    } catch {}
  }

  async function persistFavorites() {
    saveList('saved', favorites)
    const uid = currentUserId()
    if (!uid || typeof supabaseAdapter === 'undefined' || !supabaseAdapter.replaceMyFavorites) return
    try { await supabaseAdapter.replaceMyFavorites([...favorites]) } catch {}
  }

  return { track, usage, usagePanel, syncFavorites, persistFavorites }
})()
