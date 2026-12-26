// Supabase Edge Function: send-push (v2 — Web Push Real com VAPID RFC 8292 + AES-128-GCM RFC 8291)
// Configure Verify JWT = OFF (valida JWT ES256 internamente via sb.auth.getUser(jwt)).
// Secrets necessários no Supabase: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const ALLOWED_ORIGINS = new Set([
  'https://novaes-admweb.vercel.app',
  'https://novaes-connect.vercel.app',
  'http://127.0.0.1:4173',
  'http://localhost:4173',
  'http://127.0.0.1:4174',
  'http://localhost:4174',
  'http://127.0.0.1:3000',
  'http://localhost:3000'
])

function corsHeaders(req: Request) {
  const origin = req.headers.get('origin') || ''
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.has(origin) ? origin : '',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json'
  }
}

const enc = new TextEncoder()

function b64uToBytes(b64u: string): Uint8Array {
  const pad = '='.repeat((4 - (b64u.length % 4)) % 4)
  const bin = atob((b64u + pad).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function bytesToB64u(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function concat(...arrays: Uint8Array[]): Uint8Array {
  const len = arrays.reduce((s, a) => s + a.length, 0)
  const out = new Uint8Array(len)
  let off = 0
  for (const a of arrays) { out.set(a, off); off += a.length }
  return out
}

async function hmacSha256(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data))
}

async function hkdfExtract(salt: Uint8Array, ikm: Uint8Array): Promise<Uint8Array> {
  return hmacSha256(salt.length ? salt : new Uint8Array(32), ikm)
}

async function hkdfExpand(prk: Uint8Array, info: Uint8Array, len: number): Promise<Uint8Array> {
  const t = await hmacSha256(prk, concat(info, new Uint8Array([1])))
  return t.slice(0, len)
}

function derToRawSig(sig: Uint8Array): Uint8Array {
  if (sig.length === 64) return sig
  let off = 2
  if (sig[off] !== 2) throw new Error('Invalid DER signature')
  off++
  const rLen = sig[off++]
  let r = sig.slice(off, off + rLen)
  off += rLen
  if (sig[off] !== 2) throw new Error('Invalid DER signature')
  off++
  const sLen = sig[off++]
  let s = sig.slice(off, off + sLen)
  while (r.length > 32 && r[0] === 0) r = r.slice(1)
  while (s.length > 32 && s[0] === 0) s = s.slice(1)
  const out = new Uint8Array(64)
  out.set(r, 32 - r.length)
  out.set(s, 64 - s.length)
  return out
}

async function createVapidAuthHeader(endpoint: string, pubB64u: string, privB64u: string, subject: string): Promise<string> {
  const aud = new URL(endpoint).origin
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600
  const pubRaw = b64uToBytes(pubB64u)
  const x = bytesToB64u(pubRaw.slice(1, 33))
  const y = bytesToB64u(pubRaw.slice(33, 65))

  const signingKey = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x, y, d: privB64u, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  )

  const headerB64 = bytesToB64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const payloadB64 = bytesToB64u(enc.encode(JSON.stringify({ aud, exp, sub: subject })))
  const input = enc.encode(`${headerB64}.${payloadB64}`)
  const sigBytes = derToRawSig(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signingKey, input)))
  const jwt = `${headerB64}.${payloadB64}.${bytesToB64u(sigBytes)}`
  return `vapid t=${jwt}, k=${pubB64u}`
}

