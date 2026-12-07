// Pharmedex v21 service worker (build.js writes it to pwa/sw.js). Paths are relative to the folder the app is served from.
const cacheName = 'pharmedex-offline-v21';
const scope = new URL('./', self.registration.scope).href;
const indexUrl = new URL('index.html', scope).href;
// Pharmedex.html = the one-file offline copy: cached so the laptop download also works without internet
const assets = ['192.png', '512.png', 'maskable-512.png', 'apple-touch-icon.png', 'manifest.json', 'Pharmedex.html'].map(p => new URL(p, scope).href);
const isApp = text => text.includes('id="offline-state"');

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const page = await fetch(indexUrl, {cache: 'reload'});
    if (!page.ok || !isApp(await page.clone().text())) throw new Error('Calculator page unavailable');
    await cache.put(scope, page);
    // bypass the HTTP cache (GitHub Pages max-age=600) so a new version never stores an old icon or manifest
    await Promise.allSettled(assets.map(url => cache.add(new Request(url, {cache: 'reload'}))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => /^ph[1-8]$/.test(key) || (key.startsWith('pharmedex-offline-') && key !== cacheName)).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data !== 'check-offline' || !event.ports[0]) return;
  event.waitUntil(caches.open(cacheName).then(cache => cache.match(scope)).then(page => {
    event.ports[0].postMessage(Boolean(page));
  }));
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || !url.href.startsWith(scope)) return;
  const clean = url.origin + url.pathname;
  const isHome = event.request.mode === 'navigate' && (clean === scope || clean === indexUrl);
  if (isHome) {
    // Network first so updates arrive, but a weak or captive connection never holds the page more than 3 s:
    // the cached copy is shown and the cache is refreshed in the background.
    const network = fetch(event.request).then(async response => {
      if (response.ok && isApp(await response.clone().text())) {
        const cache = await caches.open(cacheName);
        await cache.put(scope, response.clone());
        return response;
      }
      throw new Error('not the calculator page');
    });
    event.waitUntil(network.then(() => {}, () => {}));
    event.respondWith((async () => {
      const cached = await caches.match(scope, {cacheName});
      if (!cached) return network.catch(() => fetch(event.request));
      return Promise.race([network.catch(() => cached), new Promise(resolve => setTimeout(() => resolve(cached), 3000))]);
    })());
    return;
  }
  if (!assets.includes(clean)) return;
  event.respondWith(caches.match(clean, {cacheName}).then(hit => hit || fetch(event.request)));
});
