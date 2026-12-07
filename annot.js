/* Annotation layer over the original PDF page. The PDF file itself is never changed: drawings are stored next to it. */
(function () {
  "use strict";
  var $ = S3.$, $$ = S3.$$, A = function () { return window.SRApp; };
  var cv = $("#pv-cv"), an = $("#pv-ann"), wrap = $("#pv-wrap"), bar = $("#pv-atools");
  var COLORS = ["#ffeb3b", "#66bb6a", "#42a5f5", "#ef5350", "#212121"], color = COLORS[0], tool = "pan", visible = true, undo = [], pdfDoc = null, pdfFor = null, page = 0, W = 1, H = 1, cur = null;
  var SIGK = "speedreader.sig";

  function shapes() { var d = A().st.doc; d.ann = d.ann || {}; return d.ann[page] || (d.ann[page] = []); }
  function persist() { return A().saveMeta(); }
  var sw = $("#pv-sw");
  COLORS.forEach(function (c) { var b = document.createElement("button"); b.className = "pv-c"; b.style.background = c; b.setAttribute("aria-label", "Colour " + c); b.addEventListener("click", function () { color = c; paintBar(); }); sw.appendChild(b); });
  function paintBar() {
    $$(".pv-c", sw).forEach(function (b, i) { b.classList.toggle("on", COLORS[i] === color); });
    $$("[data-tool]", bar).forEach(function (b) { b.classList.toggle("on", b.dataset.tool === tool); });
    an.style.pointerEvents = tool === "pan" ? "none" : "auto"; an.style.touchAction = tool === "pan" ? "auto" : "none";
  }
  $$("[data-tool]", bar).forEach(function (b) { b.addEventListener("click", function () { tool = b.dataset.tool; if (tool === "sig" && !sigData()) { sigPad(function () {}); } paintBar(); }); });
  paintBar();

  async function show(p) {
    page = p; var app = A(), d = app.st.doc;
    try {
      if (pdfFor !== d.id) { var blob = await app.getFile(d.id); if (!blob) { S3.toast("The original PDF was not saved for this book. Re-import it.", "error"); return; } pdfDoc = await SRImport.loadPdf(await blob.arrayBuffer()); pdfFor = d.id; }
      var w = Math.min(1800, Math.round((wrap.parentNode.clientWidth || 360) * (window.devicePixelRatio || 1)));
      await SRPdf.render(pdfDoc, Math.min(p + 1, pdfDoc.numPages), w, cv);
    } catch (e) { S3.toast("Could not draw the page: " + (e && e.message || e), "error"); return; }
    W = an.width = cv.width; H = an.height = cv.height; redraw();
  }
  function stroke(c, s, k) {   // k = px per unit
    var ctx = c; ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (s.t === "note") { var n = 0.06 * W; ctx.fillStyle = "#ffe066"; ctx.strokeStyle = "#b8860b"; ctx.lineWidth = 2; ctx.fillRect(s.x * W, s.y * W, n, n); ctx.strokeRect(s.x * W, s.y * W, n, n); ctx.fillStyle = "#6b4e00"; ctx.font = "bold " + n * 0.5 + "px sans-serif"; ctx.fillText("≡", s.x * W + n * 0.25, s.y * W + n * 0.68); return; }
    if (s.t === "sig") { ctx.strokeStyle = s.c; ctx.lineWidth = Math.max(2, s.w * W * 0.012); s.strokes.forEach(function (st) { ctx.beginPath(); st.forEach(function (q, i) { var x = (s.x + q[0] * s.w) * W, y = (s.y + q[1] * s.w) * W; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); }); return; }
    var pts = s.pts; if (!pts.length) return;
    ctx.beginPath(); pts.forEach(function (q, i) { i ? ctx.lineTo(q[0] * W, q[1] * W) : ctx.moveTo(q[0] * W, q[1] * W); });
    if (pts.length === 1) ctx.lineTo(pts[0][0] * W + 0.1, pts[0][1] * W);
    if (s.t === "hl") { ctx.globalAlpha = 0.4; ctx.strokeStyle = s.c; ctx.lineWidth = 0.024 * W; ctx.lineCap = "butt"; }
    else if (s.t === "ul") { ctx.strokeStyle = s.c; ctx.lineWidth = Math.max(2, 0.004 * W); }
    else { ctx.strokeStyle = s.c; ctx.lineWidth = Math.max(2, 0.004 * W); }
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  function redraw() {
    var c = an.getContext("2d"); c.clearRect(0, 0, W, H); an.style.display = visible ? "" : "none";
    if (!visible) return; var arr = (A().st.doc.ann || {})[page] || []; arr.forEach(function (s) { stroke(c, s); }); if (cur) stroke(c, cur);
  }
  function pt(e) { var r = an.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W / W, (e.clientY - r.top) / r.height * H / W]; }
  function near(s, p, rad) {
    if (s.t === "note") return p[0] >= s.x - rad && p[0] <= s.x + 0.06 + rad && p[1] >= s.y - rad && p[1] <= s.y + 0.06 + rad;
    if (s.t === "sig") return p[0] >= s.x - rad && p[0] <= s.x + s.w + rad && p[1] >= s.y - rad && p[1] <= s.y + s.w * 0.37 + rad;
    return s.pts.some(function (q) { return Math.hypot(q[0] - p[0], q[1] - p[1]) < rad; }) || (s.pts.length > 1 && segNear(s.pts, p, rad));
  }
  function segNear(pts, p, rad) { for (var i = 1; i < pts.length; i++) { var a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1e-9, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)); if (Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]) < rad) return true; } return false; }
  function erase(p) {
    var arr = shapes(), changed = false;
    for (var i = arr.length - 1; i >= 0; i--) if (near(arr[i], p, 0.02)) { undo.push({ page: page, op: "del", s: arr[i], at: i }); arr.splice(i, 1); changed = true; }
    if (changed) redraw();
  }
  var down = false, start = null;
  an.addEventListener("pointerdown", function (e) {
    if (tool === "pan") return; e.preventDefault(); an.setPointerCapture(e.pointerId); down = true; var p = pt(e); start = p;
    if (tool === "erase") { erase(p); return; }
    if (tool === "note") {
      down = false; var hit = shapes().filter(function (s) { return s.t === "note" && near(s, p, 0.005); })[0];
      editNote(hit, p); return;
    }
    if (tool === "sig") {
      down = false; var sg = sigData(); if (!sg) { sigPad(function () {}); return; }
      var wd = 0.3, s = { t: "sig", c: "#1a237e", x: Math.max(0, p[0] - wd / 2), y: Math.max(0, p[1] - wd * 0.18), w: wd, strokes: sg };
      shapes().push(s); undo.push({ page: page, op: "add", s: s }); redraw(); persist(); return;
    }
    cur = { t: tool, c: color, pts: [p] };
  });
  an.addEventListener("pointermove", function (e) {
    if (!down) return; var p = pt(e);
    if (tool === "erase") { erase(p); return; }
    if (!cur) return;
    if (cur.t === "ul") cur.pts = [start, [p[0], start[1]]]; else cur.pts.push(p);
    redraw();
  });
  function up() {
    if (!down) return; down = false;
    if (tool === "erase") { persist(); return; }
    if (cur) { if (cur.pts.length > 1 || cur.t === "pen") { shapes().push(cur); undo.push({ page: page, op: "add", s: cur }); persist(); } cur = null; redraw(); }
  }
  an.addEventListener("pointerup", up); an.addEventListener("pointercancel", up);
  $("#an-undo").addEventListener("click", function () {
    var u = undo.pop(); if (!u) { S3.toast("Nothing to undo"); return; }
    var d = A().st.doc, arr = (d.ann = d.ann || {})[u.page] = d.ann[u.page] || [];
    if (u.op === "add") { var i = arr.indexOf(u.s); if (i >= 0) arr.splice(i, 1); } else arr.splice(Math.min(u.at, arr.length), 0, u.s);
    if (u.page === page) redraw(); persist();
  });
  $("#an-vis").addEventListener("click", function () { visible = !visible; redraw(); S3.toast(visible ? "Annotations shown" : "Annotations hidden"); });

  function editNote(hit, p) {
    var ta = $("#sh-text");
    SRSheet.open(hit ? "Sticky note" : "New sticky note", hit ? hit.text : "", [
      { t: "Save", primary: true, fn: function () {
        var t = ta.value.trim(); if (!t) { SRSheet.close(); return; }
        if (hit) hit.text = t; else { var s = { t: "note", x: p[0], y: p[1], text: t }; shapes().push(s); undo.push({ page: page, op: "add", s: s }); }
        redraw(); persist(); SRSheet.close(); } },
      hit ? { t: "Delete", fn: function () { var arr = shapes(), i = arr.indexOf(hit); undo.push({ page: page, op: "del", s: hit, at: i }); arr.splice(i, 1); redraw(); persist(); SRSheet.close(); } } : { t: "Cancel", fn: SRSheet.close }
    ].filter(Boolean));
    ta.hidden = false; setTimeout(function () { ta.focus(); }, 50);
  }

  // signature: drawn once, kept on the device
  function sigData() { try { var s = JSON.parse(localStorage.getItem(SIGK)); return s && s.length ? s : null; } catch (e) { return null; } }
  function sigPad(done) {
    var c = $("#sig-cv"), x = c.getContext("2d"), strokes = [], curS = null, dn = false;
    function paint() { x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.strokeStyle = "#1a237e"; x.lineWidth = 4; x.lineCap = x.lineJoin = "round"; strokes.concat(curS ? [curS] : []).forEach(function (s) { x.beginPath(); s.forEach(function (q, i) { i ? x.lineTo(q[0] * c.width, q[1] * c.width) : x.moveTo(q[0] * c.width, q[1] * c.width); }); x.stroke(); }); }
    function P(e) { var r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.width * (r.width / r.height) * (c.height / c.width) * (r.height / r.width) / (r.height / r.width)]; }
    function P2(e) { var r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height * (c.height / c.width)]; }
    c.onpointerdown = function (e) { e.preventDefault(); c.setPointerCapture(e.pointerId); dn = true; curS = [P2(e)]; paint(); };
    c.onpointermove = function (e) { if (dn) { curS.push(P2(e)); paint(); } };
    c.onpointerup = function () { if (dn) { dn = false; if (curS.length > 1) strokes.push(curS); curS = null; paint(); } };
    c.style.touchAction = "none"; paint();
    SRSheet.open("Draw your signature", "", [
      { t: "Save", primary: true, fn: function () { if (!strokes.length) return; localStorage.setItem(SIGK, JSON.stringify(strokes)); SRSheet.close(); S3.toast("Signature saved on this device ✓"); done(); } },
      { t: "Clear", fn: function () { strokes = []; paint(); } }, { t: "Cancel", fn: SRSheet.close }], true);
  }
  $("#an-sigset").addEventListener("click", function () { sigPad(function () { tool = "sig"; paintBar(); }); });
  window.SRAnnot = { show: show, redraw: redraw };
})();
