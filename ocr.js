/* OCR (Tesseract, bundled, offline) for scanned books and for "read this page from the image". Arabic is experimental. */
(function () {
  "use strict";
  var $ = S3.$, A = function () { return window.SRApp; };
  var base = new URL("./", location.href).href;
  var worker = null, workerLang = "", cancelled = false, pending = null;

  // ---- render helpers shared with annot.js ----
  window.SRPdf = {
    render: async function (pdfDoc, n, targetW, canvas) {
      var pg = await pdfDoc.getPage(n), v0 = pg.getViewport({ scale: 1 }), sc = targetW / v0.width, v = pg.getViewport({ scale: sc });
      canvas = canvas || document.createElement("canvas"); canvas.width = Math.round(v.width); canvas.height = Math.round(v.height);
      var c = canvas.getContext("2d"); c.fillStyle = "#fff"; c.fillRect(0, 0, canvas.width, canvas.height);
      await pg.render({ canvasContext: c, viewport: v }).promise; return canvas;
    }
  };
  async function imageCanvas(file) {
    var bmp = await createImageBitmap(file), sc = Math.min(2.2, 2200 / Math.max(bmp.width, 1)), cv = document.createElement("canvas");
    sc = Math.max(sc, Math.min(1, 1400 / bmp.width)); cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
    var c = cv.getContext("2d"); c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(bmp, 0, 0, cv.width, cv.height); return cv;
  }
  async function getWorker(lang, onProg) {
    if (worker && workerLang === lang) return worker;
    if (worker) { await worker.terminate(); worker = null; }
    worker = await Tesseract.createWorker(lang.split("+"), 1, {
      workerPath: base + "lib/tess/worker.min.js", corePath: base + "lib/tess/", langPath: base + "lang/", gzip: false, workerBlobURL: false, cacheMethod: "none",
      logger: function (m) { if (onProg && m.status === "recognizing text") onProg(m.progress); }
    });
    workerLang = lang; return worker;
  }
  async function recognize(canvas, lang, onProg) {
    var w = await getWorker(lang, onProg), r = await w.recognize(canvas);
    return (r.data.text || "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  window.SROcrCore = { recognize: recognize, imageCanvas: imageCanvas };

  // ---- OCR card for scanned books ----
  var form = $("#ocr-form"), prog = $("#ocr-prog"), result = "";
  function setProg(t) { prog.textContent = t; }
  async function setFile(files) {
    pending = { files: files, pdf: null, n: 0 };
    var f = files[0], isPdf = /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name);
    try {
      if (isPdf) { pending.pdf = await SRImport.loadPdf(await f.arrayBuffer()); pending.n = pending.pdf.numPages; }
      else pending.n = files.length;
    } catch (e) { S3.toast("Could not open the file: " + (e && e.message || e), "error"); return; }
    $("#ocr-name").textContent = (isPdf ? f.name : files.length + " image(s)") + " · " + pending.n + " page(s)";
    $("#ocr-a").value = 1; $("#ocr-b").value = pending.n; $("#ocr-a").max = $("#ocr-b").max = pending.n;
    var ar = !/^(nor|eng)/.test($("#ocr-lang").value); setProg(""); $("#ocr-txt").hidden = true; form.hidden = false; $("#ocr-go").disabled = false;
    $("#ocr-card").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  window.SROcr = { offer: function (f) { return setFile(Array.isArray(f) ? f : [f]); } };
  $("#ocr-file").addEventListener("change", function (e) { var fl = Array.prototype.slice.call(e.target.files); e.target.value = ""; if (fl.length) setFile(fl); });
  $("#ocr-cancel").addEventListener("click", function () { cancelled = true; if (!$("#ocr-go").disabled) form.hidden = true; });
  $("#ocr-go").addEventListener("click", async function () {
    if (!pending) return; cancelled = false; this.disabled = true; $("#ocr-txt").hidden = true;
    var a = Math.max(1, Math.min(pending.n, +$("#ocr-a").value || 1)), b = Math.max(a, Math.min(pending.n, +$("#ocr-b").value || pending.n)), lang = $("#ocr-lang").value, out = [], t0 = Date.now();
    try {
      setProg("Loading the OCR engine …");
      for (var p = a; p <= b && !cancelled; p++) {
        var done = p - a, per = done ? (Date.now() - t0) / done : 0;
        var cv = pending.pdf ? await SRPdf.render(pending.pdf, p, 2000) : await imageCanvas(pending.files[p - 1]);
        var txt = await recognize(cv, lang, function (pr) { setProg("Page " + p + " (" + (done + 1) + " of " + (b - a + 1) + ") · " + Math.round(pr * 100) + "%" + (per ? " · about " + fmtT(per * (b - p + 1 - pr)) + " left" : "")); });
        out.push(txt); cv.width = cv.height = 1;
      }
      if (cancelled && !out.length) { setProg("Cancelled."); this.disabled = false; return; }
      result = out.join("\n\n"); var words = result.split(/\s+/).filter(Boolean).length;
      if (!words) { setProg("No text found. Try another language or a clearer scan."); this.disabled = false; return; }
      var name = (pending.files[0].name || "scan").replace(/\.[^.]+$/, "") + " (OCR)";
      await A().addDoc(name, result, "OCR", out.length > 1 ? out : null);
      setProg((cancelled ? "Stopped early. " : "Done. ") + out.length + " page(s), " + words.toLocaleString() + " words, added to the library. Check the text, Arabic OCR makes mistakes.");
      $("#ocr-txt").hidden = false; window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) { setProg("OCR failed: " + (e && e.message || e)); }
    this.disabled = false;
  });
  function fmtT(ms) { var s = Math.max(1, Math.round(ms / 1000)); return s < 90 ? s + " s" : Math.round(s / 60) + " min"; }
  $("#ocr-txt").addEventListener("click", function () {
    var blob = new Blob([result], { type: "text/plain" }), f = new File([blob], "ocr.txt", { type: "text/plain" });
    if (navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f] }).catch(function () {}); else S3.download(blob, "ocr.txt");
  });
  function ocrState() {
    if (!window.caches) return;
    caches.match("lang/ara.traineddata").then(function (h) { return h && caches.match("lib/tess/tesseract-core-simd-lstm.wasm.js"); }).then(function (h) {
      if (h) { $("#ocr-prep").textContent = "OCR is saved for offline use ✓"; }
    });
  }
  ocrState(); setTimeout(ocrState, 8000); setTimeout(ocrState, 30000);
  $("#ocr-prep").addEventListener("click", async function () {
    this.disabled = true; var self = this, files = ["lib/tess/tesseract.min.js", "lib/tess/worker.min.js", "lib/tess/tesseract-core-simd-lstm.wasm.js", "lib/tess/tesseract-core-lstm.wasm.js", "lang/ara.traineddata", "lang/eng.traineddata", "lang/nor.traineddata"];
    try { for (var i = 0; i < files.length; i++) { self.textContent = "Saving " + (i + 1) + "/" + files.length + " …"; var r = await fetch(files[i]); await r.arrayBuffer(); } self.textContent = "OCR saved for offline use ✓"; }
    catch (e) { self.textContent = "Could not save (offline?)"; self.disabled = false; }
  });

  // ---- "read this page from the image" in the book view ----
  var sheet = $("#pv-sheet");
  function openSheet(title, text, buttons, cv) {
    $("#sh-title").textContent = title; var ta = $("#sh-text"); ta.hidden = !!cv; ta.value = text || ""; $("#sig-cv").hidden = !cv;
    var box = $("#sh-btns"); box.innerHTML = "";
    buttons.forEach(function (b) { var el = S3.h("button", { "class": "btn " + (b.primary ? "primary" : "ghost") + " small", text: b.t }); el.addEventListener("click", b.fn); box.appendChild(el); });
    sheet.hidden = false;
  }
  function closeSheet() { sheet.hidden = true; A().calmReset(); }
  window.SRSheet = { open: openSheet, close: closeSheet };
  $("#pv-ocr").addEventListener("click", async function () {
    var app = A(), d = app.st.doc, page = app.getPage() + 1;
    var blob = await app.getFile(d.id); if (!blob) { S3.toast("The original PDF was not saved for this book. Re-import it.", "error"); return; }
    var lang = app.tk.rtl ? "ara" : "eng";
    openSheet("Reading the page from the image …", "", [{ t: "Cancel", fn: closeSheet }]);
    $("#sh-text").hidden = false; $("#sh-text").value = "Loading …";
    try {
      var pdf = await SRImport.loadPdf(await blob.arrayBuffer()), cv = await SRPdf.render(pdf, page, 2000);
      var txt = await recognize(cv, lang, function (pr) { $("#sh-text").value = "Reading … " + Math.round(pr * 100) + "%"; });
      $("#sh-title").textContent = "Text read from the page image (experimental for Arabic)"; $("#sh-text").value = txt;
      var btns = $("#sh-btns"); btns.innerHTML = "";
      [{ t: "Copy", fn: function () { app.copyText($("#sh-text").value); } },
       { t: "Save as note", fn: function () { var t = $("#sh-text").value.trim(), r = app.pvRange(app.getPage()); d.notes = d.notes || []; d.notes.push({ a: r[0], b: Math.max(r[0], r[1] - 1), t: t, ts: Date.now() }); app.saveMeta().then(function () { S3.toast("Saved to notes ✓"); }); } },
       { t: "Use this text for the page", primary: true, fn: function () { replacePage($("#sh-text").value); } },
       { t: "Close", fn: closeSheet }].forEach(function (b) { var el = S3.h("button", { "class": "btn " + (b.primary ? "primary" : "ghost") + " small", text: b.t }); el.addEventListener("click", b.fn); btns.appendChild(el); });
    } catch (e) { $("#sh-text").value = "Failed: " + (e && e.message || e); }
  });
  async function replacePage(newText) {
    var app = A(), st = app.st, d = st.doc, p = app.getPage(), r = app.pvRange(p), t = app.tokenize(newText).words;
    var starts = st.pages.slice(), pages = [];
    for (var i = 0; i < starts.length; i++) { var rr = app.pvRange(i); pages.push(i === p ? t.join(" ") : st.orig.slice(rr[0], rr[1]).join(" ")); }
    var delta = t.length - (r[1] - r[0]), acc = 0;
    d.pageStarts = pages.map(function (x) { var s0 = acc; acc += x.split(/\s+/).filter(Boolean).length; return s0; });
    function shift(arr, key) { (arr || []).forEach(function (x) { ["a", "b", "i"].forEach(function (k) { if (x[k] != null && x[k] >= r[1]) x[k] += delta; }); }); }
    shift(d.bm); shift(d.hl); shift(d.notes);
    d.hl = (d.hl || []).filter(function (h) { return h.b < r[0] || h.a >= r[0] + t.length; });
    d.bad = (d.bad || []).filter(function (x) { return x !== p; }); d.words += delta; d.pos = r[0];
    var text = pages.join("\n\n"); await app.putDoc(d, text); closeSheet(); app.openText(text, d); app.setPage(p); app.pvRender(); S3.toast("Page text replaced ✓");
  }
})();
