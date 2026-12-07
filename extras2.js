/* Round 2: auto-stop with a question, repeat sentences and hard passages, chapter name flash,
   drill from pasted questions, long-press on a word (copy, look up, highlight). */
(function () {
  "use strict";
  var A = window.SRApp, st = A.st, x = st.x, $ = function (q) { return document.querySelector(q); };
  if (x.stop === undefined) x.stop = "0";
  if (x.rep === undefined) x.rep = 1;
  var drill = false, drillNext = false;

  // ---------- cards ----------
  var card = document.createElement("details"); card.className = "card mt"; card.id = "drill";
  card.innerHTML = '<summary><b>Study and drill <bdi lang="ar" class="sr-ar-h">دراسة وحفظ</bdi></b></summary>' +
    '<div class="opt-grid">' +
    '<label class="field">Stop and ask me <bdi lang="ar" class="sr-sub">توقف واسألني</bdi><select id="d-stop">' +
    '<option value="0">Never · أبدا</option><option value="s1">After every sentence · بعد كل جملة</option><option value="s3">After every 3 sentences · بعد ٣ جمل</option>' +
    '<option value="p">At the end of each paragraph · نهاية الفقرة</option><option value="c">At the end of each chapter · نهاية الفصل</option></select></label>' +
    '<label class="field">Repeat each sentence <bdi lang="ar" class="sr-sub">كرر كل جملة</bdi><select id="d-rep">' +
    '<option value="1">1x</option><option value="2">2x</option><option value="3">3x</option><option value="4">4x</option><option value="5">5x</option></select></label>' +
    '<div class="field wide"><b>Memorise questions · حفظ أسئلة</b> <bdi lang="ar" class="sr-sub">الصق الأسئلة، سطر لكل سؤال (ويمكن: سؤال | جواب). يقرأها الشريط ويتوقف بعد كل واحد</bdi>' +
    '<textarea id="d-text" rows="5" dir="auto" style="width:100%;margin-top:6px"></textarea>' +
    '<span class="row" style="margin-top:6px"><button class="btn small" id="d-go">Start drill · ابدأ</button></span></div>' +
    '<div class="field wide sr-sub">Hard passage: while reading, tap "Hard · صعب" in the question box. Hard sentences repeat 2 more times. Marks are saved with the book.</div>' +
    '</div>';
  var opts = $("#opts"); opts.parentNode.insertBefore(card, opts.nextSibling);
  $("#d-stop").value = x.stop; $("#d-rep").value = String(x.rep);
  $("#d-stop").addEventListener("change", function () { x.stop = this.value; A.save(); });
  $("#d-rep").addEventListener("change", function () { x.rep = +this.value; A.save(); });
  $("#d-go").addEventListener("click", function () {
    var lines = $("#d-text").value.split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!lines.length) { S3.toast("Paste some questions first", "error"); return; }
    var txt = lines.map(function (l) { var p = l.split("|"); var q = p[0].trim(); if (!/[.!?؟]$/.test(q)) q += "؟"; return q + (p[1] ? " " + p[1].trim() + "." : ""); }).join("\n\n");
    x.stop = "s1"; $("#d-stop").value = "s1"; A.save();
    drillNext = true; A.addDoc("Drill · " + new Date().toLocaleDateString(), txt, "TXT");
    S3.toast("Drill ready. Press Play");
  });

  // ---------- overlay ----------
  var ov = document.createElement("div"); ov.id = "askbox"; ov.hidden = true;
  ov.innerHTML = '<div class="ask-in"><b id="ask-q"></b><div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap">' +
    '<button class="btn primary small" id="ask-go">Continue · تابع</button><button class="btn small" id="ask-rep">Repeat · أعد</button><button class="btn ghost small" id="ask-hard">Hard · صعب</button></div></div>';
  document.body.appendChild(ov);
  var flash = document.createElement("div"); flash.id = "flashbox"; flash.hidden = true; document.body.appendChild(flash);
  var lastStart = 0;
  function show(msg) { $("#ask-q").textContent = msg; ov.hidden = false; }
  function hide() { ov.hidden = true; }
  $("#ask-go").addEventListener("click", function () { hide(); A.play(); });
  $("#ask-rep").addEventListener("click", function () { hide(); A.seek(lastStart); A.play(); });
  $("#ask-hard").addEventListener("click", function () {
    if (st.doc) { st.doc.hard = st.doc.hard || []; if (st.doc.hard.indexOf(lastStart) < 0) st.doc.hard.push(lastStart); A.saveMeta && A.saveMeta(); S3.toast("Marked hard ✓"); }
    hide(); A.seek(lastStart); A.play();
  });
  document.addEventListener("sr:chapter", function (e) {
    var ch = e.detail; if (!ch || !st.playing) return;
    flash.textContent = ch.t || ch.title || ""; if (!flash.textContent) return;
    flash.hidden = false; clearTimeout(flash._t); flash._t = setTimeout(function () { flash.hidden = true; }, 2200);
  });

  // ---------- boundary watcher ----------
  var last = -1, repLeft = 0, sentStart = 0, count = 0, startSet = {}, paraSet = {}, tocSet = {};
  function rebuildSets() { startSet = {}; paraSet = {}; tocSet = {}; (st.starts || []).forEach(function (i) { startSet[i] = 1; }); (st.paras || []).forEach(function (i) { paraSet[i] = 1; }); (st.toc || []).forEach(function (c) { tocSet[c.i] = 1; }); last = -1; repLeft = 0; sentStart = 0; count = 0; }
  document.addEventListener("sr:doc", function () { drill = drillNext; drillNext = false; rebuildSets(); }); rebuildSets();
  function hardRep(i) { return st.doc && st.doc.hard && st.doc.hard.indexOf(i) >= 0 ? 2 : 0; }
  setInterval(function () {
    if (!st.playing) { last = st.playing ? last : tkOn(); return; }
    var cur = tkOn(); if (cur === last) return;
    var prev = last; last = cur;
    if (prev < 0 || cur < prev || cur - prev > 4) { sentStart = nearestStart(cur); repLeft = (+x.rep || 1) - 1 + hardRep(sentStart); return; }
    for (var i = prev + 1; i <= cur; i++) {
      if (!startSet[i]) continue;
      var ended = sentStart; lastStart = ended; count++;
      if (repLeft > 0) { repLeft--; A.seek(ended); last = ended; return; }
      var stop = x.stop, ask = false, why = "";
      if (stop === "s1") ask = true;
      else if (stop === "s3" && count % 3 === 0) ask = true;
      else if (stop === "p" && paraSet[i]) ask = true;
      else if (stop === "c" && tocSet[i]) ask = true;
      sentStart = i; repLeft = (+x.rep || 1) - 1 + hardRep(i);
      if (ask) { A.pause(); show(drill ? "جاوب من ذاكرتك ثم تابع · Answer from memory, then continue" : "هل فهمت؟ · Did you get it?"); return; }
    }
  }, 100);
  function tkOn() { return A.tk.on; }
  function nearestStart(i) { var s = st.starts || [], r = 0; for (var k = 0; k < s.length; k++) { if (s[k] <= i) r = s[k]; else break; } return r; }

  // ---------- long press on a word in page view ----------
  var pop = document.createElement("div"); pop.id = "wordpop"; pop.hidden = true;
  pop.innerHTML = '<button id="wp-copy">Copy · نسخ</button><button id="wp-look">Look up · معنى</button><button id="wp-hl">Highlight · تظليل</button><button id="wp-unhl">Remove highlight · إزالة</button><button id="wp-save">Save word · حفظ الكلمة</button><button id="wp-tr">Translate NO→AR · ترجمة</button>';
  document.body.appendChild(pop);
  var tgt = null, timer = 0, sx = 0, sy = 0;
  var body = $("#pv-body");
  body.addEventListener("pointerdown", function (e) {
    var w = e.target.closest && e.target.closest(".pw"); if (!w) { pop.hidden = true; return; }
    sx = e.clientX; sy = e.clientY; clearTimeout(timer);
    timer = setTimeout(function () { open(w); }, 550);
  });
  body.addEventListener("pointermove", function (e) { if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 10) clearTimeout(timer); });
  ["pointerup", "pointercancel", "scroll"].forEach(function (n) { body.addEventListener(n, function () { clearTimeout(timer); }); });
  body.addEventListener("contextmenu", function (e) { if (e.target.closest && e.target.closest(".pw")) e.preventDefault(); });
  function open(w) {
    tgt = w; var r = w.getBoundingClientRect();
    pop.hidden = false; pop.style.top = Math.min(window.innerHeight - 190, r.bottom + 6) + "px"; pop.style.left = Math.max(8, Math.min(window.innerWidth - 210, r.left - 40)) + "px";
    if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) {}
  }
  function wordText() { return tgt ? tgt.textContent.replace(/[\s.,;:!?؟،؛"'()\[\]«»]/g, "") : ""; }
  document.addEventListener("pointerdown", function (e) { if (!pop.hidden && !pop.contains(e.target) && !(e.target.closest && e.target.closest(".pw"))) pop.hidden = true; });
  $("#wp-copy").addEventListener("click", function () { var t = wordText(); (navigator.clipboard && navigator.clipboard.writeText(t) || Promise.reject()).then(function () { S3.toast("Copied ✓"); }, function () { try { var ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); S3.toast("Copied ✓"); } catch (e) {} }); pop.hidden = true; });
  $("#wp-look").addEventListener("click", function () { var t = wordText(); if (t) window.open("https://www.almaany.com/ar/dict/ar-ar/" + encodeURIComponent(t) + "/", "_blank", "noopener"); pop.hidden = true; });
  function hlWord(add) {
    if (!tgt || !st.doc) return; var i = +tgt.dataset.i; st.doc.hl = st.doc.hl || [];
    if (add) st.doc.hl.push({ a: i, b: i }); else st.doc.hl = st.doc.hl.filter(function (h) { return h.b < i || h.a > i; });
    pop.hidden = true; A.saveMeta().then(function () { var k = body.scrollTop; A.pvRender(); body.scrollTop = k; });
  }
  window.SRPopTarget = function () { return tgt; }; window.SRPopWord = wordText;
  $("#wp-hl").addEventListener("click", function () { hlWord(true); });
  $("#wp-unhl").addEventListener("click", function () { hlWord(false); });
})();
