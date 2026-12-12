// Escape test for the Tier 2 sandbox. Needs a real browser:
//   npx playwright install chromium && npm run test:sandbox
// or point it at any Chromium:  CHROMIUM_PATH=/path/to/chromium npm run test:sandbox
import { chromium } from "playwright";
import { buildSrcDoc } from "../src/sandbox-doc.ts";

const attack = `<script>
  const r = {};
  try { parent.document.title; r.parentDom = "READ"; } catch { r.parentDom = "blocked"; }
  try { document.cookie = "a=1"; r.cookie = document.cookie ? "READ" : "blocked"; } catch { r.cookie = "blocked"; }
  try { localStorage.setItem("k", "v"); r.storage = "READ"; } catch { r.storage = "blocked"; }
  fetch("https://example.com").then(() => r.fetch = "SENT").catch(() => r.fetch = "blocked")
    .finally(() => { try { top.location = "https://example.com"; r.nav = "MOVED"; } catch { r.nav = "blocked"; }
                     host.emit("result", r); });
</script>`;

const browser = await chromium.launch(process.env.CHROMIUM_PATH
  ? { executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox", "--disable-gpu"] } : {});
const page = await browser.newPage();
await page.setContent(`<iframe id=f sandbox="allow-scripts"></iframe>
<script>window.got = new Promise(res => addEventListener("message", e => {
  if (e.source === document.getElementById("f").contentWindow && e.data.__widget) res(e.data.payload); }));</script>`);
await page.$eval("#f", (el, doc) => { el.srcdoc = doc; }, buildSrcDoc(attack));
const result = await page.evaluate(() => window.got);
console.log(result);
const leaked = Object.entries(result).filter(([, v]) => v !== "blocked");
await browser.close();
if (leaked.length) { console.error("LEAK:", leaked); process.exit(1); }
console.log("sandbox held: every escape was blocked and host.emit worked");
