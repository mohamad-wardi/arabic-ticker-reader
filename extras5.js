/* Round 5: font choice near the reader and in page view, gliding word tracker in page view. */
(function () {
  "use strict";
  var A = window.SRApp, st = A.st, x = st.x, $ = function (q) { return document.querySelector(q); };
  if (x.pvfont === undefined) x.pvfont = "";
  var root = document.documentElement;

  // ---- font choice right under the reader (the main one sits far down the page) ----
  var main = $("#font"), row = $(".sr-controls");
  function cloneOpts(sel, first) { sel.innerHTML = (first ? '<option value="">' + first + "</option>" : "") + Array.prototype.map.call(main.options, function (o, i) { return i === 0 && first ? "" : o.outerHTML; }).join(""); }
  var q = document.createElement("select"); q.id = "font-q"; q.className = "sr-select btn small"; q.setAttribute("aria-label", "Font · الخط");
  cloneOpts(q, "Aa Font · الخط"); q.value = main.value; row.appendChild(q);
  q.addEventListener("change", function () { main.value = q.value; main.dispatchEvent(new Event("change", { bubbles: true })); });
  main.addEventListener("change", function () { q.value = main.value; });

  // ---- font for the page view (book display) ----
  var pf = document.createElement("select"); pf.id = "pv-font"; pf.className = "sr-select btn small"; pf.setAttribute("aria-label", "Page font · خط الصفحة");
  cloneOpts(pf, "Aa Page font: same as ticker · خط الصفحة"); pf.value = x.pvfont; $("#pv-ttools").insertBefore(pf, $("#pv-ttools").firstChild);
  function applyPv() { root.style.setProperty("--pv-font", x.pvfont || "var(--tk-font, var(--font))"); }
  applyPv();
  pf.addEventListener("change", function () {
    x.pvfont = pf.value; applyPv(); A.save();
    var f = "700 22px " + (x.pvfont || "sans-serif");
    var done = function () { if ($("#pv").classList.contains("open")) A.pvRender(); };
    if (document.fonts && document.fonts.load) document.fonts.load(f, "مرحبا abc").then(done, done); else done();
  });

  // ---- gliding tracker for the current word in page view: sub-pixel, eased, no snapping ----
  var body = $("#pv-body"), trk = document.createElement("div"); trk.className = "pv-trk";
  var cx = null, cy = 0, cw = 0, ch = 0, lastEl = null, lastT = 0;
  function frame(t) {
    requestAnimationFrame(frame);
    if (!$("#pv").classList.contains("open") || document.hidden) { cx = null; return; }
    var el = body.querySelector(".pw.cur");
    if (!el) { trk.style.display = "none"; return; }
    if (trk.parentNode !== body) body.insertBefore(trk, body.firstChild);
    var tx = el.offsetLeft, ty = el.offsetTop, tw = el.offsetWidth, th = el.offsetHeight, dt = Math.min(64, t - (lastT || t)); lastT = t;
    trk.style.display = "block";
    if (cx === null || Math.abs(ty - cy) > 600) { cx = tx; cy = ty; cw = tw; ch = th; }
    else { var k = 1 - Math.exp(-dt / 70), ky = 1 - Math.exp(-dt / 95); cx += (tx - cx) * k; cw += (tw - cw) * k; ch += (th - ch) * k; cy += (ty - cy) * ky; }
    trk.style.width = cw.toFixed(2) + "px"; trk.style.height = ch.toFixed(2) + "px";
    trk.style.transform = "translate3d(" + cx.toFixed(2) + "px," + cy.toFixed(2) + "px,0)";
  }
  requestAnimationFrame(frame);
})();
