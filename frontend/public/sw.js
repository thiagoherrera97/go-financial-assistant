// FinAssist Service Worker — cache imutável para assets/fontes e network-first para o shell HTML.
// NUNCA faz cache de /api/* para garantir privacidade e dados financeiros sempre frescos.
const CACHE_NAME = 'finassist-shell-v2'
const IMMUTABLE_PREFIXES = ['/assets/', '/fonts/']
const SHELL_ASSETS = ['/favicon.svg', '/apple-touch-icon.png', '/manifest.webmanifest']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return

  // Assets com hash e fontes WOFF2: cache-first (imutáveis).
  if (IMMUTABLE_PREFIXES.some((p) => url.pathname.startsWith(p))) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request)
        if (cached) return cached
        const res = await fetch(request)
        if (res.ok) cache.put(request, res.clone())
        return res
      }),
    )
    return
  }

  // Navegação SPA (HTML): network-first para nunca servir um index.html antigo apontando para chunks removidos após deploy.
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        try {
          const res = await fetch(request)
          if (res.ok && res.headers.get('content-type')?.includes('text/html')) {
            cache.put('/', res.clone())
          }
          return res
        } catch {
          const cached = await cache.match('/')
          if (cached) return cached
          throw new Error('offline')
        }
      }),
    )
  }
})
