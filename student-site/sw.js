/* Service worker: makes the portal shell load instantly and work offline.
   Bump VERSION whenever you change any site file. API calls are never cached here. */
var VERSION = 'lms-student-v7';
var SHELL = ['./', 'index.html', 'css/base.css?v=7', 'css/student.css?v=7', 'css/exam.css?v=7', 'js/config.js?v=7', 'js/core.js?v=7', 'js/exam-core.js?v=7', 'js/exam-views.js?v=7', 'js/app.js?v=7', 'manifest.webmanifest', 'icons/icon-192.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;       // only our own static files
  e.respondWith(caches.match(req, { ignoreSearch: false }).then(function (hit) {
    var net = fetch(req).then(function (res) {
      if (res && res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
      return res;
    }).catch(function () { return hit || caches.match('index.html'); });
    return hit || net;                                                       // stale-while-revalidate
  }));
});
