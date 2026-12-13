# More chart types

**Priority: 3. Effort: M for the first five types, S for each one after. Library: ECharts 6.1.0 (already installed, Apache-2.0).**

## Summary

Intelligent UI draws only bar and line charts. ECharts 6, which the app already ships, has every other common chart. Adding pie or donut, scatter or bubble, area and stacked variants, heatmap, radar, gauge, funnel, sankey, treemap, box plot and candlestick costs about **55 KB gzip** on top of today's ECharts bundle, loaded lazily (measured: today's bar and line set is ~190 KB; adding the ten series types plus `VisualMap` and `Legend` is ~245 KB).

No new library is needed. The work is schemas, option builders, router rules and tests.

## What is missing and what each one is for

| Chart | Use when | ECharts series | Notes |
| --- | --- | --- | --- |
| Pie and donut | Parts of a whole, 2 to 7 slices | `pie` (donut = `radius: ["45%", "70%"]`) | Fall back to a bar chart above 7 slices |
| Stacked and grouped bars | Several series per category | `bar` with `stack` | Extend the existing `bar_chart` |
| Area and stacked area | Volume over time | `line` with `areaStyle`, `stack` | Extend the existing `line_chart` |
| Scatter and bubble | Two measures per item, optional size | `scatter` (`symbolSize` from a third value) | |
| Heatmap | A grid of values (day × hour, matrix) | `heatmap` + `visualMap` | |
| Radar | One item scored on 3 to 8 dimensions | `radar` | |
| Gauge | One value against a range (progress, a score) | `gauge` | |
| Funnel | Stages with drop-off | `funnel` | Mermaid has no funnel |
| Sankey | Flows between stages | `sankey` | Mermaid has `sankey` too; ECharts is interactive |
| Treemap | Nested parts of a whole | `treemap` | |
| Box plot | Distribution per group | `boxplot` | Model supplies five numbers per group |
| Candlestick | Open, high, low, close over time | `candlestick` | For finance answers |
| Calendar heatmap | Activity per day over a year | `heatmap` on `calendar` coordinate | Optional |

