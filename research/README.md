# Intelligent UI: missing visuals research

Research for adding every visual that Intelligent UI can't show yet, written for a coding agent to implement. Each folder holds one implementation-ready report: libraries with versions, licences and measured sizes, the exact files to change, schema, router and prompt changes, what the model outputs, security, effort and acceptance criteria.

Written against `main` at commit `642f20c`, on 13 December 2026. Library versions are the latest on npm on that date; bundle sizes were measured with esbuild (minified, gzip -9) on that date. Re-check versions before installing.

Start with [`adding-a-component/`](adding-a-component/README.md): it is the checklist every other report relies on.

## Summary

Intelligent UI today shows six schema-checked visuals (bar chart, line chart, table, Mermaid diagram, Leaflet map with pins, KaTeX formula) plus a free-form widget that runs model-written HTML and JavaScript in a sandboxed iframe. That covers simple data and text answers, but nothing that moves, nothing in 3D, no real pictures or video, no code, and only two chart types.

The plan, in short:

1. **Fix the plumbing first** so every visual is reachable on a voice call and the widget sandbox can safely load real libraries (two small reports).
2. **Cheap wins with libraries already installed**: more ECharts chart types, more Mermaid diagram types, routes and areas on the Leaflet map, and a highlighted code block.
3. **New drawing abilities**: sanitised SVG illustrations, 2D animation, interactive function plots and geometry, real-scale timelines.
4. **Heavier media**: 3D scenes, real images, video and sound, network graphs.
5. **Specialised, last**: a 3D globe, molecules and sheet music.

Rule used throughout: the model writes **data**, not code or URLs, for anything rendered in the main page. Where a real-world lookup is needed (a road route, a photo, a video, a molecule), the model writes a name or query and the server resolves it. Free-form code stays in the sandboxed widget.

## The current app

| Layer | What it uses |
| --- | --- |
| Server | Python 3.13, FastAPI, Pipecat 1.18 voice bot (Deepgram speech-to-text, OpenRouter LLM, Cartesia or Sarvam text-to-speech) |
| Contracts | Pydantic component models in `server/schemas/components.py` → `schemas/visual_spec.schema.json` → generated TypeScript types; CI fails if the exported schema is stale |
| Choosing a visual | regex rules in `server/app/router.py`, then an LLM classifier on the text path only |
| Writing a spec | `OpenRouterSpecWriter` with strict JSON-schema structured outputs; streamed to the browser as JSON Patch (RFC 6902) operations, parsed incrementally with `jiter` |
| Browser | React 19, Vite 8, Ajv validation, a lazy-loading component registry with an error boundary per card |
| Tier 1 visuals | ECharts 6 (bar, line; SVG renderer), own `TableView`, Mermaid 12 (`securityLevel: "strict"`), Leaflet 1.9.4 with OpenStreetMap tiles (circle markers only), KaTeX |
| Tier 2 widget | model-written HTML/JS in `<iframe sandbox="allow-scripts">` with a CSP allowing inline scripts and `cdn.jsdelivr.net`, no network (`connect-src 'none'`), forced light colour scheme |
| Server-side rendering | Vega-Lite (Altair + vl-convert) and ECharts SSR for static chart images |

### Things found in the code that the reports fix

- **Widgets do appear on voice calls.** `route_for_voice` in `server/bot.py` maps the `code` and `widget` hints to a widget. (An earlier assumption that they never show on voice was wrong.)
- **On voice, `kind_hint: "auto"` has no classifier fallback**, so anything the regex rules miss shows nothing. See [`voice-routing/`](voice-routing/README.md).
- **The `code` hint becomes a widget**, because there is no code component. See [`code-block/`](code-block/README.md).
- **The `bar` rule matches any "by" or "per"**, so a request like "explain how glass is made by hand" becomes a bar chart. See [`voice-routing/`](voice-routing/README.md).
- **Voice cards never leave the streaming state cleanly**: `web/src/App.tsx` (around line 93) sets `streaming: false` on every voice update because voice has no `ui.done` message. See [`voice-routing/`](voice-routing/README.md).
- **The main page has no Content Security Policy.** See [`widget-sandbox/`](widget-sandbox/README.md).
- **OpenStreetMap's tile policy** needs attribution, a valid Referer and no heavy use; a public launch needs a tile provider. See [`map-routes-areas/`](map-routes-areas/README.md).

## Reports

