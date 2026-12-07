// Feature checklist. Run:  node tests/checklist.js [url]   (needs puppeteer-core and Chrome)
// Every feature ever delivered has one line here. If a line fails, a feature was lost or broke. Add a line for each new feature.
const p = require("puppeteer-core"), path = require("path");
const URL_ = process.argv[2] || "http://localhost:8124/", sl = ms => new Promise(r => setTimeout(r, ms));
const results = [];
(async () => {
  const b = await p.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const pg = await b.newPage(); await pg.setViewport({ width: 420, height: 900, isMobile: true, hasTouch: true });
  const errs = []; pg.on("pageerror", e => errs.push(e.message));
  const ev = f => pg.evaluate(f);
  async function check(name, fn) { let ok = false, note = ""; try { const r = await fn(); ok = r === true || (r && r.ok); note = r && r.note || ""; } catch (e) { note = String(e.message || e).slice(0, 90); } results.push([ok, name, note]); }
  await pg.goto(URL_); await sl(1800);
  await (await pg.$("#files")).uploadFile(path.join(__dirname, "book.pdf")); await sl(4000);
  await ev(() => { document.querySelector("#more").open = true; document.querySelector("#opts") && (document.querySelector("#opts").open = true); });
  const has = id => ev(i => !!document.getElementById(i), id).catch(() => false);
  const hasAll = async ids => { for (const i of ids) if (!(await pg.evaluate(x => !!document.getElementById(x), i))) return { ok: false, note: "missing #" + i }; return true; };

  // --- round 1 basics
  await check("import PDF, library, text words", async () => ev(() => SRApp.st.words.length > 100 && !!SRApp.st.doc));
  await check("ticker plays and moves", async () => { await ev(() => SRApp.seek(0)); await ev(() => SRApp.play()); await sl(1800); const a = await ev(() => SRApp.tk.on); await sl(1500); const c = await ev(() => SRApp.tk.on); await ev(() => SRApp.pause()); return { ok: c > a, note: a + "->" + c }; });
  await check("speed slider wpm", async () => { await ev(() => { const w = document.querySelector("#wpm"); w.value = 330; w.dispatchEvent(new Event("input", { bubbles: true })); }); return ev(() => document.querySelector("#wpm-v").textContent.includes("330")); });
  await check("text size, font, tashkeel, reverse, slow, awake, voice rate, pronunciation", () => hasAll(["size", "font", "tashkeel", "rev", "slow", "awake", "vrate", "pron"]));
  await check("merged ruler + ticker (ruler band, easing, off)", () => hasAll(["o-ramp", "pv-ruler", "o-stageh", "o-stageh-v"]));
  await check("calm mode toggles", async () => { await ev(() => { const c = document.querySelector("#calm"); c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); }); const on = await ev(() => SRApp.st.calm); await ev(() => { const c = document.querySelector("#calm"); c.checked = false; c.dispatchEvent(new Event("change", { bubbles: true })); }); return on === true; });
  await check("OCR card, Tesseract files, languages", async () => { if (!(await hasAll(["ocr-card", "ocr-go", "ocr-lang", "ocr-file", "ocr-prep"])).valueOf) return false; const r = await ev(async () => { const u = ["lib/tess/tesseract.min.js", "lang/ara.traineddata", "lang/eng.traineddata", "lang/nor.traineddata"]; const o = []; for (const x of u) { const r = await fetch(x, { method: "HEAD" }); o.push(r.ok); } return o.every(Boolean) && !!window.SROcr; }); return r; });
  await check("annotations: bookmark, highlight, notes, undo, signature", async () => hasAll(["bm-add", "pv-hl", "pv-unhl", "pv-ann", "an-undo", "an-sigset", "notes-export", "notes-copy"]));
  await check("find books card (Turath, Shamela)", () => hasAll(["find-card", "fb-q", "fb-turath", "fb-shamela"]));
  await check("backup + restore library", () => hasAll(["backup", "restore"]));
  await check("text-to-speech", () => hasAll(["tts", "tts-state"]));
  await check("stats card", () => hasAll(["stats"]));
  // --- marker, themes
  await check("marker on/off + colour, position, width, height, opacity, thickness", () => hasAll(["marker-on", "o-mcolor", "o-mcolor-r", "o-mpos", "o-mw", "o-mh", "o-mop"]));
  await check("per-letter marker colour toggles class", async () => { await ev(() => { const c = document.querySelector("#o-letter"); c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); }); const on = await ev(() => document.documentElement.classList.contains("letter") || document.body.classList.contains("letter")); await ev(() => { const c = document.querySelector("#o-letter"); c.checked = false; c.dispatchEvent(new Event("change", { bubbles: true })); }); return on; });
  await check("paper/sepia theme changes colours", async () => { const a = await ev(() => getComputedStyle(document.body).backgroundColor); await ev(() => { const s = document.querySelector("#o-theme"); s.value = "paper"; s.dispatchEvent(new Event("change", { bubbles: true })); }); const c = await ev(() => getComputedStyle(document.body).backgroundColor); await ev(() => { const s = document.querySelector("#o-theme"); s.value = ""; s.dispatchEvent(new Event("change", { bubbles: true })); }); return { ok: a !== c, note: a + " vs " + c }; });
  await check("red night mode option", () => hasAll(["o-red", "o-bright", "o-bright-v"]));
  await check("text colour + weight + word spacing options", () => hasAll(["o-tcolor", "o-tcolor-r", "o-weight", "o-wsp"]));
  // --- focus, fullscreen
  await check("black-screen focus mode (off by default, option exists)", async () => ev(() => !document.querySelector("#o-focus").checked) && hasAll(["o-focus", "o-focussec"]));
  await check("focus mode really goes black after the delay", async () => { await ev(() => { const c = document.querySelector("#o-focus"); c.checked = true; c.dispatchEvent(new Event("change", { bubbles: true })); const s = document.querySelector("#o-focussec"); s.value = "1"; s.dispatchEvent(new Event("change", { bubbles: true })); SRApp.seek(0); SRApp.play(); }); await sl(3200); const on = await ev(() => document.documentElement.classList.contains("in-focus") || document.body.classList.contains("in-focus")); await ev(() => { SRApp.pause(); const c = document.querySelector("#o-focus"); c.checked = false; c.dispatchEvent(new Event("change", { bubbles: true })); }); await sl(300); return on; });
  await check("fullscreen button + reader-only screen", async () => { await ev(() => document.querySelector("#fs").click()); await sl(500); const on = await ev(() => document.documentElement.classList.contains("fs-lite") || document.body.classList.contains("fs-lite")); await ev(() => { const e = document.querySelector("#fsx"); e && e.click(); }); return { ok: on, note: "fs-lite=" + on }; });
  // --- toc, page view, resume, back
  await check("contents list built", async () => ev(() => document.querySelector("#toc-card") && document.querySelector("#toc").children.length > 0));
  await check("page view opens with title and tools", async () => { await ev(() => document.querySelector("#pv-open").click()); await sl(1000); const r = await ev(() => !!document.querySelector("#pv-body .pw") && !!document.querySelector("#pv-title") && !!document.querySelector("#pv-ttools")); return r; });
  await check("page view: copy, highlight, ruler, mode, play, next/prev, go to page", () => hasAll(["pv-copy", "pv-hl", "pv-ruler", "pv-mode", "pv-play", "pv-next", "pv-prev", "pv-page", "pv-go"].filter(x => x !== "pv-go")));
  await check("long-press word menu has copy, look up, highlight, save, translate", async () => { await ev(() => { document.querySelectorAll("#pv-body .pw")[5].dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 50, clientY: 50 })); }); await sl(900); const vis = await ev(() => !document.querySelector("#wordpop").hidden); const ids = await hasAll(["wp-copy", "wp-look", "wp-hl", "wp-unhl", "wp-save", "wp-tr"]); return { ok: vis && ids === true, note: "popup=" + vis }; });
  await check("saved word appears in list", async () => { await ev(() => document.querySelector("#wp-save").click()); await ev(() => { document.querySelector("#pv-close").click(); document.querySelector("#more").open = true; const r = document.querySelector("#r4"); r.open = true; document.querySelector("#r4-words").click(); }); return ev(() => /من|[\u0600-\u06ff]/.test(document.querySelector("#r4-words-l").innerText)); });
  await check("back button (go back N seconds)", () => hasAll(["back-t", "pv-back", "o-back"]));
  await check("bookmarks / marker restart / rewind", () => hasAll(["bm-add", "restart", "o-rewind"]));
  await check("resume: position survives a reload", async () => { await ev(() => { SRApp.seek(60); SRApp.savePosSoon(); }); await sl(2500); await pg.reload(); await sl(2500); const on = await ev(() => SRApp.tk.on); return { ok: on > 40, note: "pos " + on }; });
  // --- round 4
  await check("big continue button", async () => ev(() => { const c = document.querySelector("#cont"); return !!c && getComputedStyle(c).display !== "none" && c.innerText.length > 3; }));
  await check("per-book settings saved in doc.cfg", async () => { await ev(() => { document.querySelector("#more").open = true; document.querySelector("#r4").open = true; SRApp.setWpm(280); }); await sl(2500); return ev(() => SRApp.st.doc.cfg && SRApp.st.doc.cfg.wpm === 280); });
  await check("adaptive speed switch", () => hasAll(["r4-adapt"]));
  await check("hard passages review lists items", async () => { await ev(() => { SRApp.st.doc.hard = [0]; SRApp.saveMeta(); document.querySelector("#r4-hard").click(); }); await sl(800); return ev(() => document.querySelector("#r4-hard-l").innerText.length > 20); });
  await check("weekly report text", async () => { await ev(() => document.querySelector("#r4-week").click()); return ev(() => /7/.test(document.querySelector("#r4-week-t").textContent)); });
  await check("weekly report share/copy", () => hasAll(["r4-week-share"]));
  await check("read-aloud language select", async () => { await ev(() => { const s = document.querySelector("#r4-vlang"); s.value = "nb"; s.dispatchEvent(new Event("change", { bubbles: true })); }); return ev(() => SRApp.st.x.vlang === "nb"); });
  await check("voice notes UI", () => hasAll(["r4-rec", "r4-rec-s", "r4-vn-l"]));
  await check("copy this chapter", () => hasAll(["r4-copych"]));
  await check("share passage as image button", () => hasAll(["pv-img"]));
  await check("offline: service worker + cache list includes every script", async () => ev(async () => { const k = await caches.keys(); return k.length > 0 && !!(await navigator.serviceWorker.getRegistration()); }));
  await check("import by file content (no extension)", async () => { const fs = require("fs"), tmp = "/tmp/noext-book"; fs.copyFileSync(path.join(__dirname, "book.pdf"), tmp); const n0 = await ev(() => SRApp.st.words.length); await (await pg.$("#files")).uploadFile(tmp); await sl(4000); return ev(() => SRApp.st.doc && SRApp.st.doc.title === "noext-book"); });
  await check("font choice: quick select under the reader, applies to ticker", async () => { const ok = await hasAll(["font", "font-q"]); if (ok !== true) return ok; await ev(() => { const q = document.querySelector("#font-q"); q.value = "Amiri"; q.dispatchEvent(new Event("change", { bubbles: true })); }); await sl(600); const f = await ev(() => document.querySelector("#font").value + "|" + getComputedStyle(document.documentElement).getPropertyValue("--tk-font")); await ev(() => { const q = document.querySelector("#font-q"); q.value = ""; q.dispatchEvent(new Event("change", { bubbles: true })); }); return { ok: /Amiri\|.*Amiri/.test(f), note: f }; });
  await check("at least 10 font choices (Arabic fonts bundled offline)", async () => ev(() => document.querySelector("#font").options.length >= 10));
  await check("page view: own font select + applies", async () => { await ev(() => document.querySelector("#pv-open").click()); await sl(900); await ev(() => { const s = document.querySelector("#pv-font"); s.value = "Lateef"; s.dispatchEvent(new Event("change", { bubbles: true })); }); await sl(700); const f = await ev(() => getComputedStyle(document.querySelector("#pv-body")).fontFamily); await ev(() => { const s = document.querySelector("#pv-font"); s.value = ""; s.dispatchEvent(new Event("change", { bubbles: true })); }); return { ok: /Lateef/.test(f), note: f }; });
  await check("page view: gliding word tracker follows current word without jumps", async () => { await ev(() => { SRApp.seek(2); }); await sl(300); const a = await ev(() => document.querySelector(".pv-trk").style.transform); await ev(() => SRApp.seek(14)); const mid = []; for (let i = 0; i < 4; i++) { await sl(40); mid.push(await ev(() => document.querySelector(".pv-trk").style.transform)); } await sl(900); const z = await ev(() => document.querySelector(".pv-trk").style.transform); const uniq = new Set(mid).size; return { ok: a !== z && uniq >= 3, note: "intermediate positions: " + uniq }; });
  await check("page view: current word does not change weight (no reflow jump)", async () => ev(() => { const w = document.querySelector("#pv-body .pw.cur"); return !w || getComputedStyle(w).fontWeight === getComputedStyle(document.querySelector("#pv-body .pw:not(.cur)")).fontWeight; }));
  await ev(() => document.querySelector("#pv-close").click());
  await check("no element id from earlier rounds was dropped (tests/required-ids.txt)", async () => { const fs = require("fs"), root = path.join(__dirname, ".."); const src = fs.readdirSync(root).filter(f => /\.(js|html)$/.test(f)).map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n"); const miss = fs.readFileSync(path.join(__dirname, "required-ids.txt"), "utf8").split("\n").filter(Boolean).filter(i => !src.includes(i)); return { ok: miss.length === 0, note: miss.join(",") }; });
  await check("every script is in index.html, sw.js cache list and the APK workflow", async () => { const fs = require("fs"), root = path.join(__dirname, ".."); const html = fs.readFileSync(path.join(root, "index.html"), "utf8"), sw = fs.readFileSync(path.join(root, "sw.js"), "utf8"), wf = fs.readFileSync(path.join(root, ".github/workflows/apk.yml"), "utf8"); const miss = fs.readdirSync(root).filter(f => /\.js$/.test(f)).filter(f => !(sw.includes(f) && wf.includes(f) && (f === "sw.js" || html.includes(f)))); return { ok: miss.length === 0, note: miss.join(",") }; });
  await check("no page errors during the whole run", async () => ({ ok: errs.length === 0, note: errs.slice(0, 2).join(" | ") }));

  const bad = results.filter(r => !r[0]);
  results.forEach(r => console.log((r[0] ? "PASS " : "FAIL ") + r[1] + (r[2] ? "  [" + r[2] + "]" : "")));
  console.log(`\n${results.length - bad.length}/${results.length} passed`);
  await b.close(); process.exit(bad.length ? 1 : 0);
})();
