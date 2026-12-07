/* Round 3: cleaner page, reliable fullscreen, letter-only marker colour, back button, reading progress. */
(function () {
  "use strict";
  var A = window.SRApp, st = A.st, x = st.x, $ = function (q) { return document.querySelector(q); }, root = document.documentElement;
  var DEF = { mh: 100, letter: true, backSec: 10 };
  Object.keys(DEF).forEach(function (k) { if (x[k] === undefined) x[k] = DEF[k]; });

  // ---------- 1. cleaner page: rarely used things go into one "More" area ----------
  var main = $(".s3-main"), reader = $(".sr-reader");
  var more = document.createElement("details"); more.className = "card mt"; more.id = "more";
  more.innerHTML = '<summary><b>More · المزيد</b> <bdi lang="ar" class="sr-sub">الخيارات والأدوات الأخرى</bdi></summary><div id="more-in"></div>';
  main.insertBefore(more, $("#toc-card").nextSibling);
  var mi = $("#more-in");
  // the settings blocks of the reader: keep speed and size on top, move the rest
  var sets = reader.querySelectorAll(".sr-settings");
  var first = sets[0];
  Array.prototype.forEach.call(first.querySelectorAll(".field, label.check"), function (el) { if (!el.classList.contains("sr-wpm")) mi.appendChild(el); });
  for (var i = 1; i < sets.length; i++) mi.appendChild(sets[i]);
  var keys = reader.querySelector(".sr-keys"); if (keys) mi.appendChild(keys);
  var opts = $("#opts"), drill = $("#drill"), find = $("#find-card"), ocr = $("#ocr-card");
  [opts, drill, find, ocr].forEach(function (el) { if (el) { el.classList.remove("mt"); el.removeAttribute("open"); el.style.marginTop = "12px"; mi.appendChild(el); } });
  // stats, search, bookmarks cards: after our "More"
  Array.prototype.forEach.call(main.querySelectorAll(":scope > section.card"), function (sec) {
    if (sec === reader || sec.id === "toc-card" || sec.id === "find-card" || sec.id === "ocr-card") return;
    var h2 = sec.querySelector("h2"), t = h2 ? h2.textContent : "";
    if (/Stats/.test(t)) { sec.style.marginTop = "12px"; mi.appendChild(sec); }
  });
  // credit line (MIT licence)
  var cr = document.createElement("p"); cr.className = "faint"; cr.style.cssText = "margin:14px 0 0;font-size:12.5px";
  cr.innerHTML = 'Based on <a href="https://github.com/s3eidat" target="_blank" rel="noopener">S3eidat Speed Reader</a> (MIT licence). Source: <a href="https://github.com/mohamad-wardi/arabic-ticker-reader" target="_blank" rel="noopener">GitHub</a>.';
  mi.appendChild(cr);
  // the Options card is now inside More; new rows for round 3
  var grid = opts.querySelector(".opt-grid");
  var extra = document.createElement("div"); extra.style.display = "contents";
  extra.innerHTML =
    '<label class="field">Marker height <bdi lang="ar" class="sr-sub">ارتفاع المؤشر</bdi><span class="row"><input type="range" id="o-mh" min="20" max="100" step="5"><b class="mono" id="o-mh-v"></b></span></label>' +
    '<label class="check"><input type="checkbox" id="o-letter"> <span>Colour only the letter under the marker <bdi lang="ar" class="sr-sub">تلوين الحرف فقط</bdi></span></label>' +
    '<label class="field">Back button jumps <bdi lang="ar" class="sr-sub">زر الرجوع يرجع</bdi><select id="o-back"><option value="5">5 s</option><option value="10">10 s</option><option value="20">20 s</option><option value="30">30 s</option><option value="60">60 s</option></select></label>';
  grid.insertBefore(extra, grid.children[5] || null);
  $("#o-mw").max = 40;
  function sync() {
    $("#o-mh").value = x.mh; $("#o-mh-v").textContent = x.mh + "%"; $("#o-letter").checked = !!x.letter; $("#o-back").value = String(x.backSec);
    root.classList.toggle("letter", !!x.letter); A.look();
  }
  $("#o-mh").addEventListener("input", function () { x.mh = +this.value; $("#o-mh-v").textContent = x.mh + "%"; A.look(); A.save(); });
  $("#o-letter").addEventListener("change", function () { x.letter = this.checked; sync(); A.save(); clearLetter(); });
  $("#o-back").addEventListener("change", function () { x.backSec = +this.value; A.save(); });
  // clearer labels for the hide options
  var of = $("#o-focus"); if (of) of.parentNode.querySelector("span").innerHTML = 'Hide everything while playing (black screen) <bdi lang="ar" class="sr-sub">إخفاء كل شيء أثناء التشغيل. لا يعمل في عرض الصفحة</bdi>';
  var cm = $("#calm"); if (cm) cm.parentNode.querySelector("span").innerHTML = 'Hide the buttons in page / ruler view after a few seconds <bdi lang="ar" class="sr-sub">إخفاء الأزرار في عرض الصفحة</bdi>';
  sync();
  document.addEventListener("click", function (e) { if (e.target && e.target.id === "o-reset") setTimeout(function () { Object.keys(DEF).forEach(function (k) { x[k] = DEF[k]; }); sync(); }, 0); });

  // ---------- 5. colour only the letter under the marker ----------
  var ov = document.createElement("span"); ov.id = "ltr-ov"; A.stage.appendChild(ov); var ovFor = null, ovFor2 = null, ovA = null, ovB = null, ovT = 0;
  function clearLetter() { ov.style.display = "none"; ovFor = null; ovA = null; }
  function paintLetter() {
    if (!x.letter || !st.marker) { clearLetter(); return; }
    var el = A.tk.els[A.tk.on]; if (!el) { clearLetter(); return; }
    var stg = A.stage.getBoundingClientRect(), r = el.getBoundingClientRect(); if (!r.width) { clearLetter(); return; }
    var mx = stg.left + stg.width * Math.max(0, Math.min(100, x.mpos)) / 100;
    var node = el.firstChild, a0 = -1, b0 = -1;
    if (node && node.nodeType === 3) {
      var rg = document.createRange(), len = node.length;
      for (var k = 0; k < len; k++) {
        rg.setStart(node, k); rg.setEnd(node, k + 1); var cr = rg.getBoundingClientRect();
        if (cr.width > 1 && mx >= cr.left - 0.5 && mx <= cr.right + 0.5) { a0 = cr.left; b0 = cr.right; break; }
      }
    }
    if (a0 < 0) { clearLetter(); return; }
    if (ovFor !== el) {
      var cs = getComputedStyle(el); ov.textContent = el.textContent; ov.setAttribute("dir", el.getAttribute("dir") || "rtl");
      ov.style.fontSize = cs.fontSize; ov.style.fontWeight = cs.fontWeight; ov.style.fontFamily = cs.fontFamily; ov.style.lineHeight = cs.lineHeight; ov.style.letterSpacing = cs.letterSpacing; ov.style.wordSpacing = cs.wordSpacing; ovFor = el;
    }
    ov.style.display = "block"; ov.style.left = (r.left - stg.left) + "px"; ov.style.top = (r.top - stg.top) + "px"; ov.style.width = r.width + "px"; ov.style.height = r.height + "px";
    // soft window around the letter: the colour is the glyph itself (exact outline of the font), with feathered edges that glide
    var now = performance.now(), dt = Math.min(64, now - (ovT || now)); ovT = now;
    if (ovA === null || ovFor2 !== el) { ovA = a0; ovB = b0; ovFor2 = el; } else { var k = 1 - Math.exp(-dt / 45); ovA += (a0 - ovA) * k; ovB += (b0 - ovB) * k; }
    var A0 = ovA - r.left, B0 = ovB - r.left, f = Math.min(5, Math.max(1.5, (B0 - A0) * 0.22)), s1 = A0 - f, s2 = A0 + f, s3 = B0 - f, s4 = B0 + f;
    if (s3 < s2) { var mid = (A0 + B0) / 2; s2 = s3 = mid; }
    var g = "linear-gradient(90deg, transparent " + s1.toFixed(2) + "px, #000 " + s2.toFixed(2) + "px, #000 " + s3.toFixed(2) + "px, transparent " + s4.toFixed(2) + "px)";
    ov.style.webkitMaskImage = g; ov.style.maskImage = g; ov.style.clipPath = "none";
  }
  (function raf() { paintLetter(); requestAnimationFrame(raf); })();

  // ---------- 2. fullscreen: real fullscreen when the browser allows, otherwise a clean reader-only screen ----------
  var fsx = document.createElement("button"); fsx.id = "fsx"; fsx.className = "btn small"; fsx.textContent = "✕ Exit fullscreen · خروج"; document.body.appendChild(fsx);
  function inFs() { return root.classList.contains("fs-lite"); }
  function enter() {
    root.classList.add("fs-lite");
    try { if (window.AndroidFS && window.AndroidFS.immersive) window.AndroidFS.immersive(true); } catch (e) {}
    var rq = root.requestFullscreen || root.webkitRequestFullscreen;
    if (rq && !window.AndroidFS) { try { var p = rq.call(root); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
    window.scrollTo(0, 0); setTimeout(A.rebuild, 60);
  }
  function leave() {
    root.classList.remove("fs-lite");
    try { if (window.AndroidFS && window.AndroidFS.immersive) window.AndroidFS.immersive(false); } catch (e) {}
    if (document.fullscreenElement && document.exitFullscreen) try { document.exitFullscreen().catch(function () {}); } catch (e) {}
    setTimeout(A.rebuild, 60);
  }
  $("#fs").addEventListener("click", function () { inFs() ? leave() : enter(); });
  fsx.addEventListener("click", leave);
  document.addEventListener("fullscreenchange", function () { if (!document.fullscreenElement && inFs() && !window.AndroidFS) leave(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && inFs()) leave(); });

  // theme colour follows focus / fullscreen so the browser bars and the notch area turn black too
  var tcm = document.querySelector('meta[name="theme-color"]'), tc0 = tcm ? tcm.content : "";
  new MutationObserver(function () { if (tcm) tcm.content = (root.classList.contains("in-focus") || root.classList.contains("fs-lite")) ? "#000000" : tc0; }).observe(root, { attributes: true, attributeFilter: ["class"] });

  // ---------- 7. easy rewind ----------
  function back() { var n = Math.max(1, Math.round(st.wpm * (x.backSec || 10) / 60)); var was = st.playing; A.tk.v = 0; A.seek(Math.max(0, A.tk.on - n)); A.savePosSoon(); if (was && !st.playing) A.play(); }
  var pl = $("#play"), bb = document.createElement("button"); bb.className = "btn small back-btn"; bb.id = "back-t"; bb.type = "button";
  bb.innerHTML = "↶ Back · رجوع"; pl.parentNode.parentNode.insertBefore(Object.assign(document.createElement("div"), { className: "row sr-controls", id: "back-row" }), pl.parentNode.nextSibling).appendChild(bb);
  bb.addEventListener("click", back);
  var pb = document.createElement("button"); pb.className = "btn icon"; pb.id = "pv-back"; pb.type = "button"; pb.textContent = "↶"; pb.setAttribute("aria-label", "Back");
  var pvbk = $("#pv-bk"); if (pvbk && pvbk.parentNode) pvbk.parentNode.insertBefore(pb, pvbk); pb.addEventListener("click", back);
  document.addEventListener("keydown", function (e) { if ((e.key === "b" || e.key === "B") && !/INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || "")) back(); });

  // ---------- 9. progress: furthest point read, saved with the book, shown in the contents ----------
  var lastSaved = 0, lastMp = -1;
  setInterval(function () {
    var d = st.doc; if (!d) return;
    var cur = A.tk.on; if (cur > (d.maxPos || 0) && (st.playing || (cur - (d.maxPos || 0)) < 400)) d.maxPos = cur;
    if (d.maxPos !== lastMp) { lastMp = d.maxPos; if (window.SRShadeToc) window.SRShadeToc(); if (Date.now() - lastSaved > 8000) { lastSaved = Date.now(); A.saveMeta && A.saveMeta(); } }
  }, 1500);
  window.addEventListener("pagehide", function () { if (st.doc && A.saveMeta) A.saveMeta(); });
  document.addEventListener("visibilitychange", function () { if (document.hidden && st.doc && A.saveMeta) A.saveMeta(); });
})();
