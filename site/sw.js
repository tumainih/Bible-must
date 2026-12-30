// Network first, cached copy when offline. Same-origin GET only (never Supabase).
const C = 'bible-must-v3', FILES = ['./', 'index.html', 'config.js', 'sync.js',
  'fonts/literata-latin-400-normal.woff2', 'fonts/literata-latin-600-normal.woff2', 'fonts/literata-latin-400-italic.woff2',
  'fonts/literata-latin-ext-400-normal.woff2', 'fonts/literata-latin-ext-600-normal.woff2',
  ...Array.from({ length: 66 }, (_, i) => `books/${i}.json`)];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(n => n !== C).map(n => caches.delete(n))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(C).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
