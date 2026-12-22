// Offline support for the GitHub Pages version. The cache name changes with every build.
const CACHE = 'mandarin-hsk-__BUILD_ID__';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (event) => {
  // 'reload' goes past the browser's own cache, which may still hold the previous version's page (Pages sends max-age=600).
  const fresh = FILES.map((f) => new Request(f, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Saved files first, so the app opens instantly and offline. Each build has its own cache name, so a new
// version installs in the background and is used the next time the app is opened.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).catch(() =>
      (req.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
  );
});
