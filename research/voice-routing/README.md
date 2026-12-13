# Voice routing: making every visual reachable on a call

**Priority: 1 (do first). Effort: S. No new dependencies.**

## Summary

Widgets already show on voice calls: `server/bot.py` wraps the router in `route_for_voice`, which sends the `code` and `widget` hints to the sandboxed widget. The real gaps are elsewhere:

1. **`auto` with no keyword match shows nothing on voice.** The text path falls back to the LLM classifier (`pick_component` in `server/app/text_api.py`); the voice path does not, so "show me how photosynthesis works" with `kind_hint: "auto"` returns `{"shown": false, "reason": "no visual fits"}` unless a regex happens to match.
2. **`code` becomes a widget.** There is no code component, so code the bot wants to show is written as an HTML page. Once `research/code-block/` lands, `code` must route there.
3. **The two paths route differently.** `pick_component` (text) and `route_for_voice` (voice) duplicate logic. Every new component in these reports would have to be added twice.
4. **The bar rule is too greedy.** `\b(by|per|breakdown|top \d+|ranking|share)\b` matches ordinary speech ("drive by the river", "per person"), so many voice intents become bar charts even when a map or table fits better.
5. **The voice model does not know the new kinds.** `SHOW_VISUAL_SCHEMA.kind_hint` is a fixed enum and `SYSTEM_PROMPT` lists only charts, tables, diagrams, maps, formulas and tools.

The existing bridge test (`server/tests/test_pipecat_bridge.py`, the `kind_hint: "code"` case) asserts "no visual fits" because it passes the bare `route`; that is why an earlier review concluded widgets never reach voice. The fix below makes both paths share one function, so the test and production agree.

## Design

### One shared picker

Create `server/app/picker.py`:

```python
"""One place that decides which visual to draw, for text and voice alike."""
from collections.abc import Awaitable, Callable

from app.router import route
from app.spec_writer import WIDGET

CODE = "code"          # after research/code-block lands; until then map to WIDGET

async def pick_component(intent: str, kind_hint: str,
                         classify: Callable[[str], Awaitable[str | None]] | None) -> str | None:
    if kind_hint == "widget":
        return WIDGET
    if kind_hint == "code":
        return CODE                      # a static, highlighted code block
    component = route(intent, kind_hint)
    if component is None and kind_hint == "auto" and classify is not None:
        component = await classify(intent)
    return component
```

- `text_api.py` imports it instead of defining its own `pick_component`.
- `bot.py` passes it to `make_show_visual` together with the writer's `classify`.
- When the voice model needs an interactive code playground it should ask for `widget`, not `code`. Say so in `SYSTEM_PROMPT`.

### Async route in the bridge

`make_show_visual(route, write_spec)` calls `route(...)` synchronously. Change the signature to `make_show_visual(pick, write_spec)` where `pick` is the async `pick_component` bound to the classifier:

```python
async def show_visual(params: FunctionCallParams):
    args = params.arguments
    component = await pick(args["intent"], args["kind_hint"])
    ...
```

Latency: `show_visual` already answers the voice model before the spec streams (`result_callback` runs first). The classifier adds one more structured-output round trip to OpenRouter before that answer; measure it with your chosen model before deciding. To keep speech snappy, answer first with `{"shown": True, "visual_id": vid, "component": "pending"}` and run classification inside the background task. If the classifier returns `None`, send `ui.remove` for that `visual_id` so no empty card lingers. The browser's `VisualStore` already handles `ui.remove`.

### Kind hints the voice model can use

Grow the enum as components land. Proposed final list, grouped so the model can choose:

