import { CHART_COLORS, type Theme } from "./theme.ts";

// Tier 2: model-written HTML/JS runs here. The iframe has an opaque origin
// (no allow-same-origin), so it cannot read our cookies, storage or DOM.
const CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data:",
  "connect-src 'none'",                                      // no fetch, XHR or WebSocket out
  "form-action 'none'",
  "base-uri 'none'",
].join("; ");

const BRIDGE = `<script>
  window.host = { reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches, emit: function (name, payload) { parent.postMessage({ __widget: true, name: name, payload: payload }, "*"); } };
  window.addEventListener("message", function (e) {
    if (!e.data) return;
    if (e.data.__data) window.dispatchEvent(new CustomEvent("hostdata", { detail: e.data.__data }));
    if (e.data.__theme) document.documentElement.dataset.theme = e.data.__theme;
    if (e.data.__fonts) e.data.__fonts.forEach(function (f) { new FontFace("Anek", f.data, f.descriptors).load().then(function (x) { document.fonts.add(x); }); });
  });
  // Tell the page how tall the widget is, so its frame fits without a scrollbar.
  addEventListener("load", function () {
    var send = function () { parent.postMessage({ __widget_height: Math.ceil(document.body.getBoundingClientRect().height) }, "*"); };
    send(); if (window.ResizeObserver) new ResizeObserver(send).observe(document.body);
  });
</script>`;

const tokens = (theme: Theme) => {
  const c = CHART_COLORS[theme];
  return `[data-theme=${theme}]{color-scheme:${theme};--ink:${c.text};--muted:${c.muted};--quiet:${c.muted};--rule:${c.grid};--border:${c.border};--surface:${c.surface};--page:${c.page};--mark:${c.palette[0]};--soft:${c.soft}}`;
};

// The app's look for plain elements, so a widget that only writes markup already fits in. The server's
// widget prompt (server/app/spec_writer.py) names these variables.
const LOOK = `<style>${tokens("light")}${tokens("dark")}
*{box-sizing:border-box}html{background:var(--surface)}
body{margin:0;padding:20px;font:16px/1.5 Anek,system-ui,sans-serif;color:var(--ink);background:var(--surface);font-variant-numeric:tabular-nums}
h1,h2,h3{font-size:17px;line-height:1.35;margin:0 0 12px;font-weight:600}p{margin:0 0 12px}label{color:var(--muted);font-size:14px}
input,select,textarea{font:inherit;color:inherit;background:var(--surface);border:1px solid var(--border);border-radius:6px;min-height:44px;padding:8px 12px 5px;max-width:100%}
input[type=range],input[type=checkbox],input[type=radio]{accent-color:var(--mark);padding:0}input[type=checkbox],input[type=radio]{min-height:0;width:18px;height:18px}
button{font:inherit;font-weight:600;min-height:44px;padding:8px 16px 5px;border-radius:6px;border:1px solid var(--ink);background:var(--ink);color:var(--surface);cursor:pointer}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:10px 0;border-bottom:1px solid var(--rule)}th{font-weight:500;font-size:14px;color:var(--muted)}
:focus-visible{outline:2px solid var(--ink);outline-offset:2px}</style>`;

export function buildSrcDoc(code: string, theme: Theme = "light") {
  return `<!doctype html><html data-theme="${theme}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">${BRIDGE}${LOOK}</head><body>${code}</body></html>`;
}