| # | Report | What it adds | New libraries (gzip, measured) | Effort |
| --- | --- | --- | --- | --- |
| 0 | [adding-a-component](adding-a-component/README.md) | the checklist for any new visual | none | n/a |
| 1 | [voice-routing](voice-routing/README.md) | classifier fallback on voice, new kind hints, `ui.done` | none | S |
| 2 | [widget-sandbox](widget-sandbox/README.md) | pinned libraries (three, GSAP, Motion, D3, Rough.js, JSXGraph, KaTeX) via import map, theme in the frame, main-page CSP | none in the bundle (CDN, pinned) | M |
| 3 | [charts](charts/README.md) | pie, scatter, heatmap, radar, gauge, funnel, sankey, treemap, box plot, candlestick; stacked/grouped/horizontal bars, area lines | ECharts already installed (+~55 KB for ten series types) | M |
| 3 | [code-block](code-block/README.md) | syntax-highlighted code with line highlights and notes | Shiki core + JS engine ~60 KB, ~5–15 KB per language | S–M |
| 3 | [diagram-types](diagram-types/README.md) | class, state, ER, journey, gantt, quadrant, git graph, mind map, timeline, block, packet, kanban | Mermaid already installed | S |
| 3 | [map-routes-areas](map-routes-areas/README.md) | real road routes, lines, areas, labelled pins, geocoding | none on the client; OSRM or openrouteservice on the server | M |
| 4 | [svg-illustrations](svg-illustrations/README.md) | model-drawn labelled illustrations, sanitised and shown as images | DOMPurify ~12 KB | M |
| 5 | [2d-animation](2d-animation/README.md) | step-by-step animated scenes with controls and captions; Lottie for curated clips | Motion ~29 KB (or none, with the Web Animations API) | M |
| 5 | [interactive-math](interactive-math/README.md) | function plots with sliders, tangents and areas; draggable geometry | Mafs ~93 KB, mathjs parse subset ~91 KB | M |
| 6 | [3d-views](3d-views/README.md) | declarative 3D scenes, 3D charts, vetted 3D models | three.js ~135 KB (scene subset) | L |
| 7 | [images-and-galleries](images-and-galleries/README.md) | real, openly licensed photos with attribution | none on the client; Wikimedia Commons and Openverse on the server | M |
| 8 | [video-and-audio](video-and-audio/README.md) | YouTube (privacy mode, click to load), Commons video and audio, generated tones | none | S–M |
| 9 | [network-graphs](network-graphs/README.md) | relationship networks with force layout and neighbour highlighting | Cytoscape.js ~140 KB | M |
| 10 | [timelines](timelines/README.md) | real-scale timelines with lanes, BCE dates and deep time | none (own SVG component) | S–M |
| 11 | [globe](globe/README.md) | 3D Earth with points and arcs | globe.gl ~575 KB (includes three) | M |
| 12 | [science-and-music](science-and-music/README.md) | 2D/3D molecules, sheet music with playback | SmilesDrawer ~59 KB, 3Dmol ~163 KB, abcjs ~149 KB | M |

Every new library is loaded with a dynamic `import()` inside its view, so none of them adds to the first page load; each one loads only when a card of that type appears.

## Build order

**Phase 0: foundations.** [voice-routing](voice-routing/README.md), then [widget-sandbox](widget-sandbox/README.md). Everything after this depends on visuals being reachable on voice and on the sandbox being a safe fallback.

**Phase 1: quick wins.** [charts](charts/README.md), [code-block](code-block/README.md), [diagram-types](diagram-types/README.md), [map-routes-areas](map-routes-areas/README.md). Mostly libraries already installed; the biggest jump in what the app can answer for the least work.

**Phase 2: drawing and motion.** [svg-illustrations](svg-illustrations/README.md), [2d-animation](2d-animation/README.md), [interactive-math](interactive-math/README.md), [timelines](timelines/README.md).

**Phase 3: media and 3D.** [3d-views](3d-views/README.md), [images-and-galleries](images-and-galleries/README.md), [video-and-audio](video-and-audio/README.md), [network-graphs](network-graphs/README.md). Images, video and routes share one pattern (model writes a query, server resolves and proxies); build that helper once.

**Phase 4: specialised.** [globe](globe/README.md), [science-and-music](science-and-music/README.md).

Within a phase the reports are independent and can be built in parallel, except that `3d-views`, `globe` and the 3D part of `science-and-music` share a WebGL context budget and fallback (described in `3d-views`).

## Cross-cutting rules

- **No `eval` in the main page.** Built bundles were checked: function-plot, JSXGraph and full lottie-web contain `new Function` or `eval`, so they stay inside the sandbox (or are replaced: mathjs for formulas, `lottie_light` for Lottie).
- **The model never writes URLs** for the main page. Images, video, routes, 3D models, molecules and soundfonts come from the server or the app's own origin.
- **Self-host fonts, textures, soundfonts and WASM** so a card never contacts a third party unasked; this also lets the main-page CSP stay strict.
- **Reduced motion**: every animated view respects `prefers-reduced-motion`.
- **Accessibility**: every canvas or WebGL view has an `aria-label` and a text alternative (a list or table of the same data).
- **Strict structured outputs**: all fields required, optional fields nullable, enums as `Literal`, no min/max keywords, shallow nesting (see `adding-a-component`). Check that tuple types (`tuple[float, float]`) export to a schema the provider's strict mode accepts; where not, use two named fields.

## Sources

Library facts come from each package's npm metadata and README, and from the vendors' documentation pages cited in each report (Wikimedia API etiquette, Openverse API, OpenStreetMap tile policy, OSRM demo server policy, YouTube API terms and privacy-enhanced mode, PubChem PUG REST, Mermaid syntax reference, mathjs security notes, the NVD entry for CVE-2025-12735 in expr-eval). Sizes and `eval` checks were measured directly on 13 December 2026.
