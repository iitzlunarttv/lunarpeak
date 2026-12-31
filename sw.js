const CACHE_NAME = 'lunarpeak-v2.4.0';
const CORE_ASSETS = [
  './',
  './index.html',
  './overlay.html',
  './css/styles.css',
  './js/vendor/firebase-sdk.js',
  './js/protocol.js',
  './js/ble.js',
  './js/simulator.js',
  './js/library.js',
  './js/achievements.js',
  './js/creator.js',
  './js/cloud.js',
  './js/audio.js',
  './js/app.js',
  './favicon.svg',
  './manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network-first for static assets, bypassing /api/* requests completely
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
