// Gerador compacto de QR Code real (ISO/IEC 18004, Byte Mode, ECC M, Versões 1 e 2)
// Zero dependências externas, 100% compatível com CSP restrita (script-src 'self').
const qrSvg = (() => {
  const GF_EXP = new Uint8Array(512)
  const GF_LOG = new Uint8Array(256)
  for (let i = 0, x = 1; i < 255; i++) {
    GF_EXP[i] = x
    GF_LOG[x] = i
    x = (x << 1) ^ (x >= 128 ? 0x11d : 0)
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]
  const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]])

  function rsGenPoly(ecLen) {
    let g = [1]
    for (let i = 0; i < ecLen; i++) {
      const next = new Array(g.length + 1).fill(0)
      for (let j = 0; j < g.length; j++) {
        next[j] ^= g[j]
        next[j + 1] ^= gfMul(g[j], GF_EXP[i])
      }
      g = next
    }
    return g
  }

  function rsEncode(data, ecLen) {
    const gen = rsGenPoly(ecLen)
    const msg = new Uint8Array(data.length + ecLen)
    msg.set(data)
    for (let i = 0; i < data.length; i++) {
      const coef = msg[i]
      if (coef !== 0) {
        for (let j = 1; j < gen.length; j++) msg[i + j] ^= gfMul(gen[j], coef)
      }
    }
    return msg.slice(data.length)
  }

  // Versão 1-M: 16 data bytes, 10 ec bytes (suporta até 14 chars). Versão 2-M: 28 data, 16 ec (até 26 chars).
  function encodeCodewords(text) {
    const bytes = new TextEncoder().encode(text)
    const ver = bytes.length <= 14 ? 1 : 2
    const dataLen = ver === 1 ? 16 : 28
    const ecLen = ver === 1 ? 10 : 16
    if (bytes.length > (ver === 1 ? 14 : 26)) throw new Error('Payload longo demais para QR compacto')

    const bits = []
    const push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1) }
    push(0b0100, 4) // Byte mode
    push(bytes.length, 8)
    for (const b of bytes) push(b, 8)
    const maxBits = dataLen * 8
    for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0)
    while (bits.length % 8) bits.push(0)
    const data = []
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j]
      data.push(byte)
    }
    const pads = [0xec, 0x11]
    for (let i = 0; data.length < dataLen; i++) data.push(pads[i & 1])
    const dataArr = new Uint8Array(data)
    const ec = rsEncode(dataArr, ecLen)
    const all = new Uint8Array(dataLen + ecLen)
    all.set(dataArr)
    all.set(ec, dataLen)
    return { ver, codewords: all }
  }

  function formatBits(mask) {
    // ECC M = 00
    const data = (0b00 << 3) | mask
    let d = data << 10
    for (let i = 4; i >= 0; i--) if ((d >> (i + 10)) & 1) d ^= 0x537 << i
    return ((data << 10) | d) ^ 0x5412
  }

  function buildMatrix(text) {
    const { ver, codewords } = encodeCodewords(text)
    const size = ver === 1 ? 21 : 25
    const grid = Array.from({ length: size }, () => new Int8Array(size).fill(-1))
    const fixed = Array.from({ length: size }, () => new Uint8Array(size))
    const set = (r, c, v) => { if (r >= 0 && c >= 0 && r < size && c < size) { grid[r][c] = v; fixed[r][c] = 1 } }

    const finder = (r0, c0) => {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const inBox = r >= 0 && r <= 6 && c >= 0 && c <= 6
          const border = r === 0 || r === 6 || c === 0 || c === 6
          const core = r >= 2 && r <= 4 && c >= 2 && c <= 4
          set(r0 + r, c0 + c, inBox && (border || core) ? 1 : 0)
        }
      }
    }
    finder(0, 0)
    finder(0, size - 7)
    finder(size - 7, 0)

    if (ver === 2) {
      const ar = 18, ac = 18
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          set(ar + r, ac + c, Math.max(Math.abs(r), Math.abs(c)) === 1 ? 0 : 1)
        }
      }
    }

    for (let i = 8; i < size - 8; i++) {
      set(6, i, i % 2 === 0 ? 1 : 0)
      set(i, 6, i % 2 === 0 ? 1 : 0)
    }
    set(4 * ver + 9, 8, 1) // dark module

    // Reserva áreas de format info
    for (let i = 0; i < 9; i++) {
      if (!fixed[8][i]) fixed[8][i] = 2
      if (!fixed[i][8]) fixed[i][8] = 2
    }
    for (let i = 0; i < 8; i++) {
      if (!fixed[8][size - 1 - i]) fixed[8][size - 1 - i] = 2
      if (!fixed[size - 1 - i][8]) fixed[size - 1 - i][8] = 2
    }

    // Coloca bits de dados + ECC em zigue-zague
    let bitIdx = 0
    const totalBits = codewords.length * 8
    let up = true
    for (let col = size - 1; col > 0; col -= 2) {
      if (col === 6) col--
      for (let step = 0; step < size; step++) {
        const r = up ? size - 1 - step : step
        for (let dx = 0; dx < 2; dx++) {
          const c = col - dx
          if (fixed[r][c]) continue
          const bit = bitIdx < totalBits ? ((codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) : 0
          bitIdx++
          grid[r][c] = bit ^ ((r + c) % 2 === 0 ? 1 : 0) // Mask 0
        }
      }
      up = !up
    }

    // Grava format info para mask 0 (ISO/IEC 18004: MSB=bit 14 em (8,0) e (size-1,8))
    const fmt = formatBits(0)
    const tlCoords = [
      [8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],
      [7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]
    ]
    tlCoords.forEach(([r, c], i) => { grid[r][c] = (fmt >> (14 - i)) & 1 })
    for (let i = 0; i < 7; i++) grid[size - 1 - i][8] = (fmt >> (14 - i)) & 1
    for (let i = 0; i < 8; i++) grid[8][size - 8 + i] = (fmt >> (7 - i)) & 1

    return grid
  }

  function render(text, px = 212) {
    const m = buildMatrix(text)
    const size = m.length
    const q = 3
    const vb = size + q * 2
    let rects = ''
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (m[r][c] === 1) rects += `<rect x="${c + q}" y="${r + q}" width="1" height="1" rx="0.16"/>`
      }
    }
    return `<svg class="qrSvgReal" width="${px}" height="${px}" viewBox="0 0 ${vb} ${vb}" role="img" aria-label="QR Code Novaes Connect" xmlns="http://www.w3.org/2000/svg"><rect width="${vb}" height="${vb}" fill="#fff" rx="1.6"/><g fill="#1d0d38">${rects}</g></svg>`
  }

  return { render }
})()
