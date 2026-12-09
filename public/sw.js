/* Phase 1 service worker — intentionally minimal.
 *
 * Responsibilities here are limited to installability and a basic offline
 * shell. Phase 2 will own push subscriptions, background sync, and a real
 * cache-versioning strategy. No UI feature depends on this worker.
 */

const CACHE = 'alhelm-shell-v22'
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './tones/ulife_alarm.wav',
  './tones/ulife_bell.wav',
  './tones/ulife_chime.wav',
  './tones/ulife_notification.wav',
]
const shellUrl = (path) => new URL(path, self.registration.scope).href
const shellRequest = (path) => new Request(shellUrl(path))

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL.map((path) => shellRequest(path))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

// Network-first with bounded 3.5s timeout for same-origin GETs so fresh deploys
// load quickly online while offline / flaky networks immediately serve cached
// app shell, JS/CSS chunks, icons, and alarm tones without hanging.
async function fetchWithTimeout(request, ms) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), ms) : null
  try {
    return await fetch(new Request(request, { cache: 'no-store' }), controller ? { signal: controller.signal } : undefined)
  } finally {
    if (timer) clearTimeout(timer)
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return
  const isImmutableAsset = /\/assets\/[^/]+-[a-zA-Z0-9_-]{6,}\.(js|css|woff2?|png|svg)$/.test(new URL(request.url).pathname)

  if (isImmutableAsset) {
    // Hashed Vite assets never change for a given filename: serve instantaneously
    // from cache (100% offline-instant!) and populate cache on first visit.
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached
        return fetchWithTimeout(request, 6000).then((response) => {
          if (response.ok) {
            const copy = response.clone()
            event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)))
          }
          return response
        })
      }),
    )
    return
  }

  event.respondWith(
    fetchWithTimeout(request, 3500)
      .then((response) => {
        if (response.ok) {
          const cacheKey = request.mode === 'navigate' ? shellUrl('./index.html') : request
          const copy = response.clone()
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(cacheKey, copy)))
        }
        return response
      })
      .catch(async () => {
        const cacheKey = request.mode === 'navigate' ? shellUrl('./index.html') : request
        const cached = await caches.match(cacheKey)
        return cached ?? (request.mode === 'navigate' ? caches.match(shellUrl('./index.html')) : undefined) ?? Response.error()
      }),
  )
})

self.addEventListener('push', (event) => {
  let payload = {}
  try {
    const data = event.data?.json()
    if (data && typeof data === 'object' && !Array.isArray(data)) payload = data
  } catch {
    payload = {}
  }
  const title = typeof payload.title === 'string' ? payload.title.slice(0, 120) : '4uLife'
  const body = typeof payload.body === 'string' ? payload.body.slice(0, 2000) : ''
  const announcementId = typeof payload.announcementId === 'string' ? payload.announcementId : ''
  const url = typeof payload.url === 'string' ? payload.url : '#/notifications'
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      tag: announcementId ? `announcement-${announcementId}` : '4ulife-update',
      data: { url },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const scope = new URL(self.registration.scope)
    let target = new URL('#/notifications', scope)
    try {
      const requested = new URL(event.notification.data?.url ?? '#/notifications', scope)
      if (requested.origin === scope.origin && requested.href.startsWith(scope.href)) target = requested
    } catch {
      // Keep the in-scope notifications route for malformed payload URLs.
    }

    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of clients) {
      if (!client.url.startsWith(scope.href)) continue
      if (typeof client.navigate === 'function') await client.navigate(target.href)
      await client.focus()
      return
    }
    await self.clients.openWindow(target.href)
  })())
})