async function encryptWebPushPayload(payloadText: string, uaPubB64u: string, authB64u: string): Promise<Uint8Array> {
  const uaPubRaw = b64uToBytes(uaPubB64u)
  const authSecret = b64uToBytes(authB64u)

  const uaPubKey = await crypto.subtle.importKey(
    'raw', uaPubRaw, { name: 'ECDH', namedCurve: 'P-256' }, false, []
  )
  const localKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']
  )
  const asPubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', localKeyPair.publicKey))
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'ECDH', public: uaPubKey }, localKeyPair.privateKey, 256
  ))

  const salt = crypto.getRandomValues(new Uint8Array(16))
  const prkKey = await hkdfExtract(authSecret, ecdhSecret)
  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPubRaw, asPubRaw)
  const ikm = await hkdfExpand(prkKey, keyInfo, 32)
  const prk = await hkdfExtract(salt, ikm)
  const cek = await hkdfExpand(prk, enc.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdfExpand(prk, enc.encode('Content-Encoding: nonce\0'), 12)

  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const plaintext = concat(enc.encode(payloadText), new Uint8Array([2]))
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, plaintext))

  // Header RFC 8188: salt(16) + rs(4 big-endian = 4096) + idlen(1 = 65) + keyid(65)
  const header = new Uint8Array(16 + 4 + 1 + asPubRaw.length)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, 4096, false)
  header[20] = asPubRaw.length
  header.set(asPubRaw, 21)

  return concat(header, ciphertext)
}

async function sendSinglePush(
  sub: { id: string; endpoint: string; p256dh: string; auth: string },
  payloadJson: string,
  vapidPub: string,
  vapidPriv: string,
  vapidSub: string
): Promise<{ ok: boolean; status: number; gone?: boolean }> {
  const authHeader = await createVapidAuthHeader(sub.endpoint, vapidPub, vapidPriv, vapidSub)
  const body = await encryptWebPushPayload(payloadJson, sub.p256dh, sub.auth)
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      'Authorization': authHeader,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      'TTL': '86400',
      'Urgency': 'high'
    },
    body
  })
  return { ok: res.ok, status: res.status, gone: res.status === 404 || res.status === 410 }
}

function normGeo(v: string): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function matchesLocation(sub: { city?: string; neighborhood?: string }, targetCity: string, targetNb: string): boolean {
  const tc = normGeo(targetCity)
  const tn = normGeo(targetNb)
  if (!tc && !tn) return true // aviso geral sem filtro de cidade/bairro
  const sc = normGeo(sub.city || '')
  const sn = normGeo(sub.neighborhood || '')
  // Se o cliente não definiu cidade/bairro ainda, ele recebe novidades gerais
  if (!sc && !sn) return true
  if (tc && sc && tc !== sc) return false
  // Se o cliente escolheu um bairro específico e o aviso é de um bairro específico, compara o bairro
  if (tn && sn && tn !== sn) return false
  return true
}

