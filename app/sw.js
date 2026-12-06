// Offline support. Change VERSION whenever you upload changed files.
const VERSION = 'v1';
const FILES = ['./', 'index.html', 'style.css', 'config.js', 'manifest.webmanifest',
  ...['main', 'quotes', 'settings', 'ui', 'store', 'sync', 'crypto', 'model', 'defaults', 'layout', 'pdf', 'render'].map((n) => `js/${n}.js`),
  ...['regular', 'bold', 'italic', 'bolditalic'].map((n) => `fonts/${n}.ttf`), 'fonts/metrics.json',
  'assets/logo.png', 'assets/wordmark.png', 'assets/icon-192.png', 'assets/icon-512.png'];

self.addEventListener('install', (e) => e.waitUntil(
  caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});
