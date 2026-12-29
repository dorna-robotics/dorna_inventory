// Keeps the app itself available offline. Filled in at build time (see vite.config.ts).
const SHELL = 'dorna-shell-__BUILD__'
const PRECACHE = __PRECACHE__

// Download the whole new version, but only switch to it when the Update button is tapped.
self.addEventListener('install', (e) => e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' }))))))
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith('dorna-shell-') && k !== SHELL) await caches.delete(k)
      await self.clients.claim()
    })()
  )
)
self.addEventListener('message', (e) => e.data === 'skip-waiting' && self.skipWaiting())
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || /\/(sw\.js|version\.json)$/.test(url.pathname)) return
  e.respondWith(
    (async () => {
      const cache = await caches.open(SHELL)
      if (e.request.mode === 'navigate') return (await cache.match('index.html')) || fetch(e.request)
      return (await cache.match(e.request, { ignoreSearch: true, ignoreVary: true })) || fetch(e.request)
    })()
  )
})
