/* Novaes Connect Service Worker — PWA + Notificações Desktop/Android */
const CACHE_NAME = 'novaes-connect-v110'

self.addEventListener('install', event => {
  self.skipWaiting()
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

// Network-first seguro: ignora bug only-if-cached do Chromium e nunca retorna undefined em respondWith
self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  event.respondWith(
    fetch(req)
      .then(res => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone()
          caches.open(CACHE_NAME).then(c => c.put(req, copy)).catch(() => {})
        }
        return res
      })
      .catch(async () => {
        const cached = await caches.match(req)
        return cached || Response.error()
      })
  )
})

// Recebe Web Push futuro do servidor (Supabase Edge Function / VAPID)
self.addEventListener('push', event => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { body: event.data ? event.data.text() : 'Nova novidade no Novaes Connect!' }
  }
  const title = payload.title || 'Novaes Connect'
  const options = {
    body: payload.body || 'Você recebeu uma nova atualização no clube.',
    icon: payload.icon || 'assets/icon-192.png',
    badge: payload.badge || 'assets/icon-192.png',
    tag: payload.tag || 'novaes-push',
    renotify: true,
    vibrate: [120, 60, 120],
    silent: false,
    data: { url: payload.url || '/#avisos' }
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

// Ao tocar na notificação (Android ou Desktop), foca ou abre na tela certa
self.addEventListener('notificationclick', event => {
  event.notification.close()
  const rawUrl = (event.notification.data && event.notification.data.url) || '/#avisos'
  const targetUrl = new URL(rawUrl, self.location.origin).href

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          client.postMessage({ type: 'NOVAES_NAVIGATE', url: rawUrl })
          return client.focus()
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl)
    })
  )
})
