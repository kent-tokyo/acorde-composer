// Service worker for the installed / offline web app.
// The app (not the Playground engines) is cached at install time (scripts/assemble-site.cjs fills in
// the build id and file list) and served from that cache, so it works offline
// right after the first visit and one version's files are never mixed with
// another's. A new version waits until the user asks for it (or every tab of
// the old one is closed).
const CACHE = 'acorde-composer-__BUILD_ID__';
const PRECACHE = [/* __PRECACHE__ */];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })))));
});

// Taking over hands this build's files to every open page, so it waits until
// the asking tab is the only one (formal/tla/Update.tla).
self.addEventListener('message', (event) => {
  if (event.data !== 'skip-waiting') return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      if (windows.length > 1) event.source?.postMessage('update-blocked');
      else return self.skipWaiting();
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('acorde-composer-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      // Page URLs carry settings in the query string (the Playground).
      const cached = await cache.match(request, { ignoreSearch: request.mode === 'navigate' });
      if (cached) return cached;
      const response = await fetch(request);
      // The Playground's engines and the Chinese and Korean fonts are fetched on
      // first use (see assemble-site.cjs).
      if (response.ok && /\/playground\/acorde(-analysis)?-wasm\/|\/fonts\/NotoSans(SC|KR)-/.test(new URL(request.url).pathname)) {
        await cache.put(request, response.clone());
      }
      return response;
    }),
  );
});
