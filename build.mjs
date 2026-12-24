import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const target = (process.argv[2] || '').toLowerCase()
const valid = ['cliente', 'business', 'admin']

if (!valid.includes(target)) {
  console.error(`Uso: node build.mjs <${valid.join('|')}>`)
  process.exit(1)
}

const outDir = join('dist', target)
try { rmSync(outDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 80 }) } catch {}
mkdirSync(outDir, { recursive: true })

// Arquivos de código compartilhados
const sharedFiles = [
  'style.css',
  'consumer.css',
  'storefront.css',
  'account.css',
  'panels.css',
  'notifications.css',
  'features.css',
  'icons.js',
  'cities.js',
  'coordinates.js',
  'catalog.js',
  'legal.js',
  'qrcode-svg.js',
  'celebrate.js',
  'wallet-pass.js',
  'member.js',
  'notifications.js',
  'account.js',
  'supabase-config.js',
  'platform.js',
  'storefront.js',
  'club.js',
  'routes.js',
  'explore.css',
  'discover.js',
  'app.js'
]

for (const file of sharedFiles) {
  if (existsSync(file)) cpSync(file, join(outDir, file))
}
if (target === 'cliente') {
  for (const pwaFile of ['manifest.webmanifest', 'sw.js']) {
    if (existsSync(pwaFile)) cpSync(pwaFile, join(outDir, pwaFile))
  }
  if (existsSync('.well-known')) cpSync('.well-known', join(outDir, '.well-known'), { recursive: true })
}

// Copia assets e remove imagens exclusivas dos outros portais
cpSync('assets', join(outDir, 'assets'), { recursive: true })
const removeByTarget = {
  cliente: ['biz-login-bg.jpg', 'biz-admin-bg.jpg'],
  business: ['biz-admin-bg.jpg'],
  admin: ['biz-login-bg.jpg']
}
for (const img of removeByTarget[target]) {
  const p = join(outDir, 'assets', img)
  if (existsSync(p)) rmSync(p, { force: true })
}

// Gera index.html dedicado para o portal
const titles = {
  cliente: 'Novaes Connect by NovaesWeb',
  business: 'Novaes Connect Business — Portal do Parceiro',
  admin: 'NovaesWeb — Gestão Connect'
}
let html = readFileSync('index.html', 'utf8')
html = html.replace(/<html lang="pt-BR"(?: data-portal="[^"]*")?>/, `<html lang="pt-BR" data-portal="${target}">`)
html = html.replace(/<title>.*?<\/title>/, `<title>${titles[target]}</title>`)
if (target !== 'cliente') {
  html = html.replace(/\s*<link rel="manifest" href="manifest\.webmanifest">\r?\n?/, '\n')
  html = html.replace('</head>', '  <meta name="robots" content="noindex, nofollow, noarchive">\n</head>')
}
writeFileSync(join(outDir, 'index.html'), html, 'utf8')

// Gera robots.txt (bloqueia Google nos portais privados)
const robots = target === 'cliente'
  ? 'User-agent: *\nAllow: /\n'
  : 'User-agent: *\nDisallow: /\n'
writeFileSync(join(outDir, 'robots.txt'), robots, 'utf8')

// Gera vercel.json dedicado com headers de segurança
const headers = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  {
    key: 'Content-Security-Policy',
    value: "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' https://dlwmieuyezqnwdqvajrb.supabase.co; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
  }
]
if (target !== 'cliente') {
  headers.push({ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' })
}

const vercelConfig = { headers: [{ source: '/(.*)', headers }] }
if (target === 'cliente') {
  vercelConfig.redirects = [
    { source: '/admin', destination: '/', permanent: false },
    { source: '/admin/:path*', destination: '/', permanent: false },
    { source: '/login-admin', destination: '/', permanent: false },
    { source: '/business', destination: '/', permanent: false },
    { source: '/business/:path*', destination: '/', permanent: false },
    { source: '/login-business', destination: '/', permanent: false }
  ]
}
writeFileSync(join(outDir, 'vercel.json'), JSON.stringify(vercelConfig, null, 2) + '\n', 'utf8')

console.log(`Build concluído: ${outDir} (portal=${target})`)
