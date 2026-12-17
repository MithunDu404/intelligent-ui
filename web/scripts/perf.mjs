// Measures the built page: load, idle cost, pointer, typing, an answer, scrolling.
// Run the server on the build with INTELLIGENT_UI_DEMO=1, then: node scripts/perf.mjs [address] [label]
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { chromium } from "playwright";

// DIST=<folder> serves the page from another build, with /api still from the server: to compare two builds on one server.
const DIST = process.env.DIST;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png", ".webmanifest": "application/manifest+json" };
async function serve(ctx) {
  if (!DIST) return;
  await ctx.route((u) => !u.pathname.startsWith("/api"), async (route) => {
    const path = new URL(route.request().url()).pathname;
    const file = join(DIST, path === "/" ? "index.html" : path);
    const body = await readFile(file).catch(() => null);
    if (!body) return route.continue();
    await route.fulfill({ body, contentType: TYPES[extname(file)] ?? "application/octet-stream" });
  });
}

const ADDRESS = process.argv[2] ?? "http://localhost:8020/";
const LABEL = process.argv[3] ?? "run";
const THEMES = (process.env.THEMES ?? "dark,light").split(",");
const SLOW = Number(process.env.SLOW ?? 4);

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"] });

async function cpu(cdp) {
  const { processInfo } = await cdp.send("SystemInfo.getProcessInfo");
  const by = {};
  for (const p of processInfo) by[p.type] = (by[p.type] ?? 0) + p.cpuTime;
  return by;
}
const diff = (a, b) => Object.fromEntries(Object.keys(b).map((k) => [k, +(b[k] - (a[k] ?? 0)).toFixed(3)]));

async function main(cdp) {
  const { metrics } = await cdp.send("Performance.getMetrics");
  return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
}

/** CPU seconds per wall second, per process, plus main-thread split and frames, while `act` runs for `ms`. */
async function window_(page, cdp, bcdp, ms, act = async () => {}) {
  await page.evaluate(() => {
    window.__f = []; window.__loaf = [];
    const tick = (t) => { window.__f.push(t); window.__raf = requestAnimationFrame(tick); };
    window.__raf = requestAnimationFrame(tick);
    window.__lo = new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__loaf.push(e.duration); });
    window.__lo.observe({ type: "long-animation-frame" });
  });
  const c0 = await cpu(bcdp), m0 = await main(cdp), t0 = Date.now();
  await act();
  const left = ms - (Date.now() - t0);
  if (left > 0) await page.waitForTimeout(left);
  const wall = (Date.now() - t0) / 1000;
  const c1 = await cpu(bcdp), m1 = await main(cdp);
  const f = await page.evaluate(() => {
    cancelAnimationFrame(window.__raf); window.__lo.disconnect();
    const g = window.__f.slice(1).map((t, i) => t - window.__f[i]);
    g.sort((a, b) => a - b);
    return { frames: window.__f.length, p50: g[Math.floor(g.length / 2)] ?? 0, p95: g[Math.floor(g.length * 0.95)] ?? 0, worst: g[g.length - 1] ?? 0, loaf: window.__loaf.length, loafMs: window.__loaf.reduce((a, b) => a + b, 0) };
  });
  const per = (k) => +((m1[k] - m0[k]) * 1000 / wall).toFixed(1);
  const c = diff(c0, c1);
  return {
    cpuPerSec: Object.fromEntries(Object.entries(c).map(([k, v]) => [k, +(v / wall).toFixed(3)])),
    mainMsPerSec: { task: per("TaskDuration"), script: per("ScriptDuration"), style: per("RecalcStyleDuration"), layout: per("LayoutDuration") },
    styleCount: Math.round((m1.RecalcStyleCount - m0.RecalcStyleCount) / wall), layoutCount: Math.round((m1.LayoutCount - m0.LayoutCount) / wall),
    fps: +(f.frames / wall).toFixed(1), frameP50: +f.p50.toFixed(1), frameP95: +f.p95.toFixed(1), frameWorst: +f.worst.toFixed(1), longFrames: f.loaf, longFrameMs: Math.round(f.loafMs),
  };
}

async function wiggle(page, ms) {
  const n = Math.round(ms / 16);
  for (let i = 0; i < n; i++) {
    const a = i / 30;
    await page.mouse.move(640 + 380 * Math.cos(a), 400 + 220 * Math.sin(a * 1.3));
    await page.waitForTimeout(16);
  }
}

