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
    var parts = [], partOf = {}, navHref = "", ncxHref = "";
    Array.prototype.forEach.call(opf.getElementsByTagName("item"), function (it) {
      if (/\bnav\b/.test(it.getAttribute("properties") || "")) navHref = it.getAttribute("href");
      if (it.getAttribute("media-type") === "application/x-dtbncx+xml") ncxHref = it.getAttribute("href");
    });
    var refs = opf.getElementsByTagName("itemref");
    for (var i = 0; i < refs.length; i++) {
      var href = manifest[refs[i].getAttribute("idref")]; if (!href) continue;
      var path = base + decodeURIComponent(href.split("#")[0]);
      path = path.replace(/[^/]+\/\.\.\//g, "");
      if (!z[path]) continue;
      var s = htmlText(await zText(z, path)); if (s) { partOf[path] = parts.length; parts.push(s); }
    }
    var outline = [];
    try {
      var tocPath = navHref ? base + decodeURIComponent(navHref) : ncxHref ? base + decodeURIComponent(ncxHref) : "";
      if (tocPath && z[tocPath]) {
        var tbase = tocPath.replace(/[^/]*$/, ""), tdoc = navHref ? new DOMParser().parseFromString(await zText(z, tocPath), "text/html") : xmlDoc(await zText(z, tocPath));
        function addEntry(label, src, lvl) {
          if (!src) return; var f = (tbase + decodeURIComponent(src.split("#")[0])).replace(/[^/]+\/\.\.\//g, "");
          if (partOf[f] != null && label) outline.push({ t: label.replace(/\s+/g, " ").trim(), page: partOf[f], l: lvl });
        }
        if (navHref) {
          var nav = Array.prototype.filter.call(tdoc.querySelectorAll("nav"), function (n) { return /toc/.test(n.getAttribute("epub:type") || n.getAttribute("type") || ""); })[0] || tdoc.querySelector("nav");
          if (nav) Array.prototype.forEach.call(nav.querySelectorAll("a"), function (a) { var lv = 0, p = a.parentNode; while (p && p !== nav) { if (p.nodeName === "OL" || p.nodeName === "UL") lv++; p = p.parentNode; } addEntry(a.textContent, a.getAttribute("href"), Math.max(0, lv - 1)); });
        } else {
          Array.prototype.forEach.call(tdoc.getElementsByTagName("navPoint"), function (np) {
            var lab = np.getElementsByTagName("text")[0], con = np.getElementsByTagName("content")[0], lv = 0, p = np.parentNode; while (p && p.nodeName === "navPoint") { lv++; p = p.parentNode; }
            if (lab && con) addEntry(lab.textContent, con.getAttribute("src"), lv);
          });
        }
      }
    } catch (e) {}
    return { title: title, pages: parts, outline: outline };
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
  var PRES = /[\uFB50-\uFDFF\uFE70-\uFEFF]/, ARCH = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/, MARKS = /^[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]+$/;
  var KEEP_LOOSE_MARKS = false;
  function median(a) { if (!a.length) return 0; var b = a.slice().sort(function (x, y) { return x - y; }); return b[b.length >> 1]; }
  // split page items into columns when there is a clear empty vertical gutter
  function splitColumns(items, W) {
    if (items.length < 40 || W <= 0) return [items];
    var BINS = 100, cov = new Array(BINS).fill(0), x0 = Math.min.apply(null, items.map(function (i) { return i.x; })), x1 = Math.max.apply(null, items.map(function (i) { return i.x + i.w; })), span = x1 - x0;
    if (span < W * 0.5) return [items];
    items.forEach(function (i) { var a = Math.floor((i.x - x0) / span * BINS), b = Math.floor((i.x + i.w - x0) / span * BINS); for (var k = Math.max(0, a); k <= Math.min(BINS - 1, b); k++) cov[k]++; });
    var thr = Math.max(1, Math.floor(items.length * 0.012)), best = null, k = Math.floor(BINS * 0.3);
    while (k < BINS * 0.7) {
      if (cov[k] <= thr) { var e = k; while (e < BINS * 0.7 && cov[e + 1] <= thr) e++; if (e - k + 1 >= 3 && (!best || e - k > best[1] - best[0])) best = [k, e]; k = e + 1; } else k++;
    }
    if (!best) return [items];
    var mid = x0 + (best[0] + best[1] + 1) / 2 / BINS * span, L = items.filter(function (i) { return i.x + i.w / 2 < mid; }), R = items.filter(function (i) { return i.x + i.w / 2 >= mid; });
    if (L.length < items.length * 0.2 || R.length < items.length * 0.2) return [items];
    return [L, R];
  }
  // put each separate diacritic back after the letter it sits on (position inside the word is an estimate)
  function composeMarks(it) {
    var vis = PRES.test(it.str);
    if (!it.marks || !it.marks.length) return vis ? Array.from(it.str).reverse().join("") : it.str;
    var chars = Array.from(it.str), n, ins = {}, rtl = ARCH.test(it.str);
    if (vis) chars.reverse();   // glyphs are stored left to right: back to reading order
    n = chars.length;
    it.marks.forEach(function (m) {
      var f = it.w > 0 ? (rtl ? (it.x + it.w - m.cx) : (m.cx - it.x)) / it.w : 1, k = Math.min(n - 1, Math.max(0, Math.floor(f * n)));
      while (k > 0 && /[\u064B-\u065F\u0670]/.test(chars[k])) k--;
      (ins[k] = ins[k] || []).push(m.s);
    });
    var out = "";
    chars.forEach(function (c, k) { out += c; if (ins[k]) out += ins[k].sort(function (a, b) { return (b === "\u0651") - (a === "\u0651"); }).join(""); });
    return out;
  }
  function buildLines(items, rtl) {
    items = items.slice().sort(function (a, b) { return b.y - a.y || a.x - b.x; });
    var lines = [];
    items.forEach(function (it) {
      var ln = lines[lines.length - 1];
      if (ln && Math.abs(it.y - ln.y) <= Math.max(2, 0.5 * Math.min(it.h, ln.h))) { ln.items.push(it); ln.h = Math.max(ln.h, it.h); }
      else lines.push({ y: it.y, h: it.h, items: [it] });
    });
    return lines.map(function (ln) {
      var its = ln.items.slice().sort(rtl ? function (a, b) { return (b.x + b.w) - (a.x + a.w); } : function (a, b) { return a.x - b.x; }), out = "", prev = null, x0 = 1e9, x1 = -1e9;
      its.forEach(function (it) {
        var str = composeMarks(it);
        x0 = Math.min(x0, it.x); x1 = Math.max(x1, it.x + it.w);
        if (prev && str.trim() && prev.str.trim()) {
          var gap = rtl ? prev.x - (it.x + it.w) : it.x - (prev.x + prev.w);
          if (gap > Math.max(it.h, prev.h) * 0.22 && !/\s$/.test(out) && !/^\s/.test(str)) out += " ";
        }
        out += str; prev = it;
      });
      return { t: out.normalize("NFKC").replace(/[\u00ad\u200b-\u200f\u202a-\u202e\ufeff]/g, "").replace(/\s+/g, " ").trim(), y: ln.y, h: ln.h, x0: x0, x1: x1 };
    }).filter(function (l) { return l.t; });
  }
  function toParas(lines, rtl) {
    if (!lines.length) return [];
    var sp = []; for (var i = 1; i < lines.length; i++) { var d = lines[i - 1].y - lines[i].y; if (d > 0) sp.push(d); }
    var msp = median(sp) || 14, mh = median(lines.map(function (l) { return l.h; })) || 10, maxW = Math.max.apply(null, lines.map(function (l) { return l.x1 - l.x0; })), paras = [], cur = "";
    lines.forEach(function (l, i) {
      var prev = lines[i - 1], newp = false;
      if (prev) {
        var dy = prev.y - l.y, pw = prev.x1 - prev.x0, big = l.h > mh * 1.3 || prev.h > mh * 1.3;
        if (dy > msp * 1.55 || big && l.h !== prev.h) newp = true;
        else if (pw < maxW * 0.72 && /[.!?؟:;…»"”]$/.test(prev.t)) newp = true;
      }
      if (newp && cur) { paras.push(cur); cur = ""; }
      if (cur) cur = /[A-Za-z]-$/.test(cur) && /^[a-z]/.test(l.t) ? cur.slice(0, -1) + l.t : cur + " " + l.t; else cur = l.t;
    });
    if (cur) paras.push(cur);
    return paras;
  }
  async function pdfOutline(doc) {
    var out = [];
    try {
      var ol = await doc.getOutline(); if (!ol) return out;
      async function walk(items, lvl) {
        for (var k = 0; k < items.length && out.length < 500; k++) {
          var it = items[k], dest = it.dest, idx = null;
          try {
            if (typeof dest === "string") dest = await doc.getDestination(dest);
            if (Array.isArray(dest)) idx = typeof dest[0] === "object" && dest[0] ? await doc.getPageIndex(dest[0]) : (typeof dest[0] === "number" ? dest[0] : null);
          } catch (e) { idx = null; }
          var title = (it.title || "").replace(/\s+/g, " ").trim();
          if (idx != null && title) out.push({ t: title, page: idx, l: lvl });
          if (it.items && it.items.length) await walk(it.items, lvl + 1);
        }
      }
      await walk(ol, 0);
    } catch (e) {}
    return out;
  }
  async function pdf(buf, onProgress, withOutline) {
    await lib();
    var doc = await pdfLib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise, raw = [], N = doc.numPages, nulPages = [];
    for (var i = 1; i <= N; i++) {
      var nulN = 0, allN = 0, pg = await doc.getPage(i), tc = await pg.getTextContent(), view = pg.view, H = view[3] - view[1], W = view[2] - view[0], items = [];
      tc.items.forEach(function (it) {
        if (typeof it.str !== "string" || !it.str.length) return;
        var raw0 = it.str, str0 = raw0.replace(/\u0000/g, "");
        nulN += raw0.length - str0.length; allN += raw0.length;
        if ((it.width || 0) < 0.5 && !str0.trim()) return;
        if ((it.width || 0) < 0.5 && MARKS.test(str0.trim())) str0 = str0.trim();
        if (!str0) return;
        it = { str: str0, transform: it.transform, width: it.width, height: it.height };
        var t = it.transform, h = Math.abs(t[3]) || Math.abs(t[0]) || it.height || 10;
        if (Math.abs(t[1]) > 0.3 * h || Math.abs(t[2]) > 0.6 * h) { /* rotated text: keep but sort normally */ }
        items.push({ str: it.str, x: t[4], y: t[5], w: it.width || 0, h: h });
      });
      // diacritics stored as their own items: attach to the letter they sit on
      var base = items.filter(function (it) { return !MARKS.test(it.str.trim() || "x") || /^\u0640+$/.test(it.str); });
      items.forEach(function (it) {
        if (!MARKS.test(it.str) || /^\u0640+$/.test(it.str)) return;
        var cx = it.x + it.w / 2, best = null, bd = 1e9;
        base.forEach(function (b) { if (b.w < 1 || Math.abs(b.y - it.y) > 2.2 * b.h) return; var d = Math.abs(cx - (b.x + b.w / 2)); if (cx > b.x + 0.12 * b.w && cx < b.x + 0.88 * b.w && d < bd) { bd = d; best = b; } });
        if (best && KEEP_LOOSE_MARKS) (best.marks = best.marks || []).push({ cx: cx, s: it.str });   // loose marks cannot be placed reliably: leave them out (clean letters beat scrambled marks)
      });
      if (allN > 20 && nulN / allN > 0.03) nulPages.push(i - 1);
      raw.push({ items: base, W: W, H: H, y0: view[1] });
      if (onProgress) onProgress(i, N, "text");
    }
    // repeated headers, footers and page numbers
    var sigs = {}; function sigOf(list) { return list.slice().sort(function (a, b) { return a.x - b.x; }).map(function (i) { return i.str; }).join("").replace(/[\d\u0660-\u0669\u06f0-\u06f9]+/g, "#").replace(/\s+/g, ""); }
    function edges(pg) {
      var top = [], bot = [];
      pg.items.forEach(function (it) { var rel = (it.y - pg.y0) / pg.H; if (rel > 0.94) top.push(it); else if (rel < 0.06) bot.push(it); });
      return { top: top, bot: bot };
    }
    raw.forEach(function (pg) { var e = edges(pg); pg.e = e; [e.top, e.bot].forEach(function (l) { if (l.length) { var k = sigOf(l); if (k) sigs[k] = (sigs[k] || 0) + 1; } }); });
    var need = Math.max(3, Math.round(N * 0.3));
    raw.forEach(function (pg) {
      var drop = [];
      [pg.e.top, pg.e.bot].forEach(function (l) {
        if (!l.length) return; var k = sigOf(l), txt = l.map(function (i) { return i.str; }).join("").trim();
        if ((N >= 4 && sigs[k] >= need) || /^[\d\u0660-\u0669\u06f0-\u06f9\s\-–—.\[\]()|]{1,12}$/.test(txt)) drop = drop.concat(l);
      });
      if (drop.length) pg.items = pg.items.filter(function (it) { return drop.indexOf(it) < 0; });
    });
    var sample = []; raw.forEach(function (pg) { pg.items.slice(0, 60).forEach(function (it) { sample.push(it.str); }); });
    var sj = sample.join(""), rtl = (sj.match(/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length > sj.replace(/\s/g, "").length * 0.3, pages = [];
    raw.forEach(function (pg) {
      var cols = splitColumns(pg.items, pg.W); if (rtl) cols.reverse();
      var paras = []; cols.forEach(function (c) { paras = paras.concat(toParas(buildLines(c, rtl), rtl)); });
      pages.push(paras.join("\n\n"));
    });
    var outline = withOutline ? await pdfOutline(doc) : null;
    pages = pages.map(tidy);
    pages.outline = outline; pages.nul = nulPages;
    return pages;
  }

  // ---- more formats: FB2, RTF, subtitles, MHTML, MOBI/AZW3, comic archives ----
  async function fb2(buf) {
    var x = xmlDoc(utf8(buf)), title = "", pages = [], outline = [];
    var t = x.getElementsByTagName("book-title")[0]; if (t) title = t.textContent.trim();
    function para(n) { var o = []; Array.prototype.forEach.call(n.childNodes, function (c) { if (c.nodeType === 1 && /^(p|v|subtitle|text-author|th|td)$/.test(c.nodeName)) o.push(c.textContent.replace(/\s+/g, " ").trim()); else if (c.nodeType === 1 && c.nodeName === "empty-line") o.push(""); }); return o.filter(Boolean).join("\n"); }
    Array.prototype.forEach.call(x.getElementsByTagName("body"), function (body) {
      if (body.getAttribute("name") === "notes") return;
      (function walk(n, lvl) {
        var secs = Array.prototype.filter.call(n.childNodes, function (c) { return c.nodeType === 1 && c.nodeName === "section"; });
        var ttl = Array.prototype.filter.call(n.childNodes, function (c) { return c.nodeType === 1 && c.nodeName === "title"; })[0];
        var head = ttl ? ttl.textContent.replace(/\s+/g, " ").trim() : "", body = para(n);
        if (head || body) { if (head) outline.push({ t: head, page: pages.length, l: lvl }); pages.push((head ? head + "\n\n" : "") + body.replace(/\n/g, "\n\n")); }
        secs.forEach(function (c) { walk(c, lvl + 1); });
      })(body, 0);
    });
    return { title: title, pages: pages.filter(Boolean), outline: outline };
  }
  function rtf(buf) {
    var src = new TextDecoder("latin1").decode(buf), out = "", i = 0, n = src.length, depth = 0, skipDepth = -1, uc = 1, cp = 1252, stack = [];
    var m = /\\ansicpg(\d+)/.exec(src.slice(0, 2000)); if (m) cp = +m[1];
    var SKIP = /^(fonttbl|colortbl|stylesheet|info|pict|header|footer|footnote|generator|themedata|colorschememapping|latentstyles|datastore|xmlnstbl|listtable|listoverridetable|rsidtbl|private|object)$/;
    var dec = function (b) { try { return new TextDecoder("windows-" + cp).decode(new Uint8Array([b])); } catch (e) { return String.fromCharCode(b); } };
    while (i < n) {
      var c = src[i];
      if (c === "{") { stack.push(uc); depth++; i++; if (src[i] === "\\" && src[i + 1] === "*" && skipDepth < 0) skipDepth = depth; }
      else if (c === "}") { uc = stack.pop() || 1; if (depth === skipDepth) skipDepth = -1; depth--; i++; }
      else if (c === "\\") {
        i++; var d = src[i];
        if (d === "'") { var b = parseInt(src.substr(i + 1, 2), 16); i += 3; if (skipDepth < 0) out += dec(b); }
        else if (/[a-zA-Z]/.test(d)) {
          var j = i; while (/[a-zA-Z]/.test(src[j])) j++; var w = src.slice(i, j), k = j; if (src[k] === "-") k++; while (/\d/.test(src[k])) k++;
          var param = src.slice(j, k); i = k; if (src[i] === " ") i++;
          if (SKIP.test(w) && skipDepth < 0) skipDepth = depth;
          if (skipDepth >= 0) continue;
          if (w === "par" || w === "line" || w === "sect" || w === "page") out += "\n";
          else if (w === "tab") out += " ";
          else if (w === "u") { var cc = parseInt(param, 10); if (cc < 0) cc += 65536; out += String.fromCharCode(cc); var skip = uc; while (skip-- > 0) { if (src[i] === "\\" && src[i + 1] === "'") i += 4; else if (src[i] && src[i] !== "\\" && src[i] !== "{" && src[i] !== "}") i++; } }
          else if (w === "uc") uc = +param || 0;
          else if (w === "emdash") out += "\u2014"; else if (w === "endash") out += "\u2013"; else if (w === "bullet") out += "\u2022";
          else if (w === "lquote") out += "\u2018"; else if (w === "rquote") out += "\u2019"; else if (w === "ldblquote") out += "\u201c"; else if (w === "rdblquote") out += "\u201d";
        } else { if (skipDepth < 0 && (d === "\\" || d === "{" || d === "}")) out += d; else if (d === "~") out += " "; i++; }
      } else { if (skipDepth < 0 && c !== "\r" && c !== "\n") out += c; i++; }
    }
    return tidy(out.replace(/\n[ \t]*\n/g, "\n\n"));
  }
  function subtitles(str) {
    var out = [];
    str.replace(/\r/g, "").split("\n").forEach(function (l) {
      l = l.trim();
      if (!l || /^\d+$/.test(l) || /-->/.test(l) || /^(WEBVTT|NOTE|STYLE)/.test(l)) return;
      out.push(l.replace(/<[^>]+>/g, "").replace(/\{\\[^}]*\}/g, ""));
    });
    return tidy(out.join(" ").replace(/\s+/g, " ").replace(/([.!?؟…])\s/g, "$1\n\n"));
  }
  function mhtml(buf) {
    var str = new TextDecoder("latin1").decode(buf), bm = /boundary="?([^";\r\n]+)"?/i.exec(str.slice(0, 4000));
    if (!bm) return htmlText(utf8(buf));
    var parts = str.split("--" + bm[1]), best = "";
    parts.forEach(function (p) {
      var cut = p.search(/\r?\n\r?\n/); if (cut < 0) return;
      var head = p.slice(0, cut), body = p.slice(cut).replace(/^\r?\n\r?\n/, "");
      if (!/content-type:\s*text\/html/i.test(head)) return;
      var enc = (/content-transfer-encoding:\s*(\S+)/i.exec(head) || [])[1] || "", cs = (/charset="?([\w-]+)/i.exec(head) || [])[1] || "utf-8", bytes;
      if (/base64/i.test(enc)) { var bin = atob(body.replace(/\s+/g, "")); bytes = Uint8Array.from(bin, function (c) { return c.charCodeAt(0); }); }
      else if (/quoted-printable/i.test(enc)) {
        var q = body.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, function (_, h) { return String.fromCharCode(parseInt(h, 16)); });
        bytes = Uint8Array.from(q, function (c) { return c.charCodeAt(0) & 255; });
      } else bytes = Uint8Array.from(body, function (c) { return c.charCodeAt(0) & 255; });
      var html; try { html = new TextDecoder(cs).decode(bytes); } catch (e) { html = utf8(bytes.buffer); }
      if (html.length > best.length) best = html;
    });
    return htmlText(best || str);
  }
  function palmUnpack(d) {
    var out = [], i = 0;
    while (i < d.length) {
      var c = d[i++];
      if (c === 0 || (c >= 9 && c <= 0x7f)) out.push(c);
      else if (c >= 1 && c <= 8) { for (var k = 0; k < c && i < d.length; k++) out.push(d[i++]); }
      else if (c >= 0xc0) { out.push(32, c ^ 0x80); }
      else { var c2 = (c << 8) | d[i++], dist = (c2 >> 3) & 0x7ff, len = (c2 & 7) + 3; for (var k2 = 0; k2 < len; k2++) out.push(out[out.length - dist]); }
    }
    return Uint8Array.from(out);
  }
  function mobi(buf) {
    var u8 = new Uint8Array(buf), v = new DataView(buf), nrec = v.getUint16(76), off = [];
    for (var i = 0; i < nrec; i++) off.push(v.getUint32(78 + i * 8));
    off.push(u8.length);
    var r0 = off[0], comp = v.getUint16(r0), nText = v.getUint16(r0 + 8), enc = v.getUint16(r0 + 12);
    if (enc !== 0) throw new Error("This Kindle file is protected (DRM) and cannot be read. Use a DRM-free copy.");
    if (comp === 17480) throw new Error("This Kindle file uses Huffman compression, which is not supported. Convert it to EPUB first.");
    if (String.fromCharCode.apply(null, u8.subarray(r0 + 16, r0 + 20)) !== "MOBI" && comp !== 1 && comp !== 2) throw new Error("Not a readable Kindle/MOBI file");
    var hl = v.getUint32(r0 + 20), cpg = v.getUint32(r0 + 28), flags = hl >= 228 && r0 + 244 < u8.length ? v.getUint16(r0 + 242) : 0, parts = [], total = 0;
    var title = ""; try { var no = v.getUint32(r0 + 84), nl = v.getUint32(r0 + 88); title = new TextDecoder().decode(u8.subarray(r0 + no, r0 + no + nl)).trim(); } catch (e) {}
    for (var r = 1; r <= nText && r < nrec; r++) {
      var rec = u8.subarray(off[r], off[r + 1]), end = rec.length;
      for (var bit = 15; bit >= 1; bit--) { if (flags & (1 << bit)) { var sz = 0, sh = 0, p = end - 1; while (p >= 0) { var b = rec[p]; sz |= (b & 0x7f) << sh; sh += 7; if (b & 0x80 || sh > 28) break; p--; } end -= sz; } }
      if (flags & 1) { end -= (rec[end - 1] & 3) + 1; }
      rec = rec.subarray(0, Math.max(0, end));
      parts.push(comp === 2 ? palmUnpack(rec) : rec);
    }
    var all = new Uint8Array(parts.reduce(function (a, p) { return a + p.length; }, 0)), o = 0; parts.forEach(function (p) { all.set(p, o); o += p.length; });
    var html; try { html = new TextDecoder(cpg === 65001 ? "utf-8" : "windows-1252").decode(all); } catch (e) { html = new TextDecoder().decode(all); }
    var chunks = html.split(/<mbp:pagebreak[^>]*>/i).map(htmlText).filter(function (t) { return t && t.length > 20; });
    if (!chunks.length) { var tx = htmlText(html); if (tx) chunks = [tx]; }
    return { title: title, pages: chunks };
  }
  async function comic(buf, file) {
    var z = unzip(buf), names = Object.keys(z).filter(function (n) { return /\.(jpe?g|png|webp|gif|bmp)$/i.test(n) && !/^__MACOSX/.test(n); }).sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); }), files = [];
    for (var i = 0; i < names.length; i++) { var d = await z[names[i]](); files.push(new File([d], names[i].split("/").pop(), { type: /png/i.test(names[i]) ? "image/png" : "image/jpeg" })); }
    var er = new Error("This comic or scan archive holds " + files.length + " page images. Use OCR to turn them into text."); er.noText = true; er.images = files; throw er;
  }
  function badPages(pages) { var b = []; pages.forEach(function (p, i) { if (looksBroken(p) || (pages.nul && pages.nul.indexOf(i) >= 0)) b.push(i); }); return b; }

  async function getBuf(file) {
    var b = null;
    try { b = await file.arrayBuffer(); } catch (e) {}
    if (b && b.byteLength) return b;
    try { b = await new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; r.readAsArrayBuffer(file); }); } catch (e) {}
    if (b && b.byteLength) return b;
    try { b = await new Response(file).arrayBuffer(); } catch (e) {}
    return b || new ArrayBuffer(0);
  }
  // find the real type from the first bytes, so a missing or wrong extension (common on phones) does not matter
  function sniff(buf) {
    var u = new Uint8Array(buf), n = u.length;
    function ascii(a, b) { var o = ""; for (var i = a; i < Math.min(b, n); i++) o += String.fromCharCode(u[i]); return o; }
    var head = ascii(0, 1100);
    if (head.indexOf("%PDF-") >= 0) return "pdf";
    if (head.indexOf("{\\rtf") === 0) return "rtf";
    if (/<FictionBook/i.test(ascii(0, 2000))) return "fb2";
    if (ascii(60, 68) === "BOOKMOBI") return "mobi";
    if (u[0] === 0x50 && u[1] === 0x4b) {
      var h2 = ascii(0, 200), tail = ascii(Math.max(0, n - 70000), n);
      if (h2.indexOf("application/epub+zip") >= 0) return "epub";
      if (h2.indexOf("application/vnd.oasis.opendocument.text") >= 0) return "odt";
      if (tail.indexOf("word/document.xml") >= 0 || h2.indexOf("word/") >= 0) return "docx";
      if (tail.indexOf("META-INF/container.xml") >= 0) return "epub";
      if (/\.(jpe?g|png|webp)/i.test(tail)) return "cbz";
    }
    if (u[0] === 0xff && u[1] === 0xd8) return "jpg";
    if (u[0] === 0x89 && u[1] === 0x50) return "png";
    return null;
  }
  async function read(file, onProgress) {
    var name = file.name || "text", ext = (name.split(".").pop() || "").toLowerCase(), title = name.replace(/\.[^.]+$/, "");
    var buf = await getBuf(file), text = "", pages = null, outline = null;
    if (!buf.byteLength) { var e0 = new Error(name + ": the phone gave an empty file (0 bytes). Pick it from Files or Downloads on the phone, not from Recent, Drive or a chat app, and try again."); throw e0; }
    var sn = sniff(buf); if (sn) ext = sn;
    var type = ext.toUpperCase();
    if (ext === "pdf") { pages = await pdf(buf, onProgress, true); outline = pages.outline; text = pages.join("\n\n"); }
    else if (ext === "epub") { var e = await epub(buf); pages = e.pages; outline = e.outline; text = pages.join("\n\n"); if (e.title) title = e.title; }
    else if (ext === "fb2") { var f2 = await fb2(buf); pages = f2.pages; outline = f2.outline; text = pages.join("\n\n"); if (f2.title) title = f2.title; }
    else if (/^(mobi|azw3?|prc)$/.test(ext)) { var mb = mobi(buf); pages = mb.pages; text = pages.join("\n\n"); if (mb.title) title = mb.title; }
    else if (ext === "rtf") text = rtf(buf);
    else if (ext === "srt" || ext === "vtt") text = subtitles(utf8(buf));
    else if (ext === "mhtml" || ext === "mht") text = mhtml(buf);
    else if (ext === "cbz" || ext === "zip") await comic(buf, file);
    else if (/^(jpe?g|png|webp|bmp|gif|heic)$/.test(ext)) { var ei = new Error("This is an image. Use OCR to read it."); ei.noText = true; ei.images = [file]; throw ei; }
    else if (ext === "docx") text = await docx(buf);
    else if (ext === "odt") text = await odt(buf);
    else if (ext === "doc") throw new Error("Old .doc files are not supported. Save it as .docx or PDF first.");
    else if (/^(html?|xhtml)$/.test(ext)) text = htmlText(utf8(buf));
    else {
      var head = new Uint8Array(buf, 0, Math.min(buf.byteLength, 2000));
      if (head.indexOf(0) >= 0) throw new Error("This file type is not supported: ." + ext);
      text = tidy(utf8(buf)); type = ext ? ext.toUpperCase() : "TXT";
    }
    if (!text || !text.trim()) { var er = new Error("No readable text found in " + name + " (" + type + ", " + buf.byteLength + " bytes)."); er.noText = true; er.isPdf = ext === "pdf"; er.size = buf.byteLength; er.kind = type; throw er; }
    return { title: title, text: text, type: type, outline: outline, pages: pages && pages.length > 1 ? pages : null, bad: pages && ext === "pdf" ? badPages(pages) : null };
  }
  window.SRImport = { read: read, lib: lib, loadPdf: loadPdf, looksBroken: looksBroken };
})();
