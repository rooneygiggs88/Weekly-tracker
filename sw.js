const CACHE = 'tracker-v276';
const ASSETS = [
  '/Weekly-tracker/',
  '/Weekly-tracker/index.html',
  '/Weekly-tracker/manifest.json',
  '/Weekly-tracker/icon-192.png',
  '/Weekly-tracker/icon-512.png',
  '/Weekly-tracker/apple-touch-icon.png',
  '/Weekly-tracker/fonts/barlow-condensed-600.woff2',
  '/Weekly-tracker/fonts/barlow-condensed-700.woff2',
  '/Weekly-tracker/fonts/barlow-condensed-800.woff2',
  '/Weekly-tracker/fonts/barlow-condensed-800-italic.woff2',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // Only the app's own files. The weather and place search go straight to the network: served
  // from the cache first, a forecast could be a day old.
  if (url.origin !== self.location.origin) return;
  // The update check (?check=…) asks the network on purpose; it used to be stored, a full copy of
  // the app per check, until the next version cleared them.
  if (url.searchParams.has('check')) return;
  // Navigation/HTML requests go network-first, so a fresh deploy shows up the very next
  // time the app is opened instead of waiting on a background cache refresh - this was
  // the cause of fixes appearing "not deployed" when they'd actually already shipped.
  // Falls back to cache only when offline, which is what the cache is actually for.
  const isHTML = e.request.mode === 'navigate' || (e.request.headers.get('accept') || '').includes('text/html');
  if (isHTML) {
    // One copy of the page, whatever is after the ? (the update bar opens ?v=N)
    const key = url.origin + url.pathname;
    e.respondWith(
      fetch(e.request).then(res => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE).then(cache => cache.put(key, clone));
        }
        return res;
      }).catch(() => caches.match(key).then(r => r || caches.match(e.request, { ignoreSearch: true })))
    );
    return;
  }
  if (url.search) return;   // nothing else one-off is worth keeping
  e.respondWith(
    caches.match(e.request).then(cached => {
      const network = fetch(e.request).then(res => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE).then(cache => cache.put(e.request, clone));
        }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
