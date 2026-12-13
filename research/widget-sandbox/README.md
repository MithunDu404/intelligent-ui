# Widget sandbox upgrade: pinned libraries, theme and a safer CSP

**Priority: 2 (foundation for SVG, animation, 3D and anything free-form). Effort: M.**

## Summary

The Tier 2 widget can already run any library from `cdn.jsdelivr.net`, because the CSP in `web/src/sandbox-doc.ts` allows `script-src 'unsafe-inline' https://cdn.jsdelivr.net`. In practice the model never uses one, because `WIDGET_SYSTEM` in `server/app/spec_writer.py` says "no external requests". Three changes turn the widget into the escape hatch for 3D, animation and rich drawing:

1. **A pinned library list.** Narrow the CSP from "all of jsDelivr" to exact package versions, ship an import map, and tell the model which names it may import.
2. **Theme and size.** Pass light or dark mode and the app's colours into the frame, instead of forcing `color-scheme: light`.
3. **A defensive page CSP** for the main app, so a future bug in a Tier 1 view cannot run injected script.

## Current behaviour (verified in code)

| Item | Today | Where |
| --- | --- | --- |
| Frame | `<iframe sandbox="allow-scripts" srcDoc=...>`; opaque origin | `web/src/SandboxFrame.tsx` |
| Scripts | inline, plus anything under `https://cdn.jsdelivr.net` | `sandbox-doc.ts` `CSP` |
| Network | `connect-src 'none'`, `form-action 'none'` | same |
| Images | `img-src data: blob:` only | same |
| Fonts | `font-src data:` only | same |
| Styles | `style-src 'unsafe-inline'`; external stylesheets blocked | same |
| Theme | forced light: `html{color-scheme:light}` and a white body | `BRIDGE` in `sandbox-doc.ts` |
| Host bridge | `host.emit(name, payload)`; `hostdata` event; auto height via `ResizeObserver`, clamped to 120 to 900 px | same, `SandboxFrame.tsx` |
| Prompt | "no external requests ... Keep it under 150 lines" | `WIDGET_SYSTEM` |
| Main page CSP | none | `web/index.html`, `server/app/main.py` |

Risk in today's setup: "all of jsDelivr" means the widget can load any npm package or GitHub file jsDelivr mirrors, including one an attacker publishes. The frame is sandboxed, so the damage is limited to what the frame can do (draw a fake login form, mine CPU, phish through text), but a pinned list removes the whole class.

## The pinned library set

Each library below is MIT, Apache-2.0 or BSD unless noted. Sizes are gzip, measured 13 Dec 2026 (see `research/adding-a-component/`).

| Import name | Package and version | Why | gzip |
| --- | --- | --- | --- |
| `three` | `three@0.187.0` (`build/three.module.min.js`) | 3D scenes | ~185 KB full; ~135 KB with only scene, camera, meshes, lights and controls |
| `three/addons/` | `three@0.187.0/examples/jsm/` | `OrbitControls`, `GLTFLoader`, `TextGeometry` | small, per file |
| `gsap` | `gsap@3.15.1` | timeline animation, SVG morphing, text effects | ~27 KB |
| `motion` | `motion@15.0.2` | lightweight `animate()` with springs | ~29 KB |
| `d3` | `d3@7.9.2` (ISC) | custom SVG charts, force layouts, geo projections | ~92 KB full; ~15 KB for selection, scale and force |
| `roughjs` | `roughjs@4.6.6` | hand-drawn sketch style | ~8 KB |
| `jsxgraph` | `jsxgraph@1.14.4` (MIT or LGPL-3.0) | geometry constructions, sliders | ~251 KB |
| `katex` | same version as `web/package.json` | maths inside a widget | ~74 KB plus fonts |

Licence notes:
- **GSAP** uses the "Standard no charge" licence, not an OSI licence. Since Webflow's acquisition (announced 30 Apr 2025) all of GSAP, including the former Club plugins such as SplitText, is free for commercial use ([Webflow](https://webflow.com/blog/gsap-becomes-free)). It is safe to load at runtime from a CDN; read [gsap.com/standard-license](https://gsap.com/community/standard-license/) before redistributing it inside a product that competes with Webflow.
- **JSXGraph** is dual-licensed; loading it from a CDN at runtime under MIT is fine.