| kind_hint | Routes to | Report |
| --- | --- | --- |
| `chart` | the best chart component for the data (bar, line, pie, scatter...) | `research/charts/` |
| `table` | `table` | existing |
| `diagram` | `diagram` (Mermaid, now with more types) | `research/diagram-types/` |
| `map` | `map` (with routes and areas) | `research/map-routes-areas/` |
| `math` | `math` | existing |
| `plot` | `function_plot` | `research/interactive-math/` |
| `code` | `code` | `research/code-block/` |
| `timeline` | `timeline` | `research/timelines/` |
| `network` | `network_graph` | `research/network-graphs/` |
| `image` | `image_gallery` | `research/images-and-galleries/` |
| `video` | `video` | `research/video-and-audio/` |
| `illustration` | `illustration` (SVG) | `research/svg-illustrations/` |
| `animation` | `animated_scene` | `research/2d-animation/` |
| `3d` | `scene3d` | `research/3d-views/` |
| `globe` | `globe` | `research/globe/` |
| `widget` | Tier 2 widget | `research/widget-sandbox/` |
| `auto` | rules, then the LLM classifier | this report |

Keep the enum and `HINTS` in one Python constant and import it into `ui_bridge.py`, `text_api.py` and the classifier's `CHOICES` so they never drift.

### Better rules

- Move the `bar` rule last and drop bare `by` and `per`; keep `breakdown`, `top \d+`, `ranking`, `share of`. Bars still win through `kind_hint: "chart"` and the classifier.
- Add rules for new components as they land (each report lists its regex).
- `route|directions` should send to `map` only with two or more places; the classifier handles the rest.

### Voice prompt

Replace the visual sentence in `SYSTEM_PROMPT` with a short list the model can scan, for example:

```
When a visual would help, call show_visual while you talk. Pick kind_hint:
chart for numbers, table for comparisons, diagram for steps or structure, map for places and routes,
timeline for dates, network for relationships, math for a formula, plot for a function graph,
code for code to read, image for photos, video for a clip, illustration for a labelled drawing,
animation to show a process moving, 3d for shapes and objects, globe for world-scale data,
widget for something to click or try. Use auto when unsure.
Put every fact the visual needs into intent, because the visual writer cannot hear the call.
```

### Widgets on voice: rendering details

- `App.tsx` (around line 93) sets `streaming: false` on every voice update, because the voice path has no "done" signal. A widget still works, since `jiter`'s `partial_mode="on"` only shows `html` once its closing quote arrives. But any Tier 1 spec that is invalid until its last field arrives flashes "This visual could not be shown." mid-stream on voice. Add an explicit `ui.done` envelope (the text path already sends a `done` meta event) from `VisualStreamProcessor` when the writer task ends, handle it in `VisualStore`, and keep voice items `streaming: true` until it arrives.
- Voice sends every envelope inline over RTVI. A 150-line widget is 6 to 10 KB, but a Lottie animation or a 3D scene can exceed 64 KB. Reuse `envelope_or_ref` in `VisualStreamProcessor` with the call's session token, so big specs are fetched over HTTPS like on the text path.

## Files to change

| File | Change |
| --- | --- |
| `server/app/picker.py` | new: shared `pick_component` and the kind-hint constant |
| `server/app/text_api.py` | use the shared picker |
| `server/app/ui_bridge.py` | async `pick`, answer first, classify in the task, `ui.remove` on none, `ui.done` at the end, by-reference envelopes |
| `server/bot.py` | pass the picker and classifier; new `SYSTEM_PROMPT`; delete `route_for_voice` |
| `server/app/router.py` | reorder and tighten rules |
| `web/src/store.ts`, `web/src/connect.ts`, `web/src/App.tsx` | handle `ui.done`; keep voice items streaming until it arrives |
| `server/tests/test_pipecat_bridge.py` | `code` hint is shown; `auto` with no rule calls the classifier; `None` from the classifier sends `ui.remove` |
| `server/tests/test_router.py` | the reordered rules; "drive by the river" is not a bar chart |

## Acceptance criteria

- On a voice call (or `test_pipecat_bridge.py` with a fake LLM), `kind_hint: "widget"` shows a widget, `"code"` shows a code block, and `"auto"` with no keyword match shows whatever the classifier picks.
- The text and voice paths pick the same component for the same `(intent, kind_hint)` (one parametrised test runs both).
- No voice turn waits on the classifier before speech starts.
- A Tier 1 visual on voice shows a skeleton, not an error, while its spec is still streaming.