ECharts 6 also adds chord charts, beeswarm and jittered scatter, broken axes and a matrix coordinate system ([ECharts 6 release notes](https://echarts.apache.org/handbook/en/basics/release-note/v6-feature)). Keep those for later.

3D charts (3D bars, surfaces, scatter in 3D) come from the separate `echarts-gl` 2.1.0 package, whose peer dependency now accepts ECharts 6 (`^5.1.2 || ^6.0.0`). See `research/3d-views/`.

## Schema design: one component per family, not one big `chart`

An earlier idea was one `chart` component with a `type` field. Strict structured output makes that awkward: every field must be present, so a union inside one object forces `null` placeholders for every field that type doesn't use, and models get those wrong. The app's own pattern is a discriminated union keyed by `component`; follow it.

Proposed Pydantic models for `server/schemas/components.py`:

```python
class Slice(Strict):
    label: str
    value: float

class PieChart(Strict):
    component: Literal["pie_chart"]
    title: str
    unit: str | None
    donut: bool
    slices: list[Slice]

# Extend the existing two instead of adding new components:
class BarChart(Strict):
    component: Literal["bar_chart"]
    title: str
    unit: str | None
    bars: list[Bar]                       # unchanged, single series
    series: list[BarSeries] | None        # NEW: grouped or stacked
    stacked: bool                         # NEW
    horizontal: bool                      # NEW: long labels read better sideways

class BarSeries(Strict):
    name: str
    values: list[float]                   # one per category, in `categories` order
# and add `categories: list[str] | None` to BarChart.

class LineChart(Strict):
    ...                                    # unchanged fields
    area: bool                             # NEW
    stacked: bool                          # NEW

class ScatterPoint(Strict):
    label: str | None
    x: float
    y: float
    size: float | None                     # bubble size

class ScatterSeries(Strict):
    name: str
    points: list[ScatterPoint]

class ScatterChart(Strict):
    component: Literal["scatter_chart"]
    title: str
    x_label: str
    y_label: str
    series: list[ScatterSeries]

class HeatCell(Strict):
    x: str
    y: str
    value: float

class Heatmap(Strict):
    component: Literal["heatmap"]
    title: str
    unit: str | None
    x_labels: list[str]
    y_labels: list[str]
    cells: list[HeatCell]

class RadarSeries(Strict):
    name: str
    values: list[float]                    # one per axis

class RadarAxis(Strict):
    name: str
    max: float

class RadarChart(Strict):
    component: Literal["radar_chart"]
    title: str
    axes: list[RadarAxis]
    series: list[RadarSeries]

class Gauge(Strict):
    component: Literal["gauge"]
    title: str
    value: float
    min: float
    max: float
    unit: str | None

class FunnelStage(Strict):
    label: str
    value: float

class Funnel(Strict):
    component: Literal["funnel"]
    title: str
    stages: list[FunnelStage]

class Flow(Strict):
    source: str
    target: str
    value: float

class Sankey(Strict):
    component: Literal["sankey"]
    title: str
    unit: str | None
    flows: list[Flow]                      # nodes are derived from sources and targets

class TreeNode(Strict):
    name: str
    value: float | None
    children: list["TreeNode"] | None      # recursive; keep depth ≤ 3 in the prompt

class Treemap(Strict):
    component: Literal["treemap"]
    title: str
    unit: str | None
    root: list[TreeNode]

class BoxGroup(Strict):
    label: str
    min: float
    q1: float
    median: float
    q3: float
    max: float

class BoxPlot(Strict):
    component: Literal["box_plot"]
    title: str
    unit: str | None
    groups: list[BoxGroup]

class Candle(Strict):
    date: str                              # ISO date
    open: float
    close: float
    low: float
    high: float

class Candlestick(Strict):
    component: Literal["candlestick"]
    title: str
    unit: str | None
    candles: list[Candle]
```

Check before merging:
- Recursive models (`TreeNode`) produce a `$ref` loop. OpenAI-style strict mode accepts recursion through `$defs`; some OpenRouter providers do not. Run `schemas/strict_check.py` and one live request per recommended model. If a provider fails, flatten the treemap to `parent: str | None` rows instead of children.
- Adding fields to `BarChart` and `LineChart` changes their schema, so old demo specs need the new fields (`series: null`, `stacked: false`, `horizontal: false`, `area: false`).

## Rendering

Create one option builder per type in `web/src/components/` (pure functions, like `bar-chart-option.ts`, so they can be unit-tested and reused for SSR), and one small React wrapper that every ECharts view shares:

```tsx
// web/src/components/EChart.tsx
import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import { AriaComponent, GridComponent, LegendComponent, TooltipComponent, TitleComponent, VisualMapComponent } from "echarts/components";
echarts.use([SVGRenderer, AriaComponent, GridComponent, LegendComponent, TooltipComponent, TitleComponent, VisualMapComponent]);

export function EChart({ option, use }: { option: echarts.EChartsCoreOption; use: unknown[] }) {
  // echarts.use(use) once per series type, then init/resize/dispose exactly as BarChartView does today
}
```

Each view registers only its own series (`PieChart`, `ScatterChart`, ...) so a pie never downloads the sankey code. Replace `BarChartView` and `LineChartView` internals with `EChart` once it exists.

Rules every builder follows:
- Colours from `themed(CHART_COLORS[theme])` in `chart-theme.ts`; heatmap and gauge ranges use a sequential ramp of the accent colour, never red to green.
- `aria: { enabled: true, decal: { show: false } }` and a generated description, as the bar chart does for SSR.
- `animation: !matchMedia("(prefers-reduced-motion: reduce)").matches`.
- Pie: sort slices by value, merge slices under 3% into "Other" when there are more than 7.
- Labels truncate at 24 characters with the full text in the tooltip.

## Router and classifier

Add before the bar rule in `server/app/router.py`:

```python
("pie",     re.compile(r"\b(share of|proportion|percentage of|split of|pie)\b", re.I), "pie_chart"),
("scatter", re.compile(r"\b(correlat\w*|relationship between|scatter|vs\.? .* (rate|score|price))\b", re.I), "scatter_chart"),
("heatmap", re.compile(r"\b(heat ?map|by (day|hour) and (day|hour)|matrix of)\b", re.I), "heatmap"),
("radar",   re.compile(r"\b(radar|spider chart|skills profile|rate .* on)\b", re.I), "radar_chart"),
("gauge",   re.compile(r"\b(gauge|progress (toward|to)|how close to|score out of)\b", re.I), "gauge"),
("funnel",  re.compile(r"\b(funnel|drop.?off|conversion (rate|steps))\b", re.I), "funnel"),
("sankey",  re.compile(r"\b(sankey|flows? (from|between)|where .* goes)\b", re.I), "sankey"),
("treemap", re.compile(r"\b(treemap|breakdown of .* into)\b", re.I), "treemap"),
("box",     re.compile(r"\b(box ?plot|distribution of|spread of)\b", re.I), "box_plot"),
("candle",  re.compile(r"\b(candlestick|ohlc|open.? high.? low.? close)\b", re.I), "candlestick"),
```

When `kind_hint == "chart"`, accept any chart component, not only bar and line (the `continue` in `route()` must check a `CHART_COMPONENTS` set). Add every new type to `CLASSIFY_SYSTEM` with its one-line "use when" from the table above.

## What the model must output (example)

```json
{"component":"pie_chart","title":"Where the budget goes","unit":"%","donut":true,
 "slices":[{"label":"Rent","value":38},{"label":"Food","value":24},{"label":"Travel","value":12},{"label":"Other","value":26}]}
```

Add one sentence to `SPEC_SYSTEM`: "For charts, use only numbers given in the request or data; if the numbers do not add up to a whole, do not use a pie chart."

## Server-side rendering

`web/src/ssr-chart.ts` renders bar charts to SVG for previews. Because each builder is a pure function, add an `optionFor(spec)` switch and reuse the same `renderToSVGString` path for every new type. `server/app/vega.py` (Vega-Lite) only covers bars; leave it or delete it, rather than keep two chart engines in step.

## Security

All data is numbers and short strings set through ECharts options; ECharts renders text as SVG text nodes, so there is no HTML injection path. Keep `tooltip.formatter` as a function that returns escaped text; never pass model strings as an HTML formatter.

## Effort

| Step | Effort |
| --- | --- |
| Shared `EChart` wrapper, refactor bar and line | S |
| Pie, scatter, area/stacked, grouped bars, gauge | M |
| Heatmap, radar, funnel, sankey | S each |
| Treemap (recursion check), box plot, candlestick | S each |

## Acceptance criteria

- Each new component has a demo spec, a router test, a schema test and a jsdom render test.
- Switching theme redraws each chart in the new colours without remounting.
- Importing `PieChartView` alone adds no sankey or treemap code to its chunk (check `vite build` output chunk names).
- A pie request with 12 categories renders 7 slices plus "Other".
- Bundle check: the largest chart chunk stays under 250 KB gzip.
