/* Extra options: marker colour/position, strip size, black-screen focus mode, contents, start page, fullscreen. */
(function () {
  "use strict";
  var A = window.SRApp, st = A.st, x = st.x, $ = function (q) { return document.querySelector(q); };
  var DEF = { mpos: 50, mw: 2, mop: 60, theme: "", mcolor: "", focus: false, focusSec: 3, full: false, stageH: 0, weight: 600, wsp: 0, tcolor: "", bright: 100, red: false, rewind: 3, ramp: 0, goal: 10 };

  function sync() {
    $("#o-mcolor").value = x.mcolor || "#4f7cff"; $("#o-mpos").value = x.mpos; $("#o-mw").value = x.mw; $("#o-mw-v").textContent = x.mw + " px"; $("#o-mop").value = x.mop; $("#o-mop-v").textContent = x.mop + "%"; $("#o-theme").value = x.theme || ""; $("#o-mpos-v").textContent = x.mpos + "%";
    $("#o-stageh").value = x.stageH; $("#o-stageh-v").textContent = x.stageH > 0 ? x.stageH + " px" : "auto";
    $("#o-weight").value = String(x.weight); $("#o-wsp").value = x.wsp; $("#o-wsp-v").textContent = x.wsp;
    $("#o-tcolor").value = x.tcolor || "#dddddd"; $("#o-bright").value = x.bright; $("#o-bright-v").textContent = x.bright + "%";
    $("#o-red").checked = !!x.red; $("#o-focus").checked = !!x.focus; $("#o-focussec").value = String(x.focusSec); $("#o-full").checked = !!x.full;
    $("#o-rewind").value = String(x.rewind); $("#o-ramp").value = String(x.ramp); $("#o-goal").value = x.goal;
  }
  function apply(rebuild) { A.look(); A.save(); if (rebuild) A.rebuild(); }
  function on(id, ev, fn) { $(id).addEventListener(ev, fn); }
  on("#o-mcolor", "input", function () { x.mcolor = this.value; apply(); });
  on("#o-mcolor-r", "click", function () { x.mcolor = ""; sync(); apply(); });
  on("#o-mpos", "input", function () { x.mpos = +this.value; $("#o-mpos-v").textContent = x.mpos + "%"; A.look(); A.save(); A.seek(Math.max(0, A.tk.on)); });
  on("#o-mw", "input", function () { x.mw = +this.value; $("#o-mw-v").textContent = x.mw + " px"; apply(); });
  on("#o-mop", "input", function () { x.mop = +this.value; $("#o-mop-v").textContent = x.mop + "%"; apply(); });
  on("#o-theme", "change", function () { x.theme = this.value; apply(); });
  // drag handle on the strip: move the marker anywhere from 0 to 100%
  (function () {
    var stg = $("#stage"), knob = document.createElement("span"); knob.className = "sr-knob"; knob.setAttribute("aria-label", "Drag to move the marker"); stg.appendChild(knob);
    var drag = false;
    function mv(ev) { var r = stg.getBoundingClientRect(); x.mpos = Math.round(Math.max(0, Math.min(100, (ev.clientX - r.left) / r.width * 100))); $("#o-mpos").value = x.mpos; $("#o-mpos-v").textContent = x.mpos + "%"; A.look(); }
    knob.addEventListener("pointerdown", function (ev) { drag = true; knob.setPointerCapture(ev.pointerId); ev.stopPropagation(); ev.preventDefault(); });
    knob.addEventListener("pointermove", function (ev) { if (drag) { mv(ev); ev.stopPropagation(); } });
    knob.addEventListener("pointerup", function (ev) { if (!drag) return; drag = false; ev.stopPropagation(); A.save(); A.seek(Math.max(0, A.tk.on)); });
    knob.addEventListener("click", function (ev) { ev.stopPropagation(); });
  })();
  on("#o-stageh", "input", function () { x.stageH = +this.value; $("#o-stageh-v").textContent = x.stageH > 0 ? x.stageH + " px" : "auto"; apply(true); });
  on("#o-weight", "change", function () { x.weight = +this.value; apply(true); });
  on("#o-wsp", "input", function () { x.wsp = +this.value; $("#o-wsp-v").textContent = x.wsp; apply(true); });
  on("#o-tcolor", "input", function () { x.tcolor = this.value; apply(); });
  on("#o-tcolor-r", "click", function () { x.tcolor = ""; sync(); apply(); });
  on("#o-bright", "input", function () { x.bright = +this.value; $("#o-bright-v").textContent = x.bright + "%"; apply(); });
  on("#o-red", "change", function () { x.red = this.checked; apply(); });
  on("#o-focus", "change", function () { x.focus = this.checked; if (!x.focus) leaveFocus(); A.save(); armFocus(); });
  on("#o-focussec", "change", function () { x.focusSec = +this.value; A.save(); armFocus(); });
  on("#o-full", "change", function () { x.full = this.checked; A.save(); });
  on("#o-rewind", "change", function () { x.rewind = +this.value; A.save(); });
  on("#o-ramp", "change", function () { x.ramp = +this.value; A.save(); });
  on("#o-goal", "change", function () { x.goal = Math.max(1, Math.min(600, +this.value || 10)); A.save(); A.renderStats(); });
  on("#o-reset", "click", function () { Object.keys(DEF).forEach(function (k) { x[k] = DEF[k]; }); sync(); apply(true); A.renderStats(); });
  sync();

  // ---- black screen focus mode ----
  var ft = 0, inFocus = false, stage = A.stage;
  function enterFocus() {
    if (inFocus || !st.playing || !x.focus) return;
    var pv = $("#pv"); if (pv.classList.contains("open") || document.querySelector(".pv-sheet:not([hidden])")) return;   // never in the page / ruler view
    inFocus = true; stage.classList.add("focus"); document.documentElement.classList.add("in-focus");
    if (x.full && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () {});
    setTimeout(A.rebuild, 30);
  }
  function leaveFocus() {
    clearTimeout(ft); if (!inFocus) return;
    inFocus = false; stage.classList.remove("focus"); document.documentElement.classList.remove("in-focus");
    if (document.fullscreenElement && x.full && document.exitFullscreen) document.exitFullscreen().catch(function () {});
    setTimeout(A.rebuild, 30);
  }
  function armFocus() { clearTimeout(ft); if (st.playing && x.focus && !inFocus) ft = setTimeout(enterFocus, Math.max(1, x.focusSec) * 1000); }
  document.addEventListener("sr:play", function (e) { if (e.detail) armFocus(); else leaveFocus(); });
  ["pointerdown", "pointermove", "keydown", "touchstart", "wheel"].forEach(function (ev) { document.addEventListener(ev, function () { if (!inFocus) armFocus(); }, { passive: true, capture: true }); });
  // a tap in focus mode brings everything back (and keeps playing); a tap on the plain strip still pauses
  stage.addEventListener("click", function (e) { if (inFocus) { e.stopImmediatePropagation(); leaveFocus(); armFocus(); } }, true);
  document.addEventListener("keydown", function (e) { if (inFocus && e.key === "Escape") leaveFocus(); });
  document.addEventListener("fullscreenchange", function () { if (!document.fullscreenElement && inFocus && x.full) { leaveFocus(); } });

  // ---- contents and start page ----
  function tocList() {
    if (st.toc.length) return { list: st.toc, real: true };
    var np = st.pages.length, out = [];
    if (np > 1) { var step = Math.max(1, Math.ceil(np / 30)); for (var p = 0; p < np; p += step) out.push({ t: A.pageLabel() + " " + (p + 1), i: st.pages[p] || 0 }); }
    return { list: out, real: false };
  }
  function renderToc() {
    $("#pg-lbl").textContent = A.pageLabel().toLowerCase();
    var np = st.pages.length; $("#pg-n").max = np || 1; $("#pg-of").textContent = np ? "/ " + np : "";
    var box = $("#toc"); box.innerHTML = "";
    var info = $("#toc-info"), T = tocList();
    if (!T.list.length) { info.textContent = "No chapters found in this book. Use the page box above, or the bookmarks."; return; }
    info.textContent = T.real ? T.list.length + " chapters and sections. Tap one to jump to it. The shaded part is what you have already read."
      : "No chapter names found in this file, so the list shows pages with the first words. The shaded part is what you have already read.";
    T.list.forEach(function (c, k) {
      var b = document.createElement("button"); b.type = "button"; b.className = "toc-item"; b.dataset.i = c.i; b.dataset.e = T.list[k + 1] ? T.list[k + 1].i : A.tk.n;
      var rd = document.createElement("span"); rd.className = "rd"; b.appendChild(rd);
      var tn = document.createElement("span"); tn.className = "tn";
      var t = document.createElement("b"); t.textContent = (k + 1) + ". " + c.t; t.setAttribute("dir", "auto"); tn.appendChild(t);
      var sn = document.createElement("small"); sn.textContent = st.orig.slice(c.i, c.i + 7).join(" ") + " …"; sn.setAttribute("dir", "auto"); tn.appendChild(sn);
      b.appendChild(tn);
      var sm = document.createElement("small"); sm.className = "pg"; sm.textContent = st.pages.length > 1 ? A.pageLabel() + " " + (A.pageIndex(c.i) + 1) : Math.round(c.i / Math.max(1, A.tk.n) * 100) + "%"; b.appendChild(sm);
      b.addEventListener("click", function () { A.pause(); A.tk.v = 0; A.seek(c.i); A.savePosSoon(); window.scrollTo({ top: 0, behavior: "smooth" }); });
      box.appendChild(b);
    });
    markCur(); shadeToc();
  }
  function shadeToc() {
    var mp = Math.max((st.doc && st.doc.maxPos) || 0, A.tk.on || 0);
    Array.prototype.forEach.call(document.querySelectorAll(".toc-item"), function (b) {
      var s0 = +b.dataset.i, e0 = +b.dataset.e, f = e0 > s0 ? Math.max(0, Math.min(1, (mp - s0) / (e0 - s0))) : 0;
      b.firstChild.style.width = (f * 100).toFixed(0) + "%";
    });
  }
  window.SRShadeToc = shadeToc;
  function markCur() {
    var c = A.chapterAt(Math.max(0, A.tk.on));
    Array.prototype.forEach.call(document.querySelectorAll(".toc-item"), function (b) { b.classList.toggle("cur", !!c && +b.dataset.i === c.i); }); shadeToc();
  }
  document.addEventListener("sr:doc", renderToc);
  document.addEventListener("sr:chapter", markCur);
  function goPage(play) {
    var n = Math.max(1, Math.min(st.pages.length || 1, Math.round(+$("#pg-n").value || 1)));
    $("#pg-n").value = n; A.pause(); A.tk.v = 0; A.seek(st.pages[n - 1] || 0); A.savePosSoon();
    window.scrollTo({ top: 0, behavior: "smooth" }); if (play) A.play();
  }
  on("#pg-go", "click", function () { goPage(false); });
  on("#pg-play", "click", function () { goPage(true); });
  on("#pg-n", "keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); goPage(false); } });
  renderToc();
  // find-books links: copy the typed words so they can be pasted into the site's own search box
  ["#fb-turath", "#fb-shamela", "#fb-gut"].forEach(function (id) {
    on(id, "click", function () { var q = $("#fb-q").value.trim(); if (q && navigator.clipboard) navigator.clipboard.writeText(q).then(function () { S3.toast("Copied: paste it into the site's search box"); }).catch(function () {}); });
  });
})();