### CSP with paths

CSP host sources may include a path, and a path ending in `/` matches everything below it. Replace the jsDelivr entry with one source per package:

```ts
const LIBS = {
  three: "https://cdn.jsdelivr.net/npm/three@0.187.0/",
  gsap: "https://cdn.jsdelivr.net/npm/gsap@3.15.1/",
  motion: "https://cdn.jsdelivr.net/npm/motion@15.0.2/",
  d3: "https://cdn.jsdelivr.net/npm/d3@7.9.2/",
  roughjs: "https://cdn.jsdelivr.net/npm/roughjs@4.6.6/",
  jsxgraph: "https://cdn.jsdelivr.net/npm/jsxgraph@1.14.4/",
  katex: "https://cdn.jsdelivr.net/npm/katex@0.19.1/",   // match web/package.json
} as const;

const CSP = [
  "default-src 'none'",
  `script-src 'unsafe-inline' ${Object.values(LIBS).join(" ")}`,
  `style-src 'unsafe-inline' ${LIBS.katex}`,      // KaTeX's stylesheet
  "img-src data: blob:",
  `font-src data: ${LIBS.katex}`,                  // KaTeX's woff2 fonts
  "connect-src 'none'",
  "worker-src blob:",          // three.js and some loaders use blob workers
  "form-action 'none'",
  "base-uri 'none'",
].join("; ");
```

Keep the list in one TypeScript file (`web/src/widget-libs.ts`) and generate the Python prompt text from a JSON copy (`schemas/widget_libs.json`) so server and browser agree. Add a CI check that each URL returns 200 (run weekly, not on every push).

Note that ES module imports inside the loaded library (for example `three/addons` importing `three`) are resolved through the import map below, so they stay on allowed paths.

### Import map

Prepend to the frame document, before the model's code:

```html
<script type="importmap">
{ "imports": {
  "three": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.min.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/",
  "gsap": "https://cdn.jsdelivr.net/npm/gsap@3.15.1/+esm",
  "motion": "https://cdn.jsdelivr.net/npm/motion@15.0.2/+esm",
  "d3": "https://cdn.jsdelivr.net/npm/d3@7.9.2/+esm",
  "roughjs": "https://cdn.jsdelivr.net/npm/roughjs@4.6.6/+esm",
  "jsxgraph": "https://cdn.jsdelivr.net/npm/jsxgraph@1.14.4/+esm"
} }
</script>
```

The import map is an inline script, so the existing `'unsafe-inline'` covers it. jsDelivr's `+esm` endpoint rewrites bare imports inside the package to other `/npm/...` URLs; those must also fall under an allowed path, so test each library in Playwright. If a `+esm` build pulls a dependency from another package, either add that package's pinned path or use the package's own ESM file (as for `three`).

Optional hardening: add Subresource Integrity. Recent browsers accept an `integrity` section in import maps; check support in the browsers you target, then pin SHA-384 hashes generated at build time. Do it once the list is stable.

### Self-hosting instead of a CDN

If the app must work offline or behind a firewall, copy the same files into `web/public/widget-libs/` at build time (a small script that copies from `node_modules`) and serve them from the app's own origin. Because the frame has an opaque origin, the CSP must name the app's absolute origin (for example `https://app.example.com/widget-libs/`), and the files must be served with `Access-Control-Allow-Origin: *` for module scripts to load into an opaque-origin document. Start with jsDelivr; switch when needed.

## Theme and size

Replace the forced light style in `BRIDGE` with CSS variables and a theme message:

```html
<style>
:root{color-scheme:light dark;--bg:#fff;--fg:#1c1d22;--muted:#5d6070;--accent:#5b5bd6;--grid:#e6e6ef;
      --palette-1:#5b5bd6;--palette-2:#12a594;--palette-3:#e5484d;--palette-4:#f5a524;--palette-5:#8e4ec6}
:root[data-theme=dark]{--bg:#0f1015;--fg:#ececf1;--muted:#a0a3b1;--grid:#2a2b36}
body{margin:0;padding:16px;font:15px/1.5 system-ui,sans-serif;color:var(--fg);background:var(--bg)}
</style>
<script>
addEventListener("message", e => {
  if (e.data && e.data.__theme) {
    document.documentElement.dataset.theme = e.data.__theme.mode;
    for (const [k, v] of Object.entries(e.data.__theme.vars || {})) document.documentElement.style.setProperty(k, v);
    dispatchEvent(new CustomEvent("hosttheme", { detail: e.data.__theme }));
  }
});
</script>
```

