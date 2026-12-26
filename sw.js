// Lets the app open without a connection. Fresh files win whenever there is one.
const CACHE = 'time-wave-zero-7';
const FILES = ['./', 'css/style.css', 'icon.svg', 'manifest.webmanifest', 'data/content.json', 'data/iching.json',
  ...['figtree-latin', 'figtree-latin-ext', 'marcellus-latin', 'marcellus-latin-ext'].map((f) => `fonts/${f}.woff2`),
  ...['app', 'engine', 'state', 'util', 'wave-view', 'build-view', 'iching-view', 'cast-panel', 'reading', 'journal-file', 'sources', 'hexagrams-view', 'pair-game', 'maths-view', 'chance-view', 'chance-worker', 'story-view'].map((f) => `js/${f}.js`)];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((keys) => Promise.all(keys.filter((k) => k.startsWith('time-wave-zero-') && k !== CACHE).map((k) => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) ?? Response.error()));
});
