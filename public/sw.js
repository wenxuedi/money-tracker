// Money Tracker service worker: makes the app installable and opens it offline.
// Pages: network first, cached copy when offline. Built files and fonts: cache first (their names change on every build).
// Google sign-in, Drive and gold price requests always go to the network.

const CACHE = 'money-tracker-v2'
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(['./', './manifest.webmanifest', './favicon.svg'])).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

const cacheFirst = async (request) => {
  const cached = await caches.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok || response.type === 'opaque') {
    const cache = await caches.open(CACHE)
    cache.put(request, response.clone())
  }
  return response
}

const networkFirst = async (request) => {
  try {
    const response = await fetch(request)
    if (response.ok) {
      const cache = await caches.open(CACHE)
      cache.put('./', response.clone())
    }
    return response
  } catch {
    return (await caches.match('./')) ?? Response.error()
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (request.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(networkFirst(request))
    return
  }
  const inApp = url.origin === self.location.origin && url.pathname.startsWith(new URL('./', self.location).pathname)
  // Hashed build files and fonts never change under the same URL.
  if ((inApp && url.pathname.includes('/assets/')) || FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(cacheFirst(request))
    return
  }
  // Icons, logos and the manifest: answer from cache, refresh in the background. Nothing else is cached.
  if (inApp && /\.(png|svg|ico|webmanifest)$/.test(url.pathname)) event.respondWith(staleWhileRevalidate(request))
})

const staleWhileRevalidate = async (request) => {
  const cache = await caches.open(CACHE)
  const cached = await cache.match(request)
  const refresh = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone())
      return response
    })
    .catch(() => cached ?? Response.error())
  return cached ?? refresh
}