- `SandboxFrame` posts `{ __theme: { mode, vars } }` on load and whenever `useTheme()` changes. Take `vars` from `CHART_COLORS[theme]` in `web/src/theme.ts` so widgets match charts.
- Tell the model: "Use the CSS variables `--bg`, `--fg`, `--muted`, `--accent`, `--grid` and `--palette-1` to `--palette-5`; never hard-code colours. Listen for the `hosttheme` event if you draw on a canvas."
- Size: keep the `ResizeObserver` height report. For canvas and WebGL widgets, give a fixed aspect ratio instead: `host.size({ aspect: 16/9 })` sets the frame height from its width. Raise the 900 px cap only for an explicit `host.size({ height })` up to 1200 px.
- Add `host.reducedMotion` (a boolean the host sends with the theme) so animation widgets can respect `prefers-reduced-motion`.

## New widget prompt

Replace `WIDGET_SYSTEM` with something like:

```
You write one small, self-contained interactive HTML widget. It runs in a sandboxed iframe with no network:
no fetch, no forms, no external images or fonts. You may import ONLY these modules with
<script type="module">: three, three/addons/..., gsap, motion, d3, roughjs, jsxgraph.
Prefer plain SVG and CSS for simple drawings; use three only for 3D, gsap or motion only for animation.
Use the CSS variables --bg --fg --muted --accent --grid --palette-1..5 for every colour.
Respect host.reducedMotion: show the final frame when it is true.
Report what the user did with host.emit(name, payload). Keep it under 200 lines.
Images must be inline SVG or data: URLs you draw yourself.
```

Add a few-shot example per library to the demo specs (`DEMO_SPECS`) so demo mode exercises the import map.

## Main page CSP (defence in depth)

The app page has no CSP today. Add one through a `<meta http-equiv>` in `web/index.html` or a header in `server/app/main.py`:

```
default-src 'self';
script-src 'self';                       (Vite dev needs 'unsafe-eval'; set this only in the production build)
style-src 'self' 'unsafe-inline';        (ECharts, Leaflet and KaTeX set inline styles)
img-src 'self' data: blob: https://tile.openstreetmap.org;
connect-src 'self';
frame-src 'self' https://www.youtube-nocookie.com;   (only if research/video-and-audio lands)
worker-src 'self' blob:;
object-src 'none'; base-uri 'none'
```

Remove the inline theme script in `web/index.html` or give it a hash. Test every Tier 1 view under this CSP: any library that uses `new Function` will break, which is the point (see `research/interactive-math/`).

## Files to change

| File | Change |
| --- | --- |
| `web/src/widget-libs.ts` | new: the pinned list, import map builder |
| `schemas/widget_libs.json` | new: the same list for the server prompt |
| `web/src/sandbox-doc.ts` | path-scoped CSP, `worker-src blob:`, import map, theme bridge, `host.size`, `host.reducedMotion` |
| `web/src/SandboxFrame.tsx` | post theme on load and on change; aspect-ratio sizing |
| `server/app/spec_writer.py` | new `WIDGET_SYSTEM` built from `widget_libs.json`; demo widgets for three and gsap |
| `web/index.html`, `server/app/main.py` | production page CSP |
| `web/test/sandbox.spec.mjs` | tests below |

## Acceptance criteria (Playwright, `web/test/sandbox.spec.mjs`)

- A widget that imports `three` renders a spinning cube (pixel check on the canvas is not blank).
- A widget that imports `gsap` animates an SVG element's `transform`.
- A widget that loads `https://cdn.jsdelivr.net/npm/lodash@4/lodash.min.js` is blocked (CSP violation event fires).
- `fetch("https://example.com")` still fails; `top.location = ...` still fails; `parent.document` still throws.
- Switching the app to dark mode changes the widget's `--bg` without reloading the frame.
- With reduced motion on, `host.reducedMotion` is `true` inside the frame.
