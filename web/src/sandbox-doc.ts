// Tier 2: model-written HTML/JS runs here. The iframe has an opaque origin
// (no allow-same-origin), so it cannot read our cookies, storage or DOM.
const CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline' https://cdn.jsdelivr.net",   // pinned library CDN only
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data:",
  "connect-src 'none'",                                      // no fetch, XHR or WebSocket out
  "form-action 'none'",
  "base-uri 'none'",
].join("; ");

const BRIDGE = `<script>
  window.host = { emit: function (name, payload) { parent.postMessage({ __widget: true, name: name, payload: payload }, "*"); } };
  window.addEventListener("message", function (e) { if (e.data && e.data.__data) window.dispatchEvent(new CustomEvent("hostdata", { detail: e.data.__data })); });
</script>`;

export function buildSrcDoc(code: string) {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">${BRIDGE}</head><body>${code}</body></html>`;
}
