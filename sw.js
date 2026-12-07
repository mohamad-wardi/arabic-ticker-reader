/* Offline support: every file of the app is saved on first visit, then served from the saved copy
   (and refreshed in the background when online). Your library lives in IndexedDB, not here. */
"use strict";
var CACHE = "sr-ticker-v14";
var FILES = ["./", "index.html", "app.js", "importer.js", "app.css", "manifest.webmanifest", "sw.js",
  "kit/kit.css", "kit/kit.js", "kit/icon.svg", "kit/fonts/InterVariable.woff2",
  "lib/pdf.min.mjs", "lib/pdf.worker.min.mjs", "ocr.js", "annot.js", "extras.js", "extras2.js", "extras3.js", "extras4.js", "extras5.js", "icon-192.png", "icon-512.png",
  "fonts/amiri-arabic-400-normal.woff2", "fonts/amiri-arabic-700-normal.woff2", "fonts/noto-naskh-arabic-arabic-400-normal.woff2",
  "fonts/noto-naskh-arabic-arabic-700-normal.woff2", "fonts/cairo-arabic-400-normal.woff2", "fonts/cairo-arabic-700-normal.woff2", "fonts/scheherazade-new-arabic-400-normal.woff2", "fonts/scheherazade-new-arabic-700-normal.woff2", "fonts/lateef-arabic-400-normal.woff2", "fonts/lateef-arabic-700-normal.woff2", "fonts/tajawal-arabic-400-normal.woff2", "fonts/tajawal-arabic-700-normal.woff2", "fonts/almarai-arabic-400-normal.woff2", "fonts/almarai-arabic-700-normal.woff2", "fonts/noto-kufi-arabic-arabic-400-normal.woff2", "fonts/noto-kufi-arabic-arabic-700-normal.woff2", "fonts/reem-kufi-arabic-400-normal.woff2", "fonts/reem-kufi-arabic-700-normal.woff2", "fonts/harmattan-arabic-400-normal.woff2", "fonts/harmattan-arabic-700-normal.woff2", "fonts/markazi-text-arabic-400-normal.woff2", "fonts/markazi-text-arabic-700-normal.woff2"];
var OCR = ["lib/tess/tesseract.min.js", "lib/tess/worker.min.js", "lib/tess/tesseract-core-simd-lstm.wasm.js", "lib/tess/tesseract-core-lstm.wasm.js",
  "lang/ara.traineddata", "lang/eng.traineddata", "lang/nor.traineddata"];
self.addEventListener("install", function (e) {
  // core app first, then the OCR engine and language files (big, best effort) so everything works offline after the first visit
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(FILES).then(function () { self.skipWaiting(); return Promise.all(OCR.map(function (f) { return c.add(f).catch(function () {}); })); });
  }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var req = e.request, u = new URL(req.url);
  if (req.method === "POST" && u.origin === self.location.origin && /share-target$/.test(u.pathname)) {   // phone "Share" button
    e.respondWith((async function () {
      var fd = await req.formData(), files = fd.getAll("files"), c = await caches.open("sr-shared"), n = 0;
      for (var i = 0; i < files.length; i++) { var f = files[i]; if (!f || !f.name) continue; await c.put(new Request(self.registration.scope + "shared/" + i + "/" + encodeURIComponent(f.name)), new Response(f, { headers: { "content-type": f.type || "application/octet-stream" } })); n++; }
      var tx = [fd.get("title"), fd.get("text"), fd.get("url")].filter(Boolean).join("\n");
      if (!n && tx) { await c.put(new Request(self.registration.scope + "shared/t/shared-text"), new Response(tx, { headers: { "content-type": "text/plain" } })); n = 1; }
      return Response.redirect(self.registration.scope + "?shared=" + n, 303);
    })());
    return;
  }
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (hit) {
    var net = fetch(req).then(function (res) {
      if (res && res.status === 200 && res.type === "basic") { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
      return res;
    }).catch(function () { return hit || (req.mode === "navigate" ? caches.match("index.html") : Response.error()); });
    return hit || net;
  }));
});
