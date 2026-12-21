/* Novaes Connect — Efeito "Economia desbloqueada" (Confete + Contador + Som) */
const novaesCelebrate = (() => {
  const colors = ['#7900ff', '#d4007a', '#ff1744', '#ffd166', '#10b981', '#a855f7']

  function playFanfare() {
    try {
      const prefs = JSON.parse(localStorage.getItem('novaes.notifyPrefs') || '{}')
      if (prefs.sound === false) return
      const Ctx = window.AudioContext || window.webkitAudioContext
      if (!Ctx) return
      const ctx = new Ctx()
      const now = ctx.currentTime
      const seq = [
        { f: 523.25, t: 0.00, d: 0.14 },
        { f: 659.25, t: 0.09, d: 0.16 },
        { f: 783.99, t: 0.18, d: 0.22 },
        { f: 1046.5, t: 0.28, d: 0.42 }
      ]
      for (const n of seq) {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(n.f, now + n.t)
        g.gain.setValueAtTime(0.0001, now + n.t)
        g.gain.exponentialRampToValueAtTime(0.11, now + n.t + 0.02)
        g.gain.exponentialRampToValueAtTime(0.0001, now + n.t + n.d)
        osc.connect(g)
        g.connect(ctx.destination)
        osc.start(now + n.t)
        osc.stop(now + n.t + n.d + 0.03)
      }
      if (navigator.vibrate) navigator.vibrate([80, 40, 120])
    } catch {}
  }

  function launchConfetti(durationMs = 2400) {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const canvas = document.createElement('canvas')
    canvas.className = 'celCanvas'
    canvas.width = window.innerWidth
    canvas.height = window.innerHeight
    document.body.appendChild(canvas)
    const ctx = canvas.getContext('2d')

    const count = Math.min(110, Math.round(window.innerWidth / 9))
    const parts = Array.from({ length: count }, (_, i) => {
      const fromLeft = i % 2 === 0
      return {
        x: fromLeft ? window.innerWidth * 0.18 : window.innerWidth * 0.82,
        y: window.innerHeight * 0.25,
        vx: (fromLeft ? 1 : -1) * (3 + Math.random() * 6.5) + (Math.random() - 0.5) * 4,
        vy: -7 - Math.random() * 7,
        size: 5 + Math.random() * 6,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.25,
        color: colors[i % colors.length],
        shape: i % 3
      }
    })

    const start = performance.now()
    function frame(now) {
      const elapsed = now - start
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      const fade = elapsed > durationMs - 550 ? Math.max(0, (durationMs - elapsed) / 550) : 1
      ctx.globalAlpha = fade
      for (const p of parts) {
        p.vy += 0.24
        p.vx *= 0.992
        p.x += p.vx
        p.y += p.vy
        p.rot += p.vr
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.fillStyle = p.color
        if (p.shape === 0) ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65)
        else if (p.shape === 1) { ctx.beginPath(); ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2); ctx.fill() }
        else { ctx.beginPath(); ctx.moveTo(0, -p.size * 0.55); ctx.lineTo(p.size * 0.5, p.size * 0.45); ctx.lineTo(-p.size * 0.5, p.size * 0.45); ctx.closePath(); ctx.fill() }
        ctx.restore()
      }
      if (elapsed < durationMs) requestAnimationFrame(frame)
      else canvas.remove()
    }
    requestAnimationFrame(frame)
  }

  function fire({ eyebrow = 'ECONOMIA DESBLOQUEADA', title = 'Parabéns!', subtitle = '', amountCents = 0 } = {}) {
    document.querySelectorAll('.celBanner').forEach(el => el.remove())
    const esc = typeof escapeHTML === 'function' ? escapeHTML : (s => String(s))
    const banner = document.createElement('div')
    banner.className = 'celBanner'
    banner.setAttribute('role', 'status')
    banner.innerHTML = `
      <span class="celEyebrow">✨ ${esc(eyebrow)}</span>
      <strong>${esc(title)}</strong>
      ${amountCents > 0 ? `<span class="celAmount" data-cel-amt>R$ 0,00</span>` : ''}
      ${subtitle ? `<small>${esc(subtitle)}</small>` : ''}`
    document.body.appendChild(banner)

    if (amountCents > 0) {
      const el = banner.querySelector('[data-cel-amt]')
      const start = performance.now()
      const dur = 760
      const step = now => {
        const t = Math.min(1, (now - start) / dur)
        const eased = 1 - Math.pow(1 - t, 3)
        const val = (amountCents * eased) / 100
        el.textContent = val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
        if (t < 1) requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    }

    launchConfetti()
    playFanfare()

    const dismiss = () => {
      banner.classList.add('isOut')
      setTimeout(() => banner.remove(), 280)
    }
    banner.addEventListener('click', dismiss)
    setTimeout(dismiss, 4200)
  }

  return { fire, launchConfetti, playFanfare }
})()
