// Passe profissional da carteirinha Novaes Connect para Google Wallet / Apple Wallet.
const novaesWalletPass = (() => {
  const W = 1032
  const H = 648

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      if (!src) return resolve(null)
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => resolve(null)
      img.src = src
    })
  }

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2)
    ctx.beginPath()
    ctx.moveTo(x + radius, y)
    ctx.arcTo(x + w, y, x + w, y + h, radius)
    ctx.arcTo(x + w, y + h, x, y + h, radius)
    ctx.arcTo(x, y + h, x, y, radius)
    ctx.arcTo(x, y, x + w, y, radius)
    ctx.closePath()
  }

  function fitText(ctx, text, maxWidth) {
    const value = String(text || '')
    if (ctx.measureText(value).width <= maxWidth) return value
    let cut = value
    while (cut.length > 1 && ctx.measureText(cut + '…').width > maxWidth) cut = cut.slice(0, -1)
    return cut + '…'
  }

  async function render(data = {}) {
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')
    const gradient = ctx.createLinearGradient(0, 0, W, H)
    gradient.addColorStop(0, '#1d0740')
    gradient.addColorStop(0.48, '#5b00b8')
    gradient.addColorStop(0.82, '#c40072')
    gradient.addColorStop(1, '#ff2d6e')
    roundRect(ctx, 0, 0, W, H, 48)
    ctx.fillStyle = gradient
    ctx.fill()

    ctx.save()
    roundRect(ctx, 0, 0, W, H, 48)
    ctx.clip()
    ctx.globalAlpha = 0.12
    ctx.fillStyle = '#fff'
    for (let x = 28; x < W; x += 28) {
      for (let y = 28; y < H; y += 28) {
        ctx.beginPath()
        ctx.arc(x, y, 1.4, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.restore()

    const logo = await loadImage('assets/logo-white.svg') || await loadImage('assets/logo-pin.png')
    if (logo) ctx.drawImage(logo, 56, 48, 64, 64)
    ctx.fillStyle = '#fff'
    ctx.font = '800 34px Inter, Arial, sans-serif'
    ctx.fillText('Novaes Connect', logo ? 136 : 56, 90)

    const status = String(data.status || 'ASSOCIADO ATIVO')
    ctx.font = '800 18px Inter, Arial, sans-serif'
    const pillW = Math.max(210, ctx.measureText(status).width + 36)
    roundRect(ctx, W - 56 - pillW, 58, pillW, 42, 21)
    ctx.fillStyle = 'rgba(255,255,255,.16)'
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.fillText(status, W - 38 - pillW, 86)

    const avatar = await loadImage(data.avatar || '')
    ctx.save()
    ctx.beginPath()
    ctx.arc(108, 250, 52, 0, Math.PI * 2)
    ctx.closePath()
    ctx.clip()
    if (avatar) ctx.drawImage(avatar, 56, 198, 104, 104)
    else {
      ctx.fillStyle = 'rgba(255,255,255,.18)'
      ctx.fillRect(56, 198, 104, 104)
      ctx.fillStyle = '#fff'
      ctx.font = '800 36px Inter, Arial, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(String(data.initials || 'NC').slice(0, 2), 108, 262)
      ctx.textAlign = 'left'
    }
    ctx.restore()
    ctx.beginPath()
    ctx.arc(108, 250, 52, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(255,255,255,.72)'
    ctx.lineWidth = 4
    ctx.stroke()

    ctx.fillStyle = 'rgba(255,255,255,.72)'
    ctx.font = '700 16px Inter, Arial, sans-serif'
    ctx.fillText(String(data.holderLabel || 'TITULAR DO CLUBE'), 184, 214)
    ctx.fillStyle = '#fff'
    ctx.font = '900 40px Inter, Arial, sans-serif'
    ctx.fillText(fitText(ctx, data.name || 'Associado', 620), 184, 262)
    ctx.font = '800 22px Inter, Arial, sans-serif'
    const code = String(data.code || 'NC-000000')
    const codeW = ctx.measureText(code).width + 28
    roundRect(ctx, 184, 282, codeW, 40, 10)
    ctx.fillStyle = 'rgba(0,0,0,.22)'
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.fillText(code, 198, 310)

    ctx.strokeStyle = 'rgba(255,255,255,.22)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(56, 390)
    ctx.lineTo(W - 56, 390)
    ctx.stroke()

    const cols = [
      ['PLANO', data.plan || 'Individual'],
      [data.validLabel || 'VÁLIDA ATÉ', data.validUntil || '—'],
      ['BENEFÍCIO', data.benefit || 'Até 50% OFF']
    ]
    cols.forEach((col, i) => {
      const x = 56 + i * 310
      ctx.fillStyle = 'rgba(255,255,255,.7)'
      ctx.font = '700 16px Inter, Arial, sans-serif'
      ctx.fillText(col[0], x, 434)
      ctx.fillStyle = '#fff'
      ctx.font = '800 28px Inter, Arial, sans-serif'
      ctx.fillText(fitText(ctx, col[1], 280), x, 474)
    })

    ctx.fillStyle = 'rgba(255,255,255,.78)'
    ctx.font = '600 18px Inter, Arial, sans-serif'
    ctx.fillText('No caixa, o desconto continua pelo QR Code do aplicativo.', 56, 560)
    ctx.font = '700 16px Inter, Arial, sans-serif'
    ctx.fillText('NovaesWeb · Clube de benefícios', 56, 596)
    return canvas
  }

  async function toBlob(data) {
    const canvas = await render(data)
    return new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  }

  async function toDataUrl(data) {
    const canvas = await render(data)
    return canvas.toDataURL('image/png')
  }

  async function download(data, filename = 'novaes-connect-carteirinha.png') {
    const blob = await toBlob(data)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1500)
    return blob
  }

  return { render, toBlob, toDataUrl, download }
})()
