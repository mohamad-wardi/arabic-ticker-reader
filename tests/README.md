# Feature checklist

Run before every release: `node tests/checklist.js [url]` (needs puppeteer-core and Chrome; start `python3 -m http.server 8124` in the repo root first).
Each line is a feature the user asked for. A FAIL means a feature was lost or broke. Add a line for each new feature, and add its element ids to `required-ids.txt`.
