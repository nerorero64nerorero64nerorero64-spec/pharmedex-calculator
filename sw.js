// Pharmedex v22 service worker. build.js writes it to pwa/sw.js with the version and a hash of the app files,
// so every rebuild that changes a file reaches existing users. Paths are relative to the folder the app is served from.
const cacheName = 'pharmedex-offline-v22-9c2ada7b';
const scope = new URL('./', self.registration.scope).href;
const indexUrl = new URL('index.html', scope).href;
const url = p => new URL(p, scope).href;
// needed to open offline: stored during install, so the app is ready quickly even on a slow line
const critical = ['manifest.json', '192.png', 'apple-touch-icon.png'].map(url);
// stored right after: the large icons and the one-file copy used by the laptop download
const optional = ['512.png', 'maskable-512.png', 'Pharmedex.html'].map(url);
const assets = critical.concat(optional);
const isApp = text => text.includes('id="offline-state"');
// bypass the HTTP cache (GitHub Pages sends max-age=600) so a new version never stores an old file
const fresh = u => new Request(u, {cache: 'reload'});

// store whatever is still missing; a failed download is retried on the next visit
async function warm() {
  const cache = await caches.open(cacheName);
  await Promise.allSettled(assets.map(async u => { if (!(await cache.match(u))) await cache.add(fresh(u)); }));
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const page = await fetch(fresh(indexUrl));
    if (!page.ok || !isApp(await page.clone().text())) throw new Error('Calculator page unavailable');
    await cache.put(scope, page);
    await Promise.allSettled(critical.map(u => cache.add(fresh(u))));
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

// the page asks whether it can open offline; the answer does not wait for the optional files
self.addEventListener('message', event => {
  if (event.data !== 'check-offline' || !event.ports[0]) return;
  event.waitUntil((async () => {
    event.ports[0].postMessage(Boolean(await caches.match(scope, {cacheName})));
    await warm();
  })());
});

self.addEventListener('fetch', event => {
  const requestUrl = new URL(event.request.url);
  if (event.request.method !== 'GET' || !requestUrl.href.startsWith(scope)) return;
  const clean = requestUrl.origin + requestUrl.pathname;
  const isHome = event.request.mode === 'navigate' && (clean === scope || clean === indexUrl);
  if (isHome) {
    // Network first so updates arrive (revalidated with the server, never a stale copy from the HTTP cache),
    // but a weak or captive connection never holds the page more than 3 s: the stored copy is shown and refreshed behind it.
    const network = fetch(scope, {cache: 'no-cache'}).then(async response => {
      if (response.ok && isApp(await response.clone().text())) {
        const cache = await caches.open(cacheName);
        await cache.put(scope, response.clone());
        return response;
      }
      throw new Error('not the calculator page');
    });
    event.waitUntil(network.then(() => warm(), () => {}));
    event.respondWith((async () => {
      const cached = await caches.match(scope, {cacheName});
      if (!cached) return network.catch(() => fetch(event.request));
      return Promise.race([network.catch(() => cached), new Promise(resolve => setTimeout(() => resolve(cached), 3000))]);
    })());
    return;
  }
  if (!assets.includes(clean)) return;
  // cache first; a file missing from the cache is stored when it is fetched
  event.respondWith((async () => {
    const hit = await caches.match(clean, {cacheName});
    if (hit) return hit;
    const response = await fetch(event.request);
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(cacheName).then(cache => cache.put(clean, copy)));
    }
    return response;
  })());
});
