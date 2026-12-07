/* Round 4: per-book settings, continue button, adaptive speed, hard-passage review, saved words,
   weekly report, voice notes, read-aloud language, share image, copy chapter. */
(function () {
  "use strict";
  var A = window.SRApp, st = A.st, x = st.x, $ = function (q) { return document.querySelector(q); };
  if (x.perbook === undefined) x.perbook = true;
  if (x.adapt === undefined) x.adapt = false;
  if (x.vlang === undefined) x.vlang = "";
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // ---------- panel in More ----------
  var card = document.createElement("details"); card.className = "card"; card.id = "r4"; card.style.marginTop = "12px";
  card.innerHTML = '<summary><b>Reading helpers · أدوات القراءة</b></summary><div class="opt-grid" style="margin-top:10px">' +
    '<label class="check"><input type="checkbox" id="r4-perbook"> <span>Remember speed and size for each book <bdi lang="ar" class="sr-sub">إعدادات لكل كتاب</bdi></span></label>' +
    '<label class="check"><input type="checkbox" id="r4-adapt"> <span>Adaptive speed: speeds up slowly while you read, slows down when you go back <bdi lang="ar" class="sr-sub">سرعة تكيفية</bdi></span></label>' +
    '<label class="field">Read-aloud language <bdi lang="ar" class="sr-sub">لغة القراءة بالصوت</bdi><select id="r4-vlang"><option value="">Auto · تلقائي</option><option value="ar">العربية</option><option value="nb">Norsk (norsk bokmål)</option><option value="en">English</option></select></label>' +
    '<div class="field wide"><b>Weekly report · تقرير الأسبوع</b><span class="row" style="gap:8px;margin-top:6px"><button class="btn small" id="r4-week">Show · اعرض</button><button class="btn ghost small" id="r4-week-share">Share / copy · مشاركة</button></span><pre id="r4-week-t" dir="auto" style="white-space:pre-wrap;margin:8px 0 0"></pre></div>' +
    '<div class="field wide"><b>Hard passages from all books · المقاطع الصعبة</b><span class="row" style="gap:8px;margin-top:6px"><button class="btn small" id="r4-hard">Show · اعرض</button></span><div id="r4-hard-l" style="margin-top:8px"></div></div>' +
    '<div class="field wide"><b>Saved words · الكلمات المحفوظة</b><span class="row" style="gap:8px;margin-top:6px"><button class="btn small" id="r4-words">Show · اعرض</button><button class="btn ghost small" id="r4-words-copy">Copy all · نسخ</button></span><div id="r4-words-l" style="margin-top:8px"></div></div>' +
    '<div class="field wide"><b>Voice notes · ملاحظات صوتية</b><span class="row" style="gap:8px;margin-top:6px"><button class="btn small" id="r4-rec">🎙 Record at this spot · سجّل</button><span class="faint" id="r4-rec-s"></span></span><div id="r4-vn-l" style="margin-top:8px"></div></div>' +
    '<div class="field wide"><b>Chapter text · نص الفصل</b><span class="row" style="gap:8px;margin-top:6px"><button class="btn small" id="r4-copych">Copy this chapter · انسخ الفصل</button></span><span class="faint">To get an Arabic summary of a Norwegian chapter, paste it into a translator or an AI app. This app cannot summarise by itself.</span></div>' +
    '</div>';
  var more = $("#more-in"); more.insertBefore(card, more.firstChild);
  $("#r4-perbook").checked = !!x.perbook; $("#r4-adapt").checked = !!x.adapt; $("#r4-vlang").value = x.vlang;
  $("#r4-perbook").addEventListener("change", function () { x.perbook = this.checked; A.save(); });
  $("#r4-adapt").addEventListener("change", function () { x.adapt = this.checked; A.save(); stable = 0; });
  $("#r4-vlang").addEventListener("change", function () { x.vlang = this.value; A.save(); });

  // ---------- per-book speed and size ----------
  var applying = false, lastCfg = "";
  document.addEventListener("sr:doc", function () {
    var d = st.doc; if (!d || !x.perbook || !d.cfg) { lastCfg = d && d.cfg ? JSON.stringify(d.cfg) : ""; return; }
    applying = true;
    if (d.cfg.wpm) A.setWpm(d.cfg.wpm);
    if (d.cfg.size) { var sz = $("#size"); sz.value = d.cfg.size; sz.dispatchEvent(new Event("input", { bubbles: true })); }
    lastCfg = JSON.stringify(d.cfg); setTimeout(function () { applying = false; }, 800);
  });
  setInterval(function () {
    var d = st.doc; if (!d || !x.perbook || applying) return;
    var c = { wpm: st.wpm, size: st.size }, j = JSON.stringify(c);
    if (j !== lastCfg) { lastCfg = j; d.cfg = c; if (A.saveMeta) A.saveMeta(); }
  }, 2000);

  // ---------- big continue button ----------
  var cont = document.createElement("button"); cont.id = "cont"; cont.className = "btn primary big"; cont.type = "button"; cont.style.cssText = "width:100%;margin:0 0 12px;padding:16px;display:none;flex-direction:column;gap:2px";
  var reader = $(".sr-reader"); reader.parentNode.insertBefore(cont, reader);
  function updCont() {
    var d = st.doc, n = A.tk.n, i = Math.max(0, A.tk.on);
    if (!d || !n || st.playing || i < 1) { cont.style.display = "none"; return; }
    var ch = A.chapterAt(i);
    cont.innerHTML = '<span style="font-size:18px">▶ تابع من حيث توقفت · Continue</span><small style="opacity:.85;font-weight:500">' + esc(d.title) + (ch ? " · " + esc(ch.t) : "") + " · " + Math.round(i / n * 100) + "%</small>";
    cont.style.display = "flex";
  }
  cont.addEventListener("click", function () { A.play(); window.scrollTo({ top: 0, behavior: "smooth" }); });
  ["sr:play", "sr:doc", "sr:chapter"].forEach(function (n) { document.addEventListener(n, updCont); }); setInterval(updCont, 2500); setTimeout(updCont, 1500);

  // ---------- adaptive speed ----------
  var stable = 0, base = 0, backs = 0;
  function backed() { backs++; if (x.adapt && st.wpm > 40) A.setWpm(Math.max(40, Math.round(st.wpm * 0.93 / 5) * 5)); stable = 0; }
  ["#back-t", "#back", "#pv-back", "#pv-bk"].forEach(function (q) { var b = $(q); if (b) b.addEventListener("click", backed); });
  setInterval(function () {
    if (!x.adapt) return;
    if (!st.playing) { stable = 0; return; }
    if (!base) base = st.wpm;
    stable++;
    if (stable >= 3) { stable = 0; A.setWpm(Math.min(Math.round(base * 1.6), st.wpm + 10)); }
  }, 20000);
  document.addEventListener("sr:doc", function () { base = 0; stable = 0; });

  // ---------- weekly report ----------
  function report() {
    var s = S3.store(A.statsKey) || { days: {} }, out = [], tw = 0, ts = 0, days = 0, d = new Date();
    for (var k = 0; k < 7; k++) {
      var key = d.toISOString().slice(0, 10), v = s.days[key] || { s: 0, w: 0 };
      out.push(key + "  " + Math.round(v.s / 60) + " min  " + v.w + " words" + (v.s > 20 ? "  " + Math.round(v.w / (v.s / 60)) + " wpm" : ""));
      tw += v.w; ts += v.s; if (v.s > 0) days++; d.setDate(d.getDate() - 1);
    }
    return "تقرير القراءة لآخر ٧ أيام · Reading report, last 7 days\n" + out.join("\n") + "\n---\nTotal: " + Math.round(ts / 60) + " min, " + tw + " words, " + days + "/7 days" + (ts > 60 ? ", average " + Math.round(tw / (ts / 60)) + " wpm" : "");
  }
  $("#r4-week").addEventListener("click", function () { $("#r4-week-t").textContent = report(); });
  $("#r4-week-share").addEventListener("click", function () {
    var t = report(); $("#r4-week-t").textContent = t;
    if (navigator.share) navigator.share({ text: t }).catch(function () {}); else if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { S3.toast("Copied ✓"); });
  });

  // ---------- hard passages across books ----------
  $("#r4-hard").addEventListener("click", async function () {
    var box = $("#r4-hard-l"); box.textContent = "…";
    var docs = await A.getAll(), items = [];
    for (var k = 0; k < docs.length; k++) {
      var d = docs[k]; if (!d.hard || !d.hard.length) continue;
      var tr = await A.getText(d.id), words = A.tokenize((tr && tr.text) || "").words;
      d.hard.forEach(function (i) { items.push({ d: d, i: i, t: words.slice(i, i + 14).join(" ") }); });
    }
    box.innerHTML = items.length ? "" : "No hard passages yet. Tap Hard in the stop box (Study and drill) to mark some.";
    items.forEach(function (it) {
      var row = document.createElement("div"); row.className = "row"; row.style.cssText = "gap:8px;align-items:center;margin:4px 0";
      row.innerHTML = '<span dir="auto" style="flex:1"><b>' + esc(it.d.title) + "</b><br>" + esc(it.t) + " …</span>";
      var b = document.createElement("button"); b.className = "btn small"; b.textContent = "Read · اقرأ";
      b.addEventListener("click", async function () { if (!st.doc || st.doc.id !== it.d.id) await A.openDoc(it.d.id); setTimeout(function () { A.pause(); A.seek(it.i); window.scrollTo({ top: 0, behavior: "smooth" }); A.play(); }, 400); });
      row.appendChild(b); box.appendChild(row);
    });
  });

  // ---------- saved words ----------
  var WK = "sr-words-v1";
  function words() { return S3.store(WK) || []; }
  function saveWords(a) { S3.store(WK, a); }
  var pop = $("#wordpop");
  $("#wp-save").addEventListener("click", function () {
    var w = window.SRPopWord && window.SRPopWord(), t = window.SRPopTarget && window.SRPopTarget(); if (!w) return;
    var i = t ? +t.dataset.i : 0, ctx = st.orig.slice(Math.max(0, i - 4), i + 5).join(" "), a = words();
    if (!a.some(function (e) { return e.w === w; })) a.push({ w: w, c: ctx, b: st.doc ? st.doc.title : "", ts: Date.now() });
    saveWords(a); pop.hidden = true; S3.toast("Saved ✓ (" + a.length + ")");
  });
  $("#wp-tr").addEventListener("click", function () { var w = window.SRPopWord && window.SRPopWord(); if (w) window.open("https://translate.google.com/?sl=no&tl=ar&text=" + encodeURIComponent(w) + "&op=translate", "_blank", "noopener"); pop.hidden = true; });
  function showWords() {
    var box = $("#r4-words-l"), a = words(); box.innerHTML = a.length ? "" : "No saved words yet. In page view, long-press a word and tap Save.";
    a.forEach(function (e, k) {
      var row = document.createElement("div"); row.className = "row"; row.style.cssText = "gap:8px;align-items:center;margin:4px 0";
      row.innerHTML = '<span dir="auto" style="flex:1"><b>' + esc(e.w) + "</b> <span class='faint'>" + esc(e.c) + "</span></span>";
      var l = document.createElement("a"); l.className = "btn ghost small"; l.target = "_blank"; l.rel = "noopener"; l.textContent = "↗"; l.href = "https://translate.google.com/?sl=no&tl=ar&text=" + encodeURIComponent(e.w) + "&op=translate";
      var r = document.createElement("button"); r.className = "btn ghost small"; r.textContent = "✕"; r.addEventListener("click", function () { var b = words(); b.splice(k, 1); saveWords(b); showWords(); });
      row.appendChild(l); row.appendChild(r); box.appendChild(row);
    });
  }
  $("#r4-words").addEventListener("click", showWords);
  $("#r4-words-copy").addEventListener("click", function () { var t = words().map(function (e) { return e.w + "\t" + e.c; }).join("\n"); if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { S3.toast("Copied ✓"); }); });

  // ---------- voice notes ----------
  var rec = null, chunks = [], recAt = 0;
  function showVn() {
    var box = $("#r4-vn-l"); box.innerHTML = ""; var d = st.doc; if (!d || !d.voice || !d.voice.length) return;
    d.voice.forEach(function (v, k) {
      var row = document.createElement("div"); row.className = "row"; row.style.cssText = "gap:8px;align-items:center;margin:4px 0";
      row.innerHTML = '<span style="flex:1" dir="auto">' + esc(st.orig.slice(v.i, v.i + 6).join(" ")) + " … · " + new Date(v.ts).toLocaleString() + "</span>";
      var p = document.createElement("button"); p.className = "btn small"; p.textContent = "▶";
      p.addEventListener("click", async function () { var b = await A.getFile("vn:" + v.id); if (!b) return; var au = new Audio(URL.createObjectURL(b)); au.play(); });
      var g = document.createElement("button"); g.className = "btn ghost small"; g.textContent = "↪ " + "spot"; g.addEventListener("click", function () { A.pause(); A.seek(v.i); window.scrollTo({ top: 0, behavior: "smooth" }); });
      var r = document.createElement("button"); r.className = "btn ghost small"; r.textContent = "✕"; r.addEventListener("click", function () { d.voice.splice(k, 1); A.saveMeta(); showVn(); });
      row.appendChild(p); row.appendChild(g); row.appendChild(r); box.appendChild(row);
    });
  }
  document.addEventListener("sr:doc", showVn);
  $("#r4-rec").addEventListener("click", async function () {
    var s = $("#r4-rec-s");
    if (rec) { rec.stop(); return; }
    if (!st.doc) { S3.toast("Open a book first", "error"); return; }
    if (!navigator.mediaDevices || !window.MediaRecorder) { S3.toast("This browser cannot record audio", "error"); return; }
    try {
      var stream = await navigator.mediaDevices.getUserMedia({ audio: true }); A.pause();
      chunks = []; rec = new MediaRecorder(stream); var at = Math.max(0, A.tk.on), doc = st.doc;
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = async function () {
        stream.getTracks().forEach(function (t) { t.stop(); }); var blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" }); rec = null; $("#r4-rec").textContent = "🎙 Record at this spot · سجّل"; s.textContent = "";
        var id = Math.random().toString(36).slice(2, 10); await A.putFile("vn:" + id, blob); doc.voice = doc.voice || []; doc.voice.push({ id: id, i: at, ts: Date.now() }); await A.saveMeta(); showVn(); S3.toast("Voice note saved ✓");
      };
      rec.start(); $("#r4-rec").textContent = "⏹ Stop · أوقف"; s.textContent = "recording…";
    } catch (e) { S3.toast("Microphone not allowed", "error"); }
  });

  // ---------- copy this chapter ----------
  $("#r4-copych").addEventListener("click", function () {
    var i = Math.max(0, A.tk.on), c = A.chapterAt(i), toc = st.toc || [], a = c ? c.i : 0, b = st.orig.length;
    for (var k = 0; k < toc.length; k++) if (toc[k].i > a) { b = toc[k].i; break; }
    if (!c) { a = st.pages[A.pageIndex(i)] || 0; b = st.pages[A.pageIndex(i) + 1] || st.orig.length; }
    var t = st.orig.slice(a, Math.min(b, a + 6000)).join(" ");
    if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { S3.toast("Copied " + t.split(" ").length + " words ✓"); });
  });

  // ---------- share a passage as an image ----------
  var bar = $("#pv-ttools");
  var sh = document.createElement("button"); sh.className = "btn ghost small"; sh.id = "pv-img"; sh.textContent = "🖼 Share image · صورة"; if (bar) bar.appendChild(sh);
  sh.addEventListener("click", async function () {
    var sel = window.getSelection(), txt = sel && !sel.isCollapsed ? sel.toString().trim() : "";
    if (!txt) { var i = Math.max(0, A.tk.on), s0 = i; for (var k = (st.starts || []).length - 1; k >= 0; k--) if (st.starts[k] <= i) { s0 = st.starts[k]; break; } txt = st.orig.slice(s0, s0 + 45).join(" "); }
    txt = txt.slice(0, 600);
    var W = 1080, H = 1080, cv = document.createElement("canvas"); cv.width = W; cv.height = H; var c = cv.getContext("2d");
    c.fillStyle = "#f4ecd8"; c.fillRect(0, 0, W, H); c.strokeStyle = "#8a4b14"; c.lineWidth = 6; c.strokeRect(40, 40, W - 80, H - 80);
    c.fillStyle = "#3b2a1a"; c.direction = /[\u0600-\u06FF]/.test(txt) ? "rtl" : "ltr"; c.textAlign = c.direction === "rtl" ? "right" : "left";
    var fs = txt.length > 300 ? 40 : txt.length > 150 ? 50 : 62; c.font = "600 " + fs + "px 'Noto Naskh Arabic', Amiri, 'DejaVu Sans', sans-serif";
    var ws = txt.split(/\s+/), lines = [], cur = "", mw = W - 200;
    ws.forEach(function (w) { var t = cur ? cur + " " + w : w; if (c.measureText(t).width > mw && cur) { lines.push(cur); cur = w; } else cur = t; }); if (cur) lines.push(cur);
    var y = Math.max(160, (H - lines.length * fs * 1.7) / 2), xx = c.direction === "rtl" ? W - 100 : 100;
    lines.forEach(function (l) { c.fillText(l, xx, y); y += fs * 1.7; });
    c.font = "500 30px sans-serif"; c.textAlign = "center"; c.direction = "ltr"; c.fillStyle = "#7a6446";
    c.fillText((st.doc ? st.doc.title : "") + "  ·  Arabic Ticker Reader", W / 2, H - 70);
    cv.toBlob(async function (blob) {
      var f = new File([blob], "passage.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e && e.name === "AbortError") return; } }
      var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "passage.png"; document.body.appendChild(a); a.click(); a.remove(); S3.toast("Image saved to downloads ✓");
    }, "image/png");
  });
})();
