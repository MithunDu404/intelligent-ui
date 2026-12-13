# Playbook: adding a visual to Intelligent UI

Every report in `research/` points back here. Follow this checklist for any new **Tier 1** visual (a schema-checked React component) or any change to the **Tier 2** widget sandbox. Written against `main` at commit `642f20c` (13 Dec 2026).

## How a visual flows today

```
text  -> POST /api/visualize (server/app/text_api.py) -> pick_component() -> spec writer -> PatchStreamer -> SSE
voice -> Pipecat LLM calls show_visual (server/app/ui_bridge.py) -> route_for_voice() (server/bot.py) -> spec writer -> RTVI
browser: VisualStore (web/src/store.ts) applies RFC 6902 patches -> VisualCard -> registry (Tier 1) or SandboxFrame (Tier 2)
```

- The **spec writer** (`server/app/spec_writer.py`) asks an OpenRouter model for strict `json_schema` output built from the Pydantic model, so every streamed chunk is a prefix of valid JSON.
- `PatchStreamer` (`server/schemas/streamer.py`) parses partial JSON with `jiter` (`partial_mode="on"`, so a string appears only once its closing quote arrives) and emits `ui.render` then `ui.patch` envelopes. Envelopes above 12 KB (`INLINE_LIMIT`) go by reference on the text path only (`envelope_or_ref`); the voice path sends everything inline over RTVI.
- The browser validates the full spec with Ajv against `web/src/visual_spec.schema.json`. An invalid spec shows a skeleton while streaming and "This visual could not be shown." when done.

## Tier 1 checklist (a new `component`)

Do every step; CI (`.github/workflows/ci.yml`) runs `pytest`, `npm run build`, `npm test` and `npm run test:sandbox`.

1. **Schema** — `server/schemas/components.py`
   - Add a `class Xxx(Strict)` with `component: Literal["xxx"]` and a `title: str`.
   - Rules that keep strict mode working on every provider: every field is required; optional values are `T | None` (nullable but present); no `dict` with free keys; enums as `Literal[...]`; no numeric `minimum`/`maximum` (some providers reject them — clamp in the view instead); keep nesting shallow (≤ 4 levels).
   - Add the class to the `VisualSpec` union and to the `COMPONENTS` tuple.
   - Run `python -m schemas.export ../schemas` from `server/` (writes `schemas/visual_spec.schema.json`; CI fails if the committed file differs), then `npm run gen-types` in `web/` (copies the schema and regenerates `web/src/visual-spec.gen.ts`). `schemas/strict_check.py` fails the export if the schema breaks strict-mode rules.
2. **Router** — `server/app/router.py`
   - Add a regex rule to `RULES` (order matters: first match wins; put specific rules before the broad `bar` rule, which matches "by" and "per").
   - Add a kind hint to `HINTS` if the voice/text UI should offer it, and to the `kind_hint` enum in `SHOW_VISUAL_SCHEMA` (`server/app/ui_bridge.py`) and `Kind` in `server/app/text_api.py`.
   - Add the component to `CLASSIFY_SYSTEM` in `spec_writer.py` with a one-line "use when" so the LLM classifier can pick it.
3. **Writer guidance** — `server/app/spec_writer.py`
   - `SPEC_SYSTEM` is shared by all Tier 1 components. Add one sentence per new component only when the schema alone is not enough (for example "For code, put the code verbatim; never abbreviate with ...").
   - Add a canned spec to `DEMO_SPECS` so demo mode (no key) can show it.
4. **View** — `web/src/components/XxxView.tsx`
   - Default export `({ spec }: { spec: Xxx })`. Lazy-load heavy libraries inside `useEffect` with `await import(...)` (see `MapView.tsx`) or at module top for tree-shaken ECharts pieces (see `BarChartView.tsx`). The registry already wraps every view in `Suspense` and an error boundary.
   - Follow the theme: read `useTheme()` and `CHART_COLORS` from `web/src/theme.ts`; never hard-code colours.
   - Set model text with `textContent` or React text nodes. Never `dangerouslySetInnerHTML` model text. The only innerHTML today is Mermaid's own DOMPurify-sanitised SVG.
   - Provide a screen-reader fallback (`aria-label` on the figure, a visually hidden list or table of the data, as `MapView` does).
   - Respect `prefers-reduced-motion` for anything that animates.
   - Clean up in the effect's return (dispose charts, remove maps, cancel animation frames).
5. **Registry** — `web/src/registry.tsx`: add `xxx: lazy(() => import("./components/XxxView.tsx"))`. TypeScript will complain until the generated types include the new `component`.
6. **Skeleton and meta** — `web/src/Skeleton.tsx` (a shape for the placeholder) and `COMPONENT_META` in `web/src/icons.tsx` (icon and label). Add an example to `EXAMPLES` and, if it is a kind, to `KINDS` in `web/src/App.tsx`.
7. **Voice prompt** — `SYSTEM_PROMPT` in `server/bot.py` lists what visuals exist; add the new kind in plain words.
8. **Tests**
   - `server/tests/test_schemas.py`: the demo spec validates; a spec with an extra key fails.
   - `server/tests/test_router.py`: at least two intents route to the component and one near-miss does not.
   - `web/test/views.test.tsx`: the view renders the demo spec in jsdom without throwing (mock WebGL/canvas libraries).
   - `web/test/registry.test.tsx`: the registry has an entry for every `component` in the schema.

## Tier 2 (widget) checklist

The widget is model-written HTML and JavaScript. It must only ever run in `SandboxFrame` (`sandbox="allow-scripts"`, no `allow-same-origin`) with the CSP in `web/src/sandbox-doc.ts`. Changes to it:

1. Edit the CSP and bridge in `web/src/sandbox-doc.ts`.
2. Edit `WIDGET_SYSTEM` in `server/app/spec_writer.py` so the model knows what is allowed.
3. Extend `web/test/sandbox.spec.mjs` (Playwright) with a test that proves what is now allowed works and what must stay blocked is still blocked (fetch, top navigation, parent DOM access, cookies).

See `research/widget-sandbox/` for the planned upgrade (pinned libraries, theme, import maps).

## Choosing Tier 1 or Tier 2

| Choose Tier 1 when | Choose Tier 2 when |
| --- | --- |
| The visual is data the model can describe in a small JSON shape | The visual needs logic, free-form drawing or interaction the schema can't describe |
| It must look consistent and follow the theme | A one-off look is fine |
| It must work for screen readers and print/SSR | Best-effort accessibility is acceptable |
| The library is safe to run in the main page | The library runs untrusted code (`new Function`, `eval`) or needs model-written JS |

A library that compiles strings with `new Function` or `eval` (for example `function-plot`) must not receive model-written strings in the main page. Either parse the input with a safe parser first or render it inside a sandboxed frame. Each report says which applies.

## Effort scale used in the reports

- **S**: up to 1 day for one developer or coding agent, including tests.
- **M**: 2 to 4 days.
- **L**: 1 to 2 weeks.

## Bundle sizes

Sizes in these reports were measured on 13 Dec 2026 by bundling a minimal import with esbuild (`--bundle --minify`, React external) and gzipping at level 9. They are for comparison; Vite's numbers will differ slightly. Every heavy library is loaded lazily, so it costs nothing until a visual of that kind first appears.
