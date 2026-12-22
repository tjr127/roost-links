// TEST app service worker: offline copy only. No OneSignal, so no alerts can arrive here.
var CACHE = 'roost-test-__BUILD__';
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var q = e.request;
  if (q.method !== 'GET' || new URL(q.url).origin !== self.location.origin) return;
  e.respondWith((q.mode === 'navigate' ? fetch(q.url, { cache: 'no-cache' }) : fetch(q, { cache: 'no-cache' })).then(function (r) {
    if (r.ok) { var c = r.clone(); caches.open(CACHE).then(function (k) { k.put(q, c); }); } return r;
  }).catch(function () { return caches.match(q, { ignoreSearch: true }).then(function (h) { return h || caches.match('./', { ignoreSearch: true }); }); }));
});
