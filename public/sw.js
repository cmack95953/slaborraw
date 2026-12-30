const CACHE = 'slaborraw-shell-v3'

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  const fresh = event.request.mode === 'navigate'
    || url.pathname.endsWith('/')
    || url.pathname.endsWith('index.html')
    || url.pathname.endsWith('version.json')
    || url.pathname.endsWith('sw.js')
  if (fresh) {
    event.respondWith(fetch(event.request, { cache: 'no-store' }))
    return
  }
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(event.request)
      const network = fetch(event.request).then((response) => {
        if (response.ok) void cache.put(event.request, response.clone())
        return response
      })
      return cached || network
    }),
  )
})
