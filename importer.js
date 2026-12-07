/* File import: txt, md, html, pdf, epub, docx, odt. Everything runs on the device. */
(function () {
  "use strict";
  var BLOCK = /^(p|div|h[1-6]|li|tr|br|section|article|blockquote|pre|title|table|ul|ol|dt|dd)$/i;

  function utf8(buf) {
    try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
    catch (e) { try { return new TextDecoder("windows-1256").decode(buf); } catch (e2) { return new TextDecoder("utf-8").decode(buf); } }
  }
  function tidy(t) {
    return t.replace(/\r/g, "").replace(/[\u200b\u200e\u200f\u202a-\u202e\ufeff]/g, "").replace(/[ \t\u00a0]+/g, " ")
      .replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  function htmlText(html) {
    var doc = new DOMParser().parseFromString(html, "text/html"), out = [];
    ["script", "style", "head", "nav"].forEach(function (t) { Array.prototype.forEach.call(doc.querySelectorAll(t), function (n) { n.remove(); }); });
    (function walk(n) {
      if (n.nodeType === 3) { out.push(n.nodeValue.replace(/\s+/g, " ")); return; }
      if (n.nodeType !== 1) return;
      var b = BLOCK.test(n.nodeName);
      if (b) out.push("\n");
      for (var c = n.firstChild; c; c = c.nextSibling) walk(c);
      if (b) out.push("\n");
    })(doc.body || doc.documentElement);
    return tidy(out.join(""));
  }
  function xmlDoc(str) { return new DOMParser().parseFromString(str, "application/xml"); }

  // ---- minimal zip reader (stored + deflate) ----
  async function inflate(data) {
    var s = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  function unzip(buf) {
    var u8 = new Uint8Array(buf), v = new DataView(buf), i = u8.length - 22, files = {};
    while (i >= 0 && v.getUint32(i, true) !== 0x06054b50) i--;
    if (i < 0) throw new Error("Not a valid zip based file");
    var n = v.getUint16(i + 10, true), p = v.getUint32(i + 16, true);
    for (var k = 0; k < n; k++) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      var method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true),
          el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true),
          name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
      (function (method, csize, lo, name) {
        files[name] = async function () {
          var ln = v.getUint16(lo + 26, true), le = v.getUint16(lo + 28, true), st = lo + 30 + ln + le;
          var data = u8.subarray(st, st + csize);
          return method === 0 ? data : inflate(data);
        };
      })(method, csize, lo, name);
      p += 46 + nl + el + cl;
    }
    return files;
  }
  async function zText(files, name) { if (!files[name]) throw new Error("Missing " + name); return new TextDecoder().decode(await files[name]()); }

  // ---- formats ----
  async function docx(buf) {
    var z = unzip(buf), x = xmlDoc(await zText(z, "word/document.xml")), out = [];
    Array.prototype.forEach.call(x.getElementsByTagName("w:p"), function (p) {
      var s = "";
      (function walk(n) {
        for (var c = n.firstChild; c; c = c.nextSibling) {
          if (c.nodeName === "w:t") s += c.textContent;
          else if (c.nodeName === "w:tab") s += " ";
          else if (c.nodeName === "w:br") s += "\n";
          else walk(c);
        }
      })(p);
      out.push(s);
    });
    return tidy(out.join("\n"));
  }
  async function odt(buf) {
    var z = unzip(buf), x = xmlDoc(await zText(z, "content.xml")), out = [];
    Array.prototype.forEach.call(x.getElementsByTagName("*"), function (n) {
      if (n.nodeName === "text:p" || n.nodeName === "text:h") out.push(n.textContent);
    });
    return tidy(out.join("\n"));
  }
  async function epub(buf) {
    var z = unzip(buf), cont = xmlDoc(await zText(z, "META-INF/container.xml"));
    var rf = cont.getElementsByTagName("rootfile")[0]; if (!rf) throw new Error("Bad EPUB");
    var opfPath = rf.getAttribute("full-path"), base = opfPath.indexOf("/") >= 0 ? opfPath.replace(/[^/]*$/, "") : "";
    var opf = xmlDoc(await zText(z, opfPath)), manifest = {}, title = "";
    Array.prototype.forEach.call(opf.getElementsByTagName("item"), function (it) { manifest[it.getAttribute("id")] = it.getAttribute("href"); });
    var t = opf.getElementsByTagName("dc:title")[0]; if (t) title = t.textContent.trim();
    var parts = [];
    var refs = opf.getElementsByTagName("itemref");
    for (var i = 0; i < refs.length; i++) {
      var href = manifest[refs[i].getAttribute("idref")]; if (!href) continue;
      var path = base + decodeURIComponent(href.split("#")[0]);
      path = path.replace(/[^/]+\/\.\.\//g, "");
      if (!z[path]) continue;
      var s = htmlText(await zText(z, path)); if (s) parts.push(s);
    }
    return { title: title, pages: parts };
  }
  var pdfLib = null;
  async function lib() {
    if (!pdfLib) {
      pdfLib = await import("./lib/pdf.min.mjs");
      pdfLib.GlobalWorkerOptions.workerSrc = new URL("lib/pdf.worker.min.mjs", location.href).href;
    }
    return pdfLib;
  }
  function loadPdf(buf) { return lib().then(function (L) { return L.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise; }); }
  // a page whose text is garbage: private-use or replacement characters, or mostly one-letter "words"
  function looksBroken(t) {
    var s = (t || "").replace(/\s/g, ""); if (s.length < 30) return false;
    var junk = (s.match(/[\uE000-\uF8FF\uFFFD\u0000-\u001F]/g) || []).length;
    if (junk / s.length > 0.05) return true;
    var ws = t.split(/\s+/).filter(Boolean), one = ws.filter(function (w) { return Array.from(w).length === 1 && /[\u0600-\u06FF]/.test(w); }).length;
    return ws.length > 20 && one / ws.length > 0.4;
  }
  async function pdf(buf, onProgress) {
    await lib();
    var doc = await pdfLib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise, pages = [];
    for (var i = 1; i <= doc.numPages; i++) {
      var pg = await doc.getPage(i), tc = await pg.getTextContent(), lines = [], parts = [], prev = null;
      var PRES = /[\uFB50-\uFDFF\uFE70-\uFEFF]/;
      function endLine() {
        var any = parts.some(function (p) { return PRES.test(p); });
        if (any) {   // glyphs stored in visual order: put the line back into reading order
          parts = parts.reverse().map(function (p) { return PRES.test(p) ? Array.from(p).reverse().join("") : p; });
        }
        var line = parts.join("").normalize("NFKC");
        if (line.trim()) lines.push(line);
        parts = []; prev = null;
      }
      tc.items.forEach(function (it) {
        if (typeof it.str !== "string") return;
        if (prev && it.str.trim() && prev.str.trim()) {
          var h = Math.abs(it.transform[3]) || 10;
          var g1 = Math.abs(it.transform[4] - (prev.transform[4] + prev.width)), g2 = Math.abs(prev.transform[4] - (it.transform[4] + it.width));
          if (Math.min(g1, g2) > h * 0.2) parts.push(" ");
        }
        parts.push(it.str); prev = it;
        if (it.hasEOL) endLine();
      });
      endLine();
      var s = lines.join("\n");
      pages.push(s);
      if (onProgress) onProgress(i, doc.numPages);
    }
    return pages.map(tidy);
  }
  function badPages(pages) { var b = []; pages.forEach(function (p, i) { if (looksBroken(p)) b.push(i); }); return b; }

  async function read(file, onProgress) {
    var name = file.name || "text", ext = (name.split(".").pop() || "").toLowerCase(), title = name.replace(/\.[^.]+$/, "");
    var buf = await file.arrayBuffer(), text = "", type = ext.toUpperCase(), pages = null;
    if (ext === "pdf") { pages = await pdf(buf, onProgress); text = pages.join("\n\n"); }
    else if (ext === "epub") { var e = await epub(buf); pages = e.pages; text = pages.join("\n\n"); if (e.title) title = e.title; }
    else if (ext === "docx") text = await docx(buf);
    else if (ext === "odt") text = await odt(buf);
    else if (ext === "doc") throw new Error("Old .doc files are not supported. Save it as .docx or PDF first.");
    else if (/^(html?|xhtml)$/.test(ext)) text = htmlText(utf8(buf));
    else {
      var head = new Uint8Array(buf, 0, Math.min(buf.byteLength, 2000));
      if (head.indexOf(0) >= 0) throw new Error("This file type is not supported: ." + ext);
      text = tidy(utf8(buf)); type = ext ? ext.toUpperCase() : "TXT";
    }
    if (!text || !text.trim()) { var er = new Error("No readable text found in this file (a scanned PDF is images, not text)."); er.noText = true; throw er; }
    return { title: title, text: text, type: type, pages: pages && pages.length > 1 ? pages : null, bad: pages && ext === "pdf" ? badPages(pages) : null };
  }
  window.SRImport = { read: read, lib: lib, loadPdf: loadPdf, looksBroken: looksBroken };
})();
