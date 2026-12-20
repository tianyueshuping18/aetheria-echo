// Aetheria Echo — 离线缓存（网络优先，断网回退缓存）
const V = 'ae-v1.3.0';
const CORE = [
  './', './index.html', './styles.css', './manifest.webmanifest', './assets/icon.svg',
  './vendor/three.module.min.js',
  './js/main.js', './js/data.js', './js/content.js', './js/state.js', './js/gacha.js',
  './js/combat.js', './js/terrain.js', './js/world.js', './js/three-view.js',
  './js/two-view.js', './js/ui.js', './js/net.js', './js/audio.js', './js/account.js',
];
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(V);
    await Promise.all(CORE.map(u => c.add(u).catch(() => {})));
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('ae-') && k !== V).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.includes('/api/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(V);
    try {
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    } catch {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') {
        const idx = await cache.match('./index.html');
        if (idx) return idx;
      }
      return new Response('离线且未缓存', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
  })());
});