Deno.serve(async (req: Request) => {
  const headers = corsHeaders(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers })

  const authHeader = req.headers.get('Authorization') || ''
  const jwt = authHeader.replace(/^Bearer\s+/i, '').trim()
  if (!jwt) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const sb = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })

  const { data: userData, error: userErr } = await sb.auth.getUser(jwt)
  if (userErr || !userData?.user) {
    return new Response(JSON.stringify({ error: 'Invalid token' }), { status: 401, headers })
  }

  const { data: roleRow } = await sb
    .from('user_roles')
    .select('role')
    .eq('user_id', userData.user.id)
    .eq('role', 'admin')
    .maybeSingle()

  if (!roleRow) {
    return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403, headers })
  }

  let body: { action?: string; title?: string; body?: string; target_url?: string; kind?: string; city?: string; neighborhood?: string; event_type?: string } = {}
  try { body = await req.json() } catch { return new Response(JSON.stringify({ error: 'JSON inválido' }), { status: 400, headers }) }

  const vapidPub = (Deno.env.get('VAPID_PUBLIC_KEY') || '').trim()
  const vapidPriv = (Deno.env.get('VAPID_PRIVATE_KEY') || '').trim()
  const vapidSub = (Deno.env.get('VAPID_SUBJECT') || 'mailto:novaesweb@gmail.com').trim()
  const vapidReady = Boolean(vapidPub && vapidPriv)

  // Consulta rápida de status VAPID + total de aparelhos inscritos
  if (body.action === 'status') {
    const { count: subsCount } = await sb
      .from('push_subscriptions')
      .select('id', { count: 'exact', head: true })
    return new Response(JSON.stringify({
      ok: true,
      vapid_configured: vapidReady,
      subscriptions_count: subsCount || 0
    }), { status: 200, headers })
  }

  const title = String(body.title || '').trim().slice(0, 120)
  const message = String(body.body || '').trim().slice(0, 320)
  const rawUrl = String(body.target_url || '#avisos').trim()
  const targetUrl = rawUrl.startsWith('#') ? rawUrl : '#avisos'
  const kind = body.kind === 'account' ? 'account' : 'offers'
  const rawCity = String(body.city || '').trim()
  const targetCity = rawCity === 'Todo o Brasil' ? '' : rawCity.slice(0, 100)
  const targetNeighborhood = String(body.neighborhood || '').trim().slice(0, 80)
  const eventType = String(body.event_type || 'manual').trim().toLowerCase()

  // Regra do site público: NUNCA notificar clientes sobre edições/atualizações internas de lojas!
  if (['store_update', 'offer_edit', 'showcase', 'edit', 'update'].includes(eventType)) {
    return new Response(JSON.stringify({
      ok: true,
      ignored: true,
      note: 'Atualizações/edições de lojas não disparam notificação pública para clientes.'
    }), { status: 200, headers })
  }

  const allowedEvent = ['new_store', 'new_offer', 'manual'].includes(eventType) ? eventType : 'manual'

  if (title.length < 2 || message.length < 2) {
    return new Response(JSON.stringify({ error: 'Informe título e mensagem.' }), { status: 400, headers })
  }

  const { data: saved, error: insErr } = await sb
    .from('push_broadcasts')
    .insert({
      title,
      body: message,
      target_url: targetUrl,
      kind,
      city: targetCity,
      neighborhood: targetNeighborhood,
      event_type: allowedEvent,
      created_by: userData.user.id
    })
    .select()
    .single()

  if (insErr) {
    return new Response(JSON.stringify({ error: insErr.message }), { status: 500, headers })
  }

  const { data: subs } = await sb
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth, city, neighborhood, notify_new_stores, notify_new_offers')

  const allSubs = Array.isArray(subs) ? subs : []
  const subList = allSubs.filter(s => {
    if (allowedEvent === 'new_store' && s.notify_new_stores === false) return false
    if (allowedEvent === 'new_offer' && s.notify_new_offers === false) return false
    return matchesLocation(s, targetCity, targetNeighborhood)
  })
  let sentCount = 0
  let failedCount = 0
  const goneIds: string[] = []

  if (vapidReady && subList.length > 0) {
    const payloadJson = JSON.stringify({
      title,
      body: message,
      url: '/' + targetUrl,
      icon: 'assets/icon-192.png',
      badge: 'assets/icon-192.png',
      tag: 'novaes-bc-' + saved.id
    })

    const results = await Promise.allSettled(
      subList.map(s => sendSinglePush(s, payloadJson, vapidPub, vapidPriv, vapidSub))
    )
    results.forEach((r, idx) => {
      if (r.status === 'fulfilled' && r.value.ok) {
        sentCount++
      } else {
        failedCount++
        if (r.status === 'fulfilled' && r.value.gone) goneIds.push(subList[idx].id)
      }
    })
    if (goneIds.length) {
      await sb.from('push_subscriptions').delete().in('id', goneIds)
    }
    await sb.from('push_broadcasts').update({ sent_count: sentCount, failed_count: failedCount }).eq('id', saved.id)
  }

  const whereLabel = targetNeighborhood
    ? `${targetNeighborhood}${targetCity ? ` (${targetCity})` : ''}`
    : (targetCity || 'todas as cidades')

  return new Response(JSON.stringify({
    ok: true,
    vapid_configured: vapidReady,
    broadcast: { ...saved, sent_count: sentCount, failed_count: failedCount },
    subscriptions_count: allSubs.length,
    targeted_count: subList.length,
    sent_count: sentCount,
    failed_count: failedCount,
    removed_count: goneIds.length,
    note: vapidReady
      ? (subList.length > 0
          ? `Push enviado para ${sentCount} de ${subList.length} aparelho(s) em ${whereLabel}!`
          : `Aviso publicado para ${whereLabel}! Nenhum aparelho inscrito nesse bairro no momento.`)
      : 'Aviso salvo! Configure as chaves VAPID nos Secrets do Supabase para acordar celulares fechados.'
  }), { status: 200, headers })
})
