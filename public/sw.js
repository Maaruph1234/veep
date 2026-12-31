// Lets the entry sheet open without internet. Pages and files are saved on the device after the first visit.
const STATIC = 'veep-static-v1'
const PAGES = 'veep-pages-v1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== STATIC && k !== PAGES) await caches.delete(k)
  await self.clients.claim()
})()))

async function cacheFirst(req) {
  const c = await caches.open(STATIC); const hit = await c.match(req)
  if (hit) return hit
  const res = await fetch(req)
  if (res.ok) c.put(req, res.clone())
  return res
}
async function networkFirst(req) {
  const c = await caches.open(PAGES)
  try {
    const res = await Promise.race([fetch(req), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 7000))])
    if (res.ok && !res.redirected) c.put(req, res.clone())
    return res
  } catch {
    return (await c.match(req)) || (await c.match('/staff')) ||
      new Response('<h1 style="font-family:sans-serif">You are offline</h1><p style="font-family:sans-serif">Open the app once with internet, then it works offline.</p>', { status: 503, headers: { 'Content-Type': 'text/html' } })
  }
}
self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  if (url.pathname.startsWith('/_next/static/') || /\.(png|jpg|jpeg|svg|ico|woff2?)$/.test(url.pathname)) return e.respondWith(cacheFirst(req))
  if (req.mode === 'navigate') return e.respondWith(networkFirst(req))
})
