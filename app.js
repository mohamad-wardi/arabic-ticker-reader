/* Speed Reader ticker. Smooth scrolling text, saved library (IndexedDB), bookmarks, notes, search, listening, offline.
   Based on S3eidat Speed Reader (MIT). Nothing leaves the device. */
(function () {
  "use strict";
  var $ = S3.$, $$ = S3.$$, KEY = "speedreader.v2", STATS = "speedreader.stats";
  var AR = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-ﻼ]/g, AR1 = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-ﻼ]/;
  var SENT_END = /[.!?؟…]["'”’»)\]]*$/, CLAUSE = /[,;:،؛—–]["'”’»)\]]*$/;
  var TASHKEEL = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
  var SAMPLE_AR = "القراءة السريعة بطريقة الشريط المتحرك: يمر النص أمام عينيك بسلاسة وبسرعة تختارها أنت. الكلمة التي تقع عند نقطة الوسط تُلوَّن لتساعدك على التركيز.\n\nابدأ بسرعة مئتين وخمسين كلمة في الدقيقة تقريباً، ثم زد السرعة درجة درجة كل يوم. استورد كتاباً أو ملف PDF من المكتبة في الأسفل وسيُحفظ مكان توقفك تلقائياً، ويعمل التطبيق دون إنترنت.";
  var SAMPLE_EN = "Speed reading with a ticker works by letting the text glide past a fixed point at a steady pace. Your eyes follow the line smoothly, so more of your attention goes to the meaning.\n\nStart at around 250 words per minute, then raise the speed one notch at a time.";

  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  var sv = S3.store(KEY) || {};
  var st = { wpm: clamp(+sv.wpm || 250, 20, 1500), size: clamp(+sv.size || 52, 16, 220), marker: sv.marker !== false, rev: !!sv.rev,
    tashkeel: sv.tashkeel !== false, slow: sv.slow !== false, font: sv.font || "", awake: sv.awake !== false, vrate: sv.vrate || "1", voice: sv.voice || "", calm: (sv.x && sv.x.calmSet) ? sv.calm !== false : false, pron: sv.pron || "", sleep: 0,
    x: Object.assign({ mpos: 50, mw: 2, mh: 100, letter: true, backSec: 10, mop: 60, theme: "", mcolor: "", focus: false, focusSec: 3, full: false, stageH: 0, weight: 600, wsp: 0, tcolor: "", bright: 100, red: false, rewind: 3, ramp: 0, goal: 10 }, sv.x || {}), toc: [],
    doc: null, orig: [], words: [], starts: [], paras: [], pages: [], mult: null, playing: false };
  function saveSettings() { S3.store(KEY, { wpm: st.wpm, size: st.size, marker: st.marker, rev: st.rev, tashkeel: st.tashkeel, slow: st.slow, font: st.font, awake: st.awake, vrate: st.vrate, voice: st.voice, calm: st.calm, pron: st.pron, x: st.x, doc: st.doc && st.doc.id || null }); }

  // ---------- library (IndexedDB) ----------
  var dbp = null;
  function db() {
    if (!dbp) dbp = new Promise(function (res, rej) {
      var r = indexedDB.open("speedreader", 2);
      r.onupgradeneeded = function () { var d = r.result; if (!d.objectStoreNames.contains("docs")) d.createObjectStore("docs", { keyPath: "id" }); if (!d.objectStoreNames.contains("texts")) d.createObjectStore("texts", { keyPath: "id" }); if (!d.objectStoreNames.contains("files")) d.createObjectStore("files", { keyPath: "id" }); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
    return dbp;
  }
  function idb(store, mode, fn) {
    return db().then(function (d) { return new Promise(function (res, rej) {
      var t = d.transaction(store, mode), out = fn(t); t.oncomplete = function () { res(out && out.result !== undefined ? out.result : undefined); }; t.onerror = t.onabort = function () { rej(t.error); };
    }); });
  }
  function getAll() { return idb("docs", "readonly", function (t) { return t.objectStore("docs").getAll(); }); }
  function getAllTexts() { return idb("texts", "readonly", function (t) { return t.objectStore("texts").getAll(); }); }
  function getText(id) { return idb("texts", "readonly", function (t) { return t.objectStore("texts").get(id); }); }
  function putDoc(meta, text) {
    return idb(text == null ? "docs" : ["docs", "texts"], "readwrite", function (t) {
      t.objectStore("docs").put(meta); if (text != null) t.objectStore("texts").put({ id: meta.id, text: text });
    });
  }
  function delDoc(id) { return idb(["docs", "texts", "files"], "readwrite", function (t) { t.objectStore("docs").delete(id); t.objectStore("texts").delete(id); t.objectStore("files").delete(id); }); }
  function putFile(id, blob) { return idb("files", "readwrite", function (t) { t.objectStore("files").put({ id: id, blob: blob }); }); }
  function getFile(id) { return idb("files", "readonly", function (t) { return t.objectStore("files").get(id); }).then(function (r) { return r && r.blob || null; }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  // ---------- text ----------
  function tokenize(text) {
    var words = [], paras = [];
    String(text || "").split(/\n\s*\n/).forEach(function (p) {
      var ws = p.split(/\s+/).filter(Boolean);
      if (ws.length) { paras.push(words.length); ws.forEach(function (w) { words.push(w); }); }
    });
    return { words: words, paras: paras };
  }
  function sentenceStarts(words) { var s = []; words.forEach(function (w, i) { if (i === 0 || SENT_END.test(words[i - 1])) s.push(i); }); return s; }
  function letters(w) { return w.replace(/[^\p{L}\p{N}]/gu, "").length; }
  function fmtTime(ms) { var s = Math.round(ms / 1000); return s < 60 ? s + " s" : s < 3600 ? Math.floor(s / 60) + " min " + String(s % 60).padStart(2, "0") + " s" : Math.floor(s / 3600) + " h " + String(Math.floor(s % 3600 / 60)).padStart(2, "0") + " min"; }
  function norm(s) { return s.replace(TASHKEEL, "").replace(/[إأآٱ]/g, "ا").replace(/ى/g, "ي").toLowerCase(); }
  function prepWords() {
    st.words = st.tashkeel ? st.orig : st.orig.map(function (w) { var s = w.replace(TASHKEEL, ""); return s || w; });
    st.mult = new Float32Array(st.orig.length);
    for (var i = 0; i < st.orig.length; i++) {
      var w = st.orig[i], m = 1;
      if (SENT_END.test(w)) m = 0.45; else if (CLAUSE.test(w)) m = 0.7;
      if (letters(w) > 9) m = Math.min(m, 0.85);
      st.mult[i] = m;
    }
  }
  function pageIndex(i) {
    var p = st.pages, lo = 0, hi = p.length - 1; if (!p.length) return 0;
    while (lo < hi) { var m = (lo + hi + 1) >> 1; if (p[m] <= i) lo = m; else hi = m - 1; }
    return lo;
  }
  function pageLabel() { var d = st.doc; return d && d.type === "PDF" ? "Page" : d && d.type === "EPUB" ? "Section" : "Part"; }
  // ---------- contents (chapters) ----------
  var HEAD_AR = /^(?:#+\s*)?(?:الفصل|الباب|الجزء|القسم|الكتاب|المبحث|المطلب|الدرس|المحاضرة|فصل|باب|مقدمة|المقدمة|تمهيد|خاتمة|الخاتمة|الفهرس|فهرس|تقديم|الإهداء|إهداء|تصدير|توطئة|مدخل|ملحق)(?=[\s:\-–.،]|$)/;
  var HEAD_EN = /^(?:#+\s*)?(?:chapter|part|section|book|lesson|introduction|preface|foreword|prologue|epilogue|conclusion|contents|appendix|kapittel|innledning|forord|etterord|del)(?=[\s:\-–.\d]|$)/i;
  function detectHeadings(text) {
    var out = [], idx = 0, prevBlank = true;
    String(text || "").split("\n").forEach(function (line) {
      var t = line.trim(), n = t ? t.split(/\s+/).length : 0;
      if (n && prevBlank && n <= 10 && t.length <= 80 && (HEAD_AR.test(t) || HEAD_EN.test(t)) && !(n > 3 && /[.!؟?]$/.test(t))) {
        if (out.length < 400) out.push({ t: t.replace(/^#+\s*/, ""), i: idx });
      } else if (n > 10 && prevBlank && /^(?:الباب|الفصل|باب|فصل|كتاب|الكتاب|المبحث|مبحث|Chapter)\s+\S+/i.test(t)) {
        var ws = t.split(/\s+/).slice(0, 6).join(" ").replace(/[:،,.\-–]+$/, "");
        if (out.length < 400) out.push({ t: ws, i: idx });
      }
      idx += n; prevBlank = !n;
    });
    return out;
  }
  function chapterAt(i) {
    var c = st.toc || [], lo = 0, hi = c.length - 1; if (!c.length || i < c[0].i) return null;
    while (lo < hi) { var m = (lo + hi + 1) >> 1; if (c[m].i <= i) lo = m; else hi = m - 1; }
    return c[lo];
  }
  function snippet(i, n) { return st.orig.slice(i, i + (n || 8)).join(" "); }

  // ---------- ticker ----------
  var stage = $("#stage"), win = $("#win"), hint = $("#hint");
  var tk = { n: 0, w: null, pre: null, c: null, W: 0, sp: 0, rtl: true, d: 1, s: 0, L: 0, avg: 100, v: 0, raf: 0, last: 0, running: false,
    a: 0, b: -1, wl: 0, wMin: 0, wMax: 0, left: false, right: false, on: -1, els: {} };
  var ctx = document.createElement("canvas").getContext("2d");
  function sw() { return stage.clientWidth || 360; }
  function cx() { return sw() * clamp(st.x.mpos, 0, 100) / 100; }
  function X() { return (tk.d > 0 ? tk.s : sw() - tk.s) - (tk.n ? tk.c[0] : 0); }
  function start(i) { return tk.rtl ? tk.W - tk.pre[i] - tk.w[i] : tk.pre[i]; }
  function idxAt(p) {
    var n = tk.n, c = tk.c; if (!n) return 0;
    var asc = c[n - 1] >= c[0], lo = 0, hi = n - 1;
    while (lo < hi) { var m = (lo + hi) >> 1; if ((c[m] < p) === asc) lo = m + 1; else hi = m; }
    if (lo > 0 && Math.abs(c[lo - 1] - p) < Math.abs(c[lo] - p)) lo--;
    return lo;
  }
  function build(at) {
    var words = st.words, n = words.length;
    tk.n = n; win.innerHTML = ""; tk.els = {}; tk.a = 0; tk.b = -1; tk.on = -1;
    document.documentElement.style.setProperty("--tk-font", st.font || "var(--font)");
    stage.style.setProperty("--tk-size", st.size + "px");
    if (!n) { tk.L = 0; tk.s = 0; update(); return; }
    var joined = words.length > 2000 ? words.slice(0, 2000).join("") : words.join("");
    tk.rtl = (joined.match(AR) || []).length > joined.length / 4;
    tk.d = (tk.rtl ? 1 : -1) * (st.rev ? -1 : 1);
    var probe = document.createElement("span"); probe.className = "w"; probe.textContent = "م"; win.appendChild(probe);
    var cs = getComputedStyle(probe); ctx.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily; ctx.direction = tk.rtl ? "rtl" : "ltr";
    win.removeChild(probe);
    tk.sp = (ctx.measureText(" ").width || st.size * 0.3) + st.size * clamp(st.x.wsp, 0, 100) / 100;
    tk.w = new Float64Array(n); tk.pre = new Float64Array(n); tk.c = new Float64Array(n);
    var acc = 0;
    for (var i = 0; i < n; i++) { var w = ctx.measureText(words[i]).width; tk.w[i] = w; tk.pre[i] = acc; acc += w + tk.sp; }
    tk.W = Math.max(0, acc - tk.sp);
    for (i = 0; i < n; i++) tk.c[i] = tk.rtl ? tk.W - tk.pre[i] - tk.w[i] / 2 : tk.pre[i] + tk.w[i] / 2;
    var span = Math.abs(tk.c[n - 1] - tk.c[0]);
    tk.avg = n > 1 ? span / (n - 1) : tk.W || 100; tk.L = span + sw();
    seekWord(at || 0);
  }
  function seekWord(i) {
    if (!tk.n) { tk.s = 0; update(); return; }
    if (i <= 0) tk.s = 0;
    else { var x = cx() - tk.c[Math.min(i, tk.n - 1)]; tk.s = tk.d * ((x + tk.c[0]) - (tk.d > 0 ? 0 : sw())); }
    tk.s = clamp(tk.s, 0, tk.L); update();
  }
  function ensureWin(p) {
    var need0 = p - sw() * 0.8, need1 = p + sw() * 0.8;
    if (tk.b >= tk.a && (tk.left || need0 >= tk.wMin) && (tk.right || need1 <= tk.wMax)) return;
    var i1 = idxAt(p - sw() * 1.6), i2 = idxAt(p + sw() * 1.6);
    var a = Math.max(0, Math.min(i1, i2) - 1), b = Math.min(tk.n, Math.max(i1, i2) + 2);
    var minL = Infinity, maxR = -Infinity, i, s0;
    for (i = a; i < b; i++) { s0 = start(i); if (s0 < minL) minL = s0; if (s0 + tk.w[i] > maxR) maxR = s0 + tk.w[i]; }
    win.innerHTML = ""; tk.els = {};
    var frag = document.createDocumentFragment();
    for (i = a; i < b; i++) {
      var el = document.createElement("span"); el.className = "w" + (i === tk.on && st.marker ? " on" : ""); el.textContent = st.words[i];
      el.style.left = (start(i) - minL).toFixed(2) + "px"; el.setAttribute("dir", AR1.test(st.words[i]) ? "rtl" : "ltr");
      tk.els[i] = el; frag.appendChild(el);
    }
    win.appendChild(frag);
    tk.a = a; tk.b = b; tk.wl = minL; tk.wMin = minL; tk.wMax = maxR;
    tk.left = tk.rtl ? b >= tk.n : a <= 0; tk.right = tk.rtl ? a <= 0 : b >= tk.n;
  }
  function mark(i) {
    if (tk.els[tk.on]) tk.els[tk.on].classList.remove("on");
    tk.on = i;
    if (st.marker && tk.els[i]) tk.els[i].classList.add("on");
    if (pv && pv.classList.contains("open")) pvSync(i);
  }
  function update() {
    if (!tk.n) { win.style.transform = "translate3d(0,0,0)"; meta(); return; }
    var x = X(), p = cx() - x;
    ensureWin(p);
    win.style.transform = "translate3d(" + (tk.wl + x).toFixed(2) + "px,0,0)";
    var i = tk.s <= 0 ? 0 : idxAt(p);
    if (i !== tk.on) { mark(i); meta(); }
    $("#fill").style.width = (tk.L ? tk.s / tk.L * 100 : 0).toFixed(2) + "%";
  }
  function meta() {
    var n = tk.n, i = Math.max(0, tk.on);
    $("#pos").textContent = (n ? Math.min(i + 1, n) : 0).toLocaleString() + " / " + n.toLocaleString();
    $("#bar").setAttribute("aria-valuenow", String(Math.round(n ? i / n * 100 : 0)));
    var pxs = tk.avg * st.wpm / 60;
    $("#left").textContent = n && pxs ? fmtTime((tk.L - tk.s) / pxs * 1000) + " left" : "";
    var ch = n ? chapterAt(i) : null;
    $("#page").textContent = n && st.pages.length ? pageLabel() + " " + (pageIndex(i) + 1) + " / " + st.pages.length + (ch ? " · " + ch.t : "") : (ch ? ch.t : "\u00a0");
    if (ch !== st.chap) { st.chap = ch; document.dispatchEvent(new CustomEvent("sr:chapter", { detail: ch })); }
  }

  // ---------- look and feel (colours, strip size, brightness) ----------
  function look() {
    var x = st.x, r = document.documentElement.style;
    r.setProperty("--mpos", clamp(x.mpos, 0, 100) + "%");
    x.mcolor ? r.setProperty("--mk", x.mcolor) : r.removeProperty("--mk");
    x.tcolor ? r.setProperty("--tk-color", x.tcolor) : r.removeProperty("--tk-color");
    r.setProperty("--tk-wt", x.weight);
    r.setProperty("--mw", clamp(x.mw || 2, 1, 40) + "px"); r.setProperty("--mh", clamp(x.mh || 100, 20, 100) + "%"); r.setProperty("--mop", String(clamp(x.mop || 60, 10, 100) / 100));
    document.documentElement.classList.toggle("paper", x.theme === "paper");
    stage.style.height = x.stageH > 0 ? x.stageH + "px" : "";
    stage.classList.toggle("fixedh", x.stageH > 0);
    var dim = document.getElementById("dim"), red = document.getElementById("red");
    if (dim) dim.style.opacity = String((100 - clamp(x.bright, 20, 100)) / 100);
    if (red) red.style.display = x.red ? "block" : "none";
  }

  // ---------- stats ----------
  var acc = { sec: 0, words: 0, last: -1, flushed: 0 };
  function today() { return new Date().toISOString().slice(0, 10); }
  function flushStats() {
    if (!acc.sec && !acc.words) return;
    var s = S3.store(STATS) || { days: {} }, d = s.days[today()] || { s: 0, w: 0 };
    d.s += acc.sec; d.w += acc.words; s.days[today()] = d; S3.store(STATS, s); acc.sec = 0; acc.words = 0; renderStats();
  }
  function streakDays(s) {
    var goal = Math.max(1, +st.x.goal || 10) * 60, n = 0, d = new Date();
    function key(x) { return x.toISOString().slice(0, 10); }
    if (!((s.days[key(d)] || {}).s >= goal)) d.setDate(d.getDate() - 1);
    while ((s.days[key(d)] || {}).s >= goal) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function renderStats() {
    var s = S3.store(STATS) || { days: {} }, d = s.days[today()] || { s: 0, w: 0 }, tot = 0, tsec = 0, wk = 0, now = Date.now();
    Object.keys(s.days).forEach(function (k) { tot += s.days[k].w; tsec += s.days[k].s; if (now - Date.parse(k) < 7 * 864e5) wk += s.days[k].w; });
    var box = $("#stats"); box.innerHTML = "";
    [[Math.round(d.s / 60) + " min", "read today · اليوم"], [d.w.toLocaleString(), "words today"], [d.s > 20 ? Math.round(d.w / (d.s / 60)) + " wpm" : "—", "average speed today"],
     [Math.min(999, Math.round(d.s / 60)) + " / " + st.x.goal + " min", "daily goal · الهدف اليومي"], [streakDays(s) + " 🔥", "day streak · أيام متتالية"], [wk.toLocaleString(), "words, last 7 days"], [tot.toLocaleString(), "words, all time"], [tsec ? Math.round(tot / (tsec / 60)) + " wpm" : "—", "average speed, all time"]]
      .forEach(function (c) { box.appendChild(S3.h("div", {}, [S3.h("b", { text: c[0] }), S3.h("span", { text: c[1] })])); });
  }

  // ---------- keep awake ----------
  var wake = null;
  function wakeOn() { if (!st.awake || !navigator.wakeLock || wake) return; navigator.wakeLock.request("screen").then(function (l) { wake = l; l.addEventListener("release", function () { wake = null; }); }).catch(function () {}); }
  function wakeOff() { if (wake) { wake.release().catch(function () {}); wake = null; } }

  // ---------- motion loop ----------
  function loop(t) {
    var dt = tk.last ? Math.min(50, t - tk.last) : 16; tk.last = t;
    var rampF = st.playing && st.x.ramp > 0 ? Math.min(1, 0.3 + 0.7 * (t - (st.rampT || t)) / (st.x.ramp * 1000)) : 1;
    var target = st.playing ? rampF * st.wpm * (st.slow && st.mult && tk.on >= 0 ? st.mult[tk.on] || 1 : 1) : 0;
    tk.v += (target - tk.v) * (1 - Math.exp(-dt / (st.playing ? 220 : 160)));
    tk.s += tk.v / 60 * tk.avg * dt / 1000;
    if (st.playing) acc.sec += dt / 1000;
    var before = tk.on;
    if (tk.s >= tk.L) { tk.s = tk.L; tk.v = 0; st.playing = false; tk.running = false; setPlayUi(); update(); savePos(); flushStats(); wakeOff(); S3.done(); return; }
    update();
    if (tk.on > before && before >= 0 && tk.on - before < 40) acc.words += tk.on - before;
    if (acc.sec - acc.flushed > 15) { acc.flushed = acc.sec; flushStats(); acc.flushed = 0; }
    if (!st.playing && tk.v < 0.4) { tk.v = 0; tk.running = false; savePos(); flushStats(); wakeOff(); return; }
    tk.raf = requestAnimationFrame(loop);
  }
  function ensureRun() { if (tk.running) return; tk.running = true; tk.last = 0; tk.raf = requestAnimationFrame(loop); }

  // ---------- playback ----------
  function play() {
    if (!tk.n) { S3.toast("Import a file or paste text first", "error"); return; }
    stopSpeak();
    if (tk.s >= tk.L) { tk.s = 0; tk.v = 0; }
    st.playing = true; st.rampT = performance.now(); setPlayUi(); wakeOn(); ensureRun();
  }
  function pause() { st.playing = false; setPlayUi(); if (!tk.running) { savePos(); wakeOff(); } }
  function toggle() { if (speaking) { stopSpeak(); return; } if (st.playing) { pause(); var r = +st.x.rewind || 0; if (r > 0 && tk.on > 0) { tk.v = 0; seekWord(Math.max(0, tk.on - r)); } } else play(); }
  function setPlayUi() {
    $("#play-l").textContent = st.playing ? "Pause" : "Play"; $("#pv-play").textContent = st.playing ? "⏸ Pause" : "▶ Play";
    $("#play").setAttribute("aria-label", st.playing ? "Pause" : "Play");
    $("#play-i").innerHTML = '<use href="#i-' + (st.playing ? "pause" : "play") + '"/>';
    stage.classList.toggle("playing", st.playing); document.dispatchEvent(new CustomEvent("sr:play", { detail: st.playing }));
  }
  function jumpList(list, dir) {
    if (!tk.n || !list.length) return;
    var cur = Math.max(0, tk.on), here = 0, k, target = cur;
    for (k = 0; k < list.length && list[k] <= cur; k++) here = list[k];
    if (dir < 0) { if (cur > here + 2) target = here; else { var pv = 0; for (k = 0; k < list.length && list[k] < here; k++) pv = list[k]; target = pv; } }
    else { var nx = null; for (k = 0; k < list.length; k++) if (list[k] > cur) { nx = list[k]; break; } if (nx == null) return; target = nx; }
    seekWord(target); savePosSoon();
  }
  function paraList() { return st.paras.length > 1 ? st.paras : st.pages.length > 1 ? st.pages : st.starts; }
  function setWpm(v) {
    st.wpm = clamp(Math.round(v / 5) * 5, 20, 1500);
    $("#wpm").value = st.wpm; $("#wpm-v").textContent = st.wpm + " wpm"; $("#pv-wpm").textContent = st.wpm; meta(); saveSettings();
  }

  // ---------- documents ----------
  var posTimer = 0;
  function savePos() {
    clearTimeout(posTimer);
    if (!st.doc || !tk.n) return;
    st.doc.pos = Math.max(0, tk.on); st.doc.opened = Date.now();
    putDoc(st.doc).then(renderLib).catch(function () {});
  }
  function savePosSoon() { clearTimeout(posTimer); posTimer = setTimeout(savePos, 1500); }
  function saveMeta() { if (st.doc) return putDoc(st.doc).then(function () { renderMarks(); renderLib(); }); }
  function setHint(msg) { hint.textContent = msg || ""; }
  var EMPTY = "Import a file or paste text · استورد ملفاً أو الصق نصاً";
  function openText(text, meta) {
    stopSpeak(); pause(); tk.v = 0; acc.last = -1;
    var tkn = tokenize(text);
    st.doc = meta || null; st.orig = tkn.words; st.paras = tkn.paras; st.starts = sentenceStarts(tkn.words);
    var ps = meta && meta.pageStarts && meta.pageStarts.length > 1 ? meta.pageStarts : null;
    if (!ps) { ps = []; for (var i = 0; i < tkn.words.length; i += 250) ps.push(i); }
    st.pages = ps; prepWords();
    st.toc = meta && meta.toc && meta.toc.length ? meta.toc : detectHeadings(text); st.chap = undefined;
    $("#doc-title").textContent = meta ? meta.title : "";
    setHint(st.words.length ? "" : EMPTY);
    build(meta && meta.pos || 0); saveSettings(); renderLib(); renderMarks(); $("#q-res").innerHTML = ""; document.dispatchEvent(new CustomEvent("sr:doc"));
  }
  function openDoc(id) {
    return Promise.all([getAll(), getText(id)]).then(function (r) {
      var m = r[0].filter(function (d) { return d.id === id; })[0], t = r[1];
      if (!m || !t) return; openText(t.text, m);
    });
  }
  function addDoc(title, text, type, pages, outline) {
    var m = { id: uid(), title: title || "Untitled", type: type || "TXT", words: tokenize(text).words.length, pos: 0, added: Date.now(), opened: Date.now(), bm: [], hl: [], notes: [] };
    if (pages) { var acc2 = 0; m.pageStarts = pages.map(function (p) { var s0 = acc2; acc2 += tokenize(p).words.length; return s0; }); }
    if (outline && outline.length && m.pageStarts) {
      m.toc = outline.map(function (o) { return { t: o.t, i: m.pageStarts[Math.min(o.page, m.pageStarts.length - 1)] || 0, l: o.l || 0 }; }).filter(function (o) { return o.t; })
        .sort(function (a, b) { return a.i - b.i; });
    }
    return putDoc(m, text).then(function () { openText(text, m); return m; });
  }
  function renderLib() {
    getAll().then(function (docs) {
      docs.sort(function (a, b) { return (b.opened || 0) - (a.opened || 0); });
      var box = $("#lib"); box.innerHTML = "";
      if (!docs.length) { box.appendChild(S3.h("div", { "class": "sr-empty", text: "Nothing saved yet. Import a file or paste text." })); return; }
      docs.forEach(function (d) {
        var pct = d.words ? Math.round((d.pos || 0) / d.words * 100) : 0;
        var del = S3.h("button", { "class": "btn ghost small", "aria-label": "Delete", text: "✕" });
        del.addEventListener("click", function (e) {
          e.stopPropagation();
          if (!confirm("Delete \"" + d.title + "\" from the library?")) return;
          if (st.doc && st.doc.id === d.id) { st.doc = null; clearTimeout(posTimer); }
          delDoc(d.id).then(function () { if (!st.doc) openText("", null); else renderLib(); });
        });
        var row = S3.h("div", { "class": "sr-doc" + (st.doc && st.doc.id === d.id ? " cur" : ""), role: "button", tabindex: "0" }, [
          S3.h("div", { "class": "t" }, [S3.h("b", { text: d.title, dir: "auto" }), S3.h("span", { text: d.type + " · " + d.words.toLocaleString() + " words · " + pct + "% read" })]), del]);
        row.addEventListener("click", function () { openDoc(d.id); });
        row.addEventListener("keydown", function (e) { if (e.key === "Enter") openDoc(d.id); });
        box.appendChild(row);
      });
    }).catch(function () {});
  }
  async function importFiles(files) {
    var last = null;
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      try {
        setHint("Reading " + f.name + " …");
        var r = await window.SRImport.read(f, function (p, n) { setHint("Reading " + f.name + " … " + p + "/" + n); });
        last = await addDoc(r.title, r.text, r.type, r.pages, r.outline);
        if (r.type === "PDF") { await putFile(last.id, f); if (r.bad && r.bad.length) { last.bad = r.bad; await saveMeta(); S3.toast("Added: " + r.title + ". " + r.bad.length + " page(s) look broken. Open the page view and tap Read page from image.", "error"); } else S3.toast("Added: " + r.title); }
        else S3.toast("Added: " + r.title);
      } catch (e) {
        if (e && e.noText && window.SROcr) { setHint(st.words.length ? "" : EMPTY); if (e.isPdf || (e.images && e.images.length)) { window.SROcr.offer(e.images && e.images.length ? e.images : f); S3.toast("No text layer found, so this is a scan. OCR is ready: tap Start in the OCR card.", "error"); } else { S3.toast(f.name + ": no readable text found (" + (e.kind || "?") + ", " + (e.size || 0) + " bytes). Try another copy of the file, or paste the text.", "error"); } continue; } S3.toast(f.name + ": " + (e && e.message || e), "error"); }
    }
    if (!last) setHint(st.words.length ? "" : EMPTY);
  }

  // ---------- bookmarks, highlights, notes ----------
  function pageOf(i) { return st.pages.length ? pageLabel() + " " + (pageIndex(i) + 1) : ""; }
  function addBookmark() {
    if (!st.doc || !tk.n) return;
    var i = Math.max(0, tk.on); st.doc.bm = st.doc.bm || [];
    st.doc.bm.push({ i: i, t: snippet(i, 8), ts: Date.now() }); saveMeta().then(function () { S3.toast("Bookmark saved · " + pageOf(i)); });
  }
  function renderMarks() {
    var box = $("#marks"); box.innerHTML = "";
    var d = st.doc; if (!d) { box.appendChild(S3.h("div", { "class": "sr-empty", text: "Open a book first." })); return; }
    var items = [];
    (d.bm || []).forEach(function (b, k) { items.push({ kind: "bm", icon: "🔖", i: b.i, t: b.t, k: k }); });
    (d.hl || []).forEach(function (h, k) { items.push({ kind: "hl", icon: "🖍", i: h.a, t: st.orig.slice(h.a, h.b + 1).join(" "), k: k }); });
    (d.notes || []).forEach(function (h, k) { items.push({ kind: "notes", icon: "📝", i: h.a, t: h.t, k: k }); });
    items.sort(function (a, b) { return a.i - b.i; });
    if (!items.length) { box.appendChild(S3.h("div", { "class": "sr-empty", text: "No bookmarks, highlights or notes yet." })); return; }
    items.forEach(function (it) {
      var del = S3.h("button", { "class": "btn ghost small", text: "✕", "aria-label": "Delete" });
      del.addEventListener("click", function (e) { e.stopPropagation(); d[it.kind].splice(it.k, 1); saveMeta(); });
      var row = S3.h("div", { "class": "sr-item", role: "button", tabindex: "0" }, [S3.h("div", {}, [it.icon]),
        S3.h("div", { "class": "t", dir: "auto" }, [it.t.length > 160 ? it.t.slice(0, 160) + "…" : it.t, S3.h("span", { text: pageOf(it.i) + " · word " + (it.i + 1) })]), del]);
      row.addEventListener("click", function () { seekWord(it.i); savePosSoon(); window.scrollTo({ top: 0, behavior: "smooth" }); });
      box.appendChild(row);
    });
  }
  function notesText() {
    var d = st.doc; if (!d) return "";
    var L = [d.title, ""];
    function sec(name, arr, f) { if (arr && arr.length) { L.push(name); arr.forEach(function (x) { L.push("- " + f(x)); }); L.push(""); } }
    sec("Bookmarks", d.bm, function (b) { return pageOf(b.i) + ": " + b.t; });
    sec("Highlights", d.hl, function (h) { return pageOf(h.a) + ": " + st.orig.slice(h.a, h.b + 1).join(" "); });
    sec("Saved notes", d.notes, function (h) { return pageOf(h.a) + ": " + h.t; });
    return L.join("\n").trim() + "\n";
  }
  function shareFile(name, blob, text) {
    var f = new File([blob], name, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f], title: name }).catch(function () {});
    S3.download(blob, name); return Promise.resolve();
  }
  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(function () { S3.toast("Copied ✓"); }).catch(function () { fallbackCopy(t); });
    fallbackCopy(t); return Promise.resolve();
  }
  function fallbackCopy(t) {
    var ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); S3.toast("Copied ✓"); } catch (e) { S3.toast("Copy failed", "error"); } ta.remove();
  }

  // ---------- book view: whole page + moving ruler + the ticker strip, kept in sync ----------
  var pv = $("#pv"), pvBody = $("#pv-body"), pvPage = 0, pvFrom = -1, pvMode = "text", pvHome = null, pvLines = [], pvLineOf = [], pvLn = -1, pvBand = null, pvR0 = 0, calmT = 0;
  function pvRange(p) { return [st.pages[p] || 0, p + 1 < st.pages.length ? st.pages[p + 1] : st.orig.length]; }
  function pvIsPdf() { return !!(st.doc && st.doc.type === "PDF"); }
  function pvRender() {
    var r = pvRange(pvPage), d = st.doc, i; pvR0 = r[0]; pvFrom = -1; pvLn = -1;
    var pch = chapterAt(Math.max(0, pvR0)); $("#pv-title").textContent = (pageLabel() + " " + (pvPage + 1) + " / " + st.pages.length) + (pch ? " · " + pch.t : (d ? " · " + d.title : ""));
    var bad = d && d.bad && d.bad.indexOf(pvPage) >= 0, bn = $("#pv-banner");
    bn.hidden = !bad; bn.textContent = bad ? "This page has broken letters. Tap Read page from image · هذه الصفحة بها حروف مشوهة، اضغط قراءة من الصورة" : "";
    $("#pv-ocr").hidden = !pvIsPdf(); $("#pv-mode").hidden = !pvIsPdf();
    $("#pv-body").hidden = pvMode === "img"; $("#pv-page").hidden = pvMode !== "img";
    if (pvMode === "img") { if (window.SRAnnot) window.SRAnnot.show(pvPage); return; }
    pvBody.innerHTML = ""; pvBody.scrollTop = 0;
    var rtl = tk.rtl; pvBody.setAttribute("dir", rtl ? "rtl" : "ltr");
    pvBand = document.createElement("div"); pvBand.className = "pv-band"; pvBody.appendChild(pvBand);
    var hl = {}; ((d && d.hl) || []).forEach(function (h) { for (var k = h.a; k <= h.b; k++) hl[k] = 1; });
    var frag = document.createDocumentFragment(), cur = Math.max(0, tk.on);
    for (i = r[0]; i < r[1]; i++) {
      var sp = document.createElement("span"); sp.className = "pw" + (hl[i] ? " hl" : ""); sp.dataset.i = i; sp.textContent = st.words[i];
      frag.appendChild(sp); frag.appendChild(document.createTextNode(" "));
    }
    pvBody.appendChild(frag);
    // line of every word (one layout pass)
    var sps = pvBody.querySelectorAll(".pw"), top = -1, ln = -1; pvLines = []; pvLineOf = [];
    for (i = 0; i < sps.length; i++) {
      var t = sps[i].offsetTop; if (Math.abs(t - top) > 6) { ln++; top = t; pvLines.push({ top: t, h: sps[i].offsetHeight, els: [] }); }
      pvLines[ln].els.push(sps[i]); pvLineOf.push(ln);
    }
    pvSync(cur, true);
  }
  var pvTw = 0;
  function pvScrollTo(y, instant) {
    cancelAnimationFrame(pvTw); var y0 = pvBody.scrollTop, dy = y - y0;
    if (instant || Math.abs(dy) < 2) { pvBody.scrollTop = y; return; }
    var dur = Math.min(700, Math.max(280, Math.abs(dy) * 4)), t0 = performance.now();
    (function step(t) { var k = Math.min(1, (t - t0) / dur); k = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; pvBody.scrollTop = y0 + dy * k; if (k < 1) pvTw = requestAnimationFrame(step); })(t0);
  }
  function pvSync(i, force) {
    if (!pv.classList.contains("open")) return;
    var r = pvRange(pvPage);
    if (i < r[0] || i >= r[1]) { if (pvMode === "img") return; pvPage = pageIndex(i); pvRender(); return; }
    if (pvMode !== "text" || !pvLines.length) return;
    var k = i - pvR0, ln = pvLineOf[k], old = pvBody.querySelector(".pw.cur");
    if (old) old.classList.remove("cur");
    var el = pvLines[ln] && pvLines[ln].els[0]; var me = pvBody.children[1 + k * 2 - 0]; // band is child 0, then span,text pairs
    me = pvBody.querySelectorAll(".pw")[k]; if (me) me.classList.add("cur");
    if (ln === pvLn && !force) return;
    if (pvLn >= 0 && pvLines[pvLn]) pvLines[pvLn].els.forEach(function (e) { e.classList.remove("ln"); });
    pvLn = ln; var L = pvLines[ln]; if (!L) return;
    L.els.forEach(function (e) { e.classList.add("ln"); });
    pvBand.style.top = (L.top - 2) + "px"; pvBand.style.height = (L.h + 4) + "px";
    var want = L.top - pvBody.clientHeight * 0.4;
    pvScrollTo(Math.max(0, want), !!force);
  }
  function calmReset() {
    clearTimeout(calmT); pv.classList.remove("calm");
    if (st.calm && pvMode === "text" && pv.classList.contains("open")) calmT = setTimeout(function () { if (pv.classList.contains("open") && !pvSheetOpen()) pv.classList.add("calm"); }, 4500);
  }
  function pvSheetOpen() { return !$("#pv-sheet").hidden; }
  function pvOpen() {
    if (!tk.n) return; stopSpeak();
    if (!pvHome) { pvHome = document.createComment("stage"); stage.parentNode.insertBefore(pvHome, stage); }
    $("#pv-stagehost").appendChild(stage);
    pvPage = pageIndex(Math.max(0, tk.on)); pv.classList.add("open"); pvMode = "text"; $("#pv-mode").textContent = "🖼 Original page · الصفحة الأصلية";
    pvRender(); rebuildHere(); calmReset(); setPlayUi();
  }
  function pvClose() {
    pv.classList.remove("open", "calm"); clearTimeout(calmT);
    if (pvHome && pvHome.parentNode) pvHome.parentNode.insertBefore(stage, pvHome.nextSibling);
    rebuildHere();
  }
  function pvSelection() {   // word indices touched by the selection, or null
    var sel = window.getSelection(); if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
    var r = sel.getRangeAt(0), lo = 1e12, hi = -1;
    $$(".pw", pvBody).forEach(function (sp) { if (r.intersectsNode(sp)) { var i = +sp.dataset.i; if (i < lo) lo = i; if (i > hi) hi = i; } });
    return hi < 0 ? null : [lo, hi];
  }
  ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"].forEach(function (ev) { pv.addEventListener(ev, function () { if (!pv.classList.contains("calm")) calmReset(); }, { passive: true }); });
  pvBody.addEventListener("click", function (e) {
    if (pv.classList.contains("calm")) {   // calm mode: a tap in the middle brings the buttons back
      var r = pvBody.getBoundingClientRect(), y = (e.clientY - r.top) / r.height;
      if (y > 0.25 && y < 0.75) { calmReset(); return; }
    }
    var sp = e.target.closest && e.target.closest(".pw"); if (!sp) return;
    var s = window.getSelection(); if (s && !s.isCollapsed) return;
    $$(".pw.sel", pvBody).forEach(function (x) { x.classList.remove("sel"); }); sp.classList.add("sel"); pvFrom = +sp.dataset.i;
  });
  $("#pv-page").addEventListener("click", function () { if (pv.classList.contains("calm")) calmReset(); });
  function pvTarget() { var s = pvSelection(); if (s) return s; return pvFrom >= 0 ? [pvFrom, pvFrom] : null; }
  $("#pv-close").addEventListener("click", pvClose);
  $("#pv-prev").addEventListener("click", function () { if (pvPage > 0) { pvPage--; pvRender(); var r = pvRange(pvPage); if (!st.playing) seekWord(r[0]); } });
  $("#pv-next").addEventListener("click", function () { if (pvPage + 1 < st.pages.length) { pvPage++; pvRender(); var r = pvRange(pvPage); if (!st.playing) seekWord(r[0]); else seekWord(r[0]); } });
  $("#pv-from").addEventListener("click", function () {
    var t = pvTarget(), i = t ? t[0] : pvRange(pvPage)[0];
    seekWord(i); savePosSoon(); play();
  });
  $("#pv-ruler").addEventListener("click", function () { var on = !pvBody.classList.contains("ruler"); pvBody.classList.toggle("ruler", on); this.setAttribute("aria-pressed", on); });
  $("#pv-hl").addEventListener("click", function () {
    var s = pvSelection(); if (!s || !st.doc) { S3.toast("Select some text first", "error"); return; }
    st.doc.hl = st.doc.hl || []; st.doc.hl.push({ a: s[0], b: s[1] }); window.getSelection().removeAllRanges();
    saveMeta().then(function () { var keep = pvBody.scrollTop; pvRender(); pvBody.scrollTop = keep; S3.toast("Highlighted ✓"); });
  });
  $("#pv-unhl").addEventListener("click", function () {
    var t = pvTarget(); if (!t || !st.doc) { S3.toast("Select the highlighted text first", "error"); return; }
    st.doc.hl = (st.doc.hl || []).filter(function (h) { return h.b < t[0] || h.a > t[1]; });
    window.getSelection().removeAllRanges();
    saveMeta().then(function () { var keep = pvBody.scrollTop; pvRender(); pvBody.scrollTop = keep; });
  });
  $("#pv-copy").addEventListener("click", function () {
    var s = pvSelection(), r = pvRange(pvPage);
    copyText(s ? st.orig.slice(s[0], s[1] + 1).join(" ") : st.orig.slice(r[0], r[1]).join(" "));
  });
  $("#pv-save").addEventListener("click", function () {
    var s = pvSelection(); if (!s || !st.doc) { S3.toast("Select some text first", "error"); return; }
    st.doc.notes = st.doc.notes || []; st.doc.notes.push({ a: s[0], b: s[1], t: st.orig.slice(s[0], s[1] + 1).join(" "), ts: Date.now() });
    window.getSelection().removeAllRanges(); saveMeta().then(function () { S3.toast("Saved to notes ✓"); });
  });
  $("#pv-mode").addEventListener("click", function () {
    pvMode = pvMode === "text" ? "img" : "text";
    this.textContent = pvMode === "img" ? "📝 Text · النص" : "🖼 Original page · الصفحة الأصلية";
    $("#pv-ttools").hidden = pvMode === "img"; $("#pv-atools").hidden = pvMode !== "img"; calmReset(); pvRender();
  });
  // mini controls inside the book view
  $("#pv-play").addEventListener("click", toggle);
  $("#pv-bk").addEventListener("click", function () { jumpList(st.starts, -1); });
  $("#pv-fw").addEventListener("click", function () { jumpList(st.starts, 1); });

  // ---------- search ----------
  function search(q) {
    var box = $("#q-res"); box.innerHTML = "";
    q = norm(q.trim()); if (!q || !tk.n) return;
    var qs = q.split(/\s+/), nw = st.orig.map(norm), out = [];
    for (var i = 0; i < nw.length && out.length < 200; i++) {
      if (nw[i].indexOf(qs[0]) < 0) continue;
      var ok = true; for (var k = 1; k < qs.length; k++) if (i + k >= nw.length || nw[i + k].indexOf(qs[k]) < 0) { ok = false; break; }
      if (ok) out.push(i);
    }
    if (!out.length) { box.appendChild(S3.h("div", { "class": "sr-empty", text: "No results." })); return; }
    box.appendChild(S3.h("div", { "class": "sr-empty", text: out.length + (out.length === 200 ? "+" : "") + " results" }));
    out.forEach(function (i) {
      var row = S3.h("div", { "class": "sr-item", role: "button", tabindex: "0" }, [S3.h("div", { "class": "t", dir: "auto" }, [st.orig.slice(Math.max(0, i - 5), i + 10).join(" "), S3.h("span", { text: pageOf(i) + " · word " + (i + 1) })])]);
      row.addEventListener("click", function () { seekWord(i); savePosSoon(); window.scrollTo({ top: 0, behavior: "smooth" }); });
      box.appendChild(row);
    });
  }

  // ---------- text to speech ----------
  var speaking = false, voices = [], sleepT = 0;
  function pronMap() {
    var m = {}; String(st.pron || "").split("\n").forEach(function (l) { var k = l.indexOf("="); if (k > 0) { var a = norm(l.slice(0, k).trim().replace(/[^\p{L}\p{N}]/gu, "")), b = l.slice(k + 1).trim(); if (a && b) m[a] = b; } });
    return m;
  }
  function spoken(w, pm) {
    var key = norm(w.replace(/[^\p{L}\p{N}]/gu, "")), r = pm[key]; if (!r) return w;
    var tail = (w.match(/[^\p{L}\p{N}]+$/u) || [""])[0]; return r + tail;
  }
  function loadVoices() {
    if (!window.speechSynthesis) return;
    voices = speechSynthesis.getVoices();
    var sel = $("#voice"), cur = st.voice; sel.innerHTML = '<option value="">Auto (by text language)</option>';
    voices.forEach(function (v) { var o = document.createElement("option"); o.value = v.voiceURI; o.textContent = v.name + " (" + v.lang + ")"; sel.appendChild(o); });
    sel.value = cur;
  }
  function textLang() {
    if (st.x.vlang) return st.x.vlang;
    if (tk.rtl) return "ar";
    var s = st.orig.slice(Math.max(0, tk.on), Math.max(0, tk.on) + 300).join(" ").toLowerCase();
    return /[æøå]|(^|\s)(og|ikke|det|jeg|som|på|er|av|til)(\s|$)/.test(s) ? "nb" : "en";
  }
  function pickVoice(lang) {
    var chosen = voices.filter(function (v) { return v.voiceURI === st.voice; })[0]; if (chosen) return chosen;
    var pre = lang === "nb" ? ["nb", "no", "nn"] : [lang];
    return voices.filter(function (v) { return pre.some(function (p) { return v.lang.toLowerCase().replace("_", "-").indexOf(p) === 0; }); })[0] || null;
  }
  function speakFrom(i) {
    if (!speaking || i >= st.orig.length) { stopSpeak(); return; }
    var j = i, offs = [], text = "", pm = pronMap();
    while (j < st.orig.length && j - i < 60) { offs.push(text.length); text += spoken(st.orig[j], pm) + " "; if (SENT_END.test(st.orig[j])) { j++; break; } j++; }
    var u = new SpeechSynthesisUtterance(text), lang = textLang(), v = pickVoice(lang);
    u.lang = v ? v.lang : (lang === "nb" ? "nb-NO" : lang === "ar" ? "ar-SA" : "en-US"); if (v) u.voice = v; u.rate = +st.vrate || 1;
    u.onboundary = function (e) {
      if (!speaking) return; var k = 0; while (k + 1 < offs.length && offs[k + 1] <= e.charIndex) k++;
      seekWord(i + k);
    };
    u.onend = function () { if (speaking) { savePosSoon(); speakFrom(j); } };
    u.onerror = function () { stopSpeak(); };
    speechSynthesis.speak(u);
  }
  function startSpeak() {
    if (!window.speechSynthesis) { S3.toast("This browser has no text to speech", "error"); return; }
    if (!tk.n) return; loadVoices(); pause();
    var lang = textLang(), v = pickVoice(lang);
    if (!v) S3.toast("No " + (lang === "nb" ? "Norwegian" : lang === "ar" ? "Arabic" : "English") + " voice found on this device. Install one in the phone's speech settings.", "error");
    speaking = true; $("#tts").textContent = "⏹ Stop · إيقاف"; $("#tts-state").textContent = v ? "Listening: " + v.name : "Listening (default voice)";
    wakeOn(); speechSynthesis.cancel(); speakFrom(Math.max(0, tk.on));
    if ("mediaSession" in navigator) { try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: st.doc ? st.doc.title : "Reader" });
      navigator.mediaSession.setActionHandler("pause", stopSpeak); navigator.mediaSession.setActionHandler("play", startSpeak);
      navigator.mediaSession.setActionHandler("nexttrack", function () { jumpList(st.starts, 1); if (speaking) { speechSynthesis.cancel(); } });
    } catch (e) {} }
  }
  function stopSpeak() {
    if (!speaking) return; speaking = false; if (window.speechSynthesis) speechSynthesis.cancel();
    $("#tts").textContent = "🔊 Listen · استماع"; $("#tts-state").textContent = ""; savePos(); wakeOff();
  }

  // ---------- backup ----------
  async function backup() {
    var docs = await getAll(), texts = await getAllTexts();
    var data = { app: "speedreader", v: 2, date: new Date().toISOString(), settings: S3.store(KEY) || {}, stats: S3.store(STATS) || {}, docs: docs, texts: texts };
    var blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    await shareFile("speedreader-backup-" + today() + ".json", blob);
  }
  async function restore(file) {
    try {
      var data = JSON.parse(await file.text());
      if (data.app !== "speedreader") throw new Error("Not a Speed Reader backup");
      for (var i = 0; i < data.docs.length; i++) { var m = data.docs[i], t = data.texts.filter(function (x) { return x.id === m.id; })[0]; if (t) await putDoc(m, t.text); }
      if (data.stats && data.stats.days) { var cur = S3.store(STATS) || { days: {} }; Object.keys(data.stats.days).forEach(function (k) { if (!cur.days[k]) cur.days[k] = data.stats.days[k]; }); S3.store(STATS, cur); }
      S3.toast("Restored " + data.docs.length + " items"); renderLib(); renderStats();
    } catch (e) { S3.toast("Restore failed: " + (e && e.message || e), "error"); }
  }

  // ---------- shared files (phone share button) ----------
  async function takeShared() {
    if (!/[?&]shared=/.test(location.search) || !window.caches) return;
    try {
      var c = await caches.open("sr-shared"), reqs = await c.keys(), files = [];
      for (var i = 0; i < reqs.length; i++) {
        var res = await c.match(reqs[i]), blob = await res.blob(), name = decodeURIComponent(reqs[i].url.split("/").pop());
        if (name === "shared-text") { var tx = await blob.text(); if (tx.trim()) await addDoc(tx.split(/\s+/).slice(0, 6).join(" ") + "…", tx, "TXT"); }
        else files.push(new File([blob], name, { type: blob.type }));
        await c.delete(reqs[i]);
      }
      history.replaceState(null, "", location.pathname);
      if (files.length) await importFiles(files);
    } catch (e) { S3.toast("Could not read the shared file", "error"); }
  }

  // ---------- wiring ----------
  $("#play").addEventListener("click", toggle);
  stage.addEventListener("click", toggle);
  $("#back").addEventListener("click", function () { jumpList(st.starts, -1); });
  $("#fwd").addEventListener("click", function () { jumpList(st.starts, 1); });
  $("#back-p").addEventListener("click", function () { jumpList(paraList(), -1); });
  $("#fwd-p").addEventListener("click", function () { jumpList(paraList(), 1); });
  $("#restart").addEventListener("click", function () { tk.s = 0; tk.v = 0; update(); savePosSoon(); });
  $("#bm-add").addEventListener("click", addBookmark);
  $("#pv-open").addEventListener("click", pvOpen);
  $("#calm").addEventListener("change", function () { st.calm = this.checked; st.x.calmSet = true; saveSettings(); calmReset(); });
  $("#pron").addEventListener("input", function () { st.pron = this.value; saveSettings(); });
  $("#sleep").addEventListener("change", function () {
    clearTimeout(sleepT); var m = +this.value; if (!m) { S3.toast("Sleep timer off"); return; }
    sleepT = setTimeout(function () { pause(); stopSpeak(); $("#sleep").value = "0"; S3.toast("Sleep timer: stopped. Good night."); }, m * 60000); S3.toast("Sleep timer: stops in " + m + " min");
  });
  $("#tts").addEventListener("click", function () { speaking ? stopSpeak() : startSpeak(); });
  $("#wpm").addEventListener("input", function () { setWpm(+this.value); });
  function holdStep(btn, dir) {
    var t1 = 0, t2 = 0;
    function stop() { clearTimeout(t1); clearInterval(t2); }
    btn.addEventListener("pointerdown", function (e) { e.preventDefault(); setWpm(st.wpm + dir * 5); t1 = setTimeout(function () { t2 = setInterval(function () { setWpm(st.wpm + dir * 5); }, 90); }, 450); });
    ["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { btn.addEventListener(ev, stop); });
    btn.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); setWpm(st.wpm + dir * 5); } });
  }
  holdStep($("#slower"), -1); holdStep($("#faster"), 1); holdStep($("#pv-slower"), -1); holdStep($("#pv-faster"), 1);
  function fontThen(fn) {
    var f = "700 " + st.size + "px " + (st.font ? st.font : "sans-serif");
    if (document.fonts && document.fonts.load) document.fonts.load(f, "مرحبا abc").then(fn, fn); else fn();
  }
  function rebuildHere() { var at = Math.max(0, tk.on); fontThen(function () { build(at); }); }
  $("#size").addEventListener("input", function () { st.size = +this.value; $("#size-v").textContent = st.size; rebuildHere(); saveSettings(); });
  $("#font").addEventListener("change", function () { st.font = this.value; rebuildHere(); saveSettings(); });
  $("#marker-on").addEventListener("change", function () { st.marker = this.checked; stage.classList.toggle("marker", st.marker); if (tk.els[tk.on]) tk.els[tk.on].classList.toggle("on", st.marker); saveSettings(); });
  $("#rev").addEventListener("change", function () { st.rev = this.checked; rebuildHere(); saveSettings(); });
  $("#tashkeel").addEventListener("change", function () { st.tashkeel = this.checked; prepWords(); rebuildHere(); saveSettings(); });
  $("#slow").addEventListener("change", function () { st.slow = this.checked; saveSettings(); });
  $("#awake").addEventListener("change", function () { st.awake = this.checked; if (!st.awake) wakeOff(); else if (st.playing) wakeOn(); saveSettings(); });
  $("#voice").addEventListener("change", function () { st.voice = this.value; saveSettings(); });
  $("#vrate").addEventListener("change", function () { st.vrate = this.value; saveSettings(); });
  var root = document.documentElement;
  function syncNight() { $("#night").checked = root.getAttribute("data-theme") === "dark"; }
  $("#night").addEventListener("change", function () { if ((root.getAttribute("data-theme") === "dark") !== this.checked) { var b = document.querySelector("[data-theme-toggle]"); if (b) b.click(); } });
  new MutationObserver(syncNight).observe(root, { attributes: true, attributeFilter: ["data-theme"] }); syncNight();
  (function () {   // drag the progress bar to scrub
    var bar = $("#bar"), down = false;
    function at(e) { var r = bar.getBoundingClientRect(), f = clamp((e.clientX - r.left) / r.width, 0, 1); seekWord(Math.floor(f * tk.n)); }
    bar.addEventListener("pointerdown", function (e) { down = true; bar.setPointerCapture(e.pointerId); at(e); });
    bar.addEventListener("pointermove", function (e) { if (down) at(e); });
    bar.addEventListener("pointerup", function () { down = false; savePosSoon(); });
    bar.addEventListener("pointercancel", function () { down = false; });
    bar.addEventListener("keydown", function (e) { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.stopPropagation(); seekWord(Math.max(0, tk.on) + (e.key === "ArrowRight" ? 1 : -1) * Math.max(1, Math.round(tk.n / 100))); savePosSoon(); } });
  })();
  $("#files").addEventListener("change", function (e) { var fl = Array.prototype.slice.call(e.target.files); e.target.value = ""; if (fl.length) importFiles(fl); });
  $("#restore").addEventListener("change", function (e) { var f = e.target.files[0]; e.target.value = ""; if (f) restore(f); });
  $("#backup").addEventListener("click", backup);
  $("#q-go").addEventListener("click", function () { search($("#q").value); });
  $("#q").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); search(this.value); } });
  $("#notes-export").addEventListener("click", function () { var t = notesText(); if (!t.trim() || !st.doc) return; shareFile((st.doc.title || "notes").replace(/[^\p{L}\p{N}]+/gu, "-") + "-notes.txt", new Blob([t], { type: "text/plain" })); });
  $("#notes-copy").addEventListener("click", function () { copyText(notesText()); });
  $("#addtext").addEventListener("click", function () {
    var t = $("#text").value.trim(); if (!t) { S3.toast("Paste some text first", "error"); return; }
    addDoc(t.split(/\s+/).slice(0, 6).join(" ") + "…", t, "TXT").then(function () { $("#text").value = ""; window.scrollTo({ top: 0, behavior: "smooth" }); });
  });
  $("#clip").addEventListener("click", function () {
    if (!navigator.clipboard || !navigator.clipboard.readText) { S3.toast("Your browser does not allow reading the clipboard. Paste into the box instead.", "error"); return; }
    navigator.clipboard.readText().then(function (t) {
      t = (t || "").trim(); if (!t) { S3.toast("The clipboard is empty", "error"); return; }
      return addDoc(t.split(/\s+/).slice(0, 6).join(" ") + "…", t, "TXT");
    }).catch(function () { S3.toast("Clipboard access was blocked. Paste into the box instead.", "error"); });
  });
  $("#s-ar").addEventListener("click", function () { addDoc("نص تجريبي", SAMPLE_AR, "TXT"); });
  $("#s-en").addEventListener("click", function () { addDoc("English sample", SAMPLE_EN, "TXT"); });
  document.addEventListener("keydown", function (e) {
    var t = e.target, typing = t && (t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.tagName === "INPUT" && t.type !== "range" && t.type !== "checkbox");
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (pv.classList.contains("open") && e.key === "Escape") { pvClose(); return; }
    if (e.key === " " && !(t && t.tagName === "BUTTON" && t !== $("#play"))) { e.preventDefault(); if (t !== $("#play")) toggle(); }
    else if (e.key === "ArrowLeft" && t.type !== "range") { e.preventDefault(); jumpList(st.starts, -1); }
    else if (e.key === "ArrowRight" && t.type !== "range") { e.preventDefault(); jumpList(st.starts, 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setWpm(st.wpm + 5); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setWpm(st.wpm - 5); }
    else if (e.key === "Home") { e.preventDefault(); $("#restart").click(); }
  });
  window.addEventListener("resize", S3.debounce(function () { if (tk.n) { var at = Math.max(0, tk.on); build(at); } }, 150));
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { if (st.playing) pause(); else { savePos(); } flushStats(); }
    else if (st.playing) wakeOn();
  });
  window.addEventListener("pagehide", function () { savePos(); flushStats(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (tk.n && !st.playing) rebuildHere(); });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  if (window.speechSynthesis) { loadVoices(); speechSynthesis.addEventListener && speechSynthesis.addEventListener("voiceschanged", loadVoices); }

  window.SRApp = { getAll: getAll, getText: getText, openDoc: openDoc, statsKey: STATS, look: look, rebuild: function () { rebuildHere(); }, seek: seekWord, play: play, pause: pause, toggle: toggle, save: saveSettings, stage: stage, pageIndex: pageIndex, pageLabel: pageLabel, setWpm: setWpm, renderStats: renderStats, chapterAt: chapterAt, savePosSoon: savePosSoon, st: st, tk: tk, getFile: getFile, putFile: putFile, putDoc: putDoc, saveMeta: saveMeta, addDoc: addDoc, copyText: copyText, pvRender: pvRender, pvRange: pvRange, getPage: function () { return pvPage; }, setPage: function (p) { pvPage = p; }, openText: openText, tokenize: tokenize, prepWords: prepWords, reopen: function () { return st.doc ? openDoc(st.doc.id) : null; }, calmReset: calmReset, getMode: function () { return pvMode; } };
  // ---------- start ----------
  $("#size").min = 16; $("#size").max = 220; $("#size").value = st.size; $("#size-v").textContent = st.size; $("#marker-on").checked = st.marker; $("#rev").checked = st.rev;
  $("#tashkeel").checked = st.tashkeel; $("#slow").checked = st.slow; $("#awake").checked = st.awake; $("#font").value = st.font; $("#vrate").value = st.vrate; $("#calm").checked = st.calm; $("#pron").value = st.pron;
  stage.classList.toggle("marker", st.marker); look(); setWpm(st.wpm); setPlayUi(); renderStats();
  getAll().then(function (docs) {
    var cur = docs.filter(function (d) { return d.id === sv.doc; })[0] || docs.sort(function (a, b) { return (b.opened || 0) - (a.opened || 0); })[0];
    if (cur) return openDoc(cur.id);
    return addDoc("نص تجريبي", SAMPLE_AR, "TXT");
  }).then(takeShared).catch(function () { openText(SAMPLE_AR, null); renderLib(); });
})();
