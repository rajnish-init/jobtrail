// Offline support: the app shell is cached so jobtrail opens without a connection.
// Your data never goes through here. It lives in localStorage.
const VERSION = 'jobtrail-v2';
const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'icon.svg',
  'src/style.css',
  'src/app.js',
  'src/autofill.js',
  'src/dates.js',
  'src/followup.js',
  'src/ghost.js',
  'src/ics.js',
  'src/io.js',
  'src/keywords.js',
  'src/migrate.js',
  'src/report.js',
  'src/store.js',
  'src/timeline.js',
  'src/toast.js',
  'src/util.js',
  'src/view.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Network first (so updates show up straight away), falling back to the cache when offline.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html'))),
  );
});