async function typing(page) {
  await page.evaluate(() => {
    window.__ev = [];
    window.__eo = new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === "keydown" || e.name === "keypress" || e.name === "input" || e.name === "keyup") window.__ev.push(e.duration); });
    window.__eo.observe({ type: "event", durationThreshold: 0, buffered: false });
  });
  const box = page.getByRole("textbox", { name: "Your question" });
  await box.click();
  await box.pressSequentially("How many people live in the biggest cities of India", { delay: 40 });
  await page.waitForTimeout(300);
  const d = await page.evaluate(() => { window.__eo.disconnect(); const v = window.__ev.slice().sort((a, b) => a - b); return { n: v.length, p50: v[Math.floor(v.length / 2)], p95: v[Math.floor(v.length * 0.95)], worst: v[v.length - 1] }; });
  await box.fill("");
  return d;
}

const results = {};
for (const theme of THEMES) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.25 });
  await ctx.addInitScript((t) => { try { localStorage.setItem("iui-theme", t); } catch {} }, theme);
  await serve(ctx);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const bcdp = await browser.newBrowserCDPSession();
  await cdp.send("Performance.enable");
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  const r = {};

  const t0 = Date.now();
  await page.goto(ADDRESS, { waitUntil: "load" });
  await page.getByRole("textbox", { name: "Your question" }).waitFor();
  r.load = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime;
    const res = performance.getEntriesByType("resource");
    const kb = (re) => Math.round(res.filter((x) => re.test(x.name)).reduce((a, x) => a + x.transferSize, 0) / 1024);
    return { domContentLoaded: Math.round(nav.domContentLoadedEventEnd), loadEvent: Math.round(nav.loadEventEnd), fcp: Math.round(fcp), jsKB: kb(/\.js(\?|$)/), cssKB: kb(/\.css(\?|$)/), fontKB: kb(/\.woff2/), requests: res.length, domNodes: document.getElementsByTagName("*").length };
  });
  r.load.readyMs = Date.now() - t0;
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: false });
  await page.mouse.move(5, 5);
  await page.waitForTimeout(1500);

  r.startIdle = await window_(page, cdp, bcdp, 5000);
  r.startPointer = await window_(page, cdp, bcdp, 4000, () => wiggle(page, 4000));
  r.startTyping = await typing(page);

  // Two sample answers, measured while they stream and draw.
  const ask = async (q) => {
    const box = page.getByRole("textbox", { name: "Your question" });
    await box.fill(q); await box.press("Enter");
  };
  const t1 = Date.now();
  r.answer = await window_(page, cdp, bcdp, 6000, async () => {
    await page.getByRole("button", { name: /^What stands out\? Signups/ }).click();
    await page.locator(".figure").first().waitFor({ timeout: 30000 });
  });
  r.answer.firstVisualMs = null;
  await page.waitForTimeout(1500);
  await ask("Show a table of the five biggest cities in India");
  await page.waitForTimeout(6000);
  r.answerWall = Date.now() - t1;
  await page.mouse.move(5, 5);
  await page.waitForTimeout(1500);
  r.chatDom = await page.evaluate(() => document.getElementsByTagName("*").length);
  r.chatIdle = await window_(page, cdp, bcdp, 5000);
  r.chatPointer = await window_(page, cdp, bcdp, 4000, () => wiggle(page, 4000));
  r.chatScroll = await window_(page, cdp, bcdp, 3000, async () => {
    for (let i = 0; i < 90; i++) { await page.mouse.wheel(0, i % 30 < 15 ? 120 : -120); await page.waitForTimeout(16); }
  });
  r.chatTyping = await typing(page);

  await cdp.send("Emulation.setCPUThrottlingRate", { rate: SLOW });
  r.slowStartPointer = await (async () => {
    await page.getByRole("button", { name: "New chat" }).click().catch(() => {});
    await page.waitForTimeout(1000);
    return window_(page, cdp, bcdp, 4000, () => wiggle(page, 4000));
  })();
  r.slowTyping = await typing(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });

  results[theme] = r;
  await ctx.close();
}
const gl = await (async () => { const p = await browser.newPage(); const s = await p.evaluate(() => { const g = document.createElement("canvas").getContext("webgl"); const d = g?.getExtension("WEBGL_debug_renderer_info"); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : "none"; }); await p.close(); return s; })();
await browser.close();
console.log(JSON.stringify({ label: LABEL, gpu: gl, results }, null, 1));
