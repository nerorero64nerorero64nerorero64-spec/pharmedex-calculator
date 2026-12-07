// Pharmedex v16: all paths relative to the folder the app is served from (root or sub-folder).
const cacheName = 'pharmedex-offline-v17';
const scope = new URL('./', self.registration.scope).href;
const indexUrl = new URL('index.html', scope).href;
const assets = ['192.png', '512.png', 'manifest.json'].map(p => new URL(p, scope).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const page = await fetch(indexUrl, {cache: 'reload'});
    if (!page.ok || !(await page.clone().text()).includes('id="offline-state"')) {
      throw new Error('Calculator page unavailable');
    }
    await cache.put(scope, page);
    await Promise.allSettled(assets.map(url => cache.add(url)));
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
  if (!isHome && !assets.includes(clean)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    if (isHome) {
      try {
        const response = await fetch(event.request);
        if (response.ok && (await response.clone().text()).includes('id="offline-state"')) {
          await cache.put(scope, response.clone());
          return response;
        }
      } catch {}
      return (await cache.match(scope)) || fetch(event.request);
    }
    return (await cache.match(clean)) || fetch(event.request);
  })());
});
