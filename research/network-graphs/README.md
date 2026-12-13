# Network graphs

**Priority: 9. Effort: M. Library: Cytoscape.js 3.35.1 (MIT, ~140 KB gzip measured, no `eval`) with `cytoscape-fcose` 2.2.0 (MIT) for layout. Alternatives: ECharts `graph` series (already installed), `@xyflow/react` 13.1.0 (MIT, ~85 KB) for editable flow editors, Sigma.js 4.1.0 + Graphology 0.26.0 for very large graphs.**

## Summary

Mermaid already draws small node-and-edge diagrams, laid out top-down. It is the wrong tool for relationship networks: who knows whom, a citation graph, a dependency graph, a food web, a knowledge graph of 60 concepts. Those want a force-directed or clustered layout, pan and zoom, hover details, and highlighting of a node's neighbours.

### Which library

| Library | Size (gzip) | Strengths | Weaknesses |
| --- | --- | --- | --- |
| **Cytoscape.js** | ~140 KB | Graph-theory library and renderer in one: layouts (cose, fcose, breadthfirst, concentric, circle, grid), selectors and styles, algorithms (shortest path, centrality, components), compound nodes (groups) | Canvas rendering, so labels are not DOM text; styles are its own CSS-like language |
| ECharts `graph` | +~10 KB on top of ECharts | Already in the app; force layout; matches chart theme | Weaker layouts, few algorithms |
| @xyflow/react (React Flow) | ~85 KB | Editable node editors, DOM nodes | Not built for automatic layout of large graphs (needs dagre/elk) |
| Sigma.js + Graphology | ~60–100 KB | WebGL, tens of thousands of nodes | Two libraries; overkill below 1,000 nodes |

Recommendation: **Cytoscape.js with fcose** for `network_graph`. Start with ECharts `graph` instead if you want the smallest change and graphs stay under ~100 nodes; the schema below works for either renderer.

## Schema

```python
class GraphNode(Strict):
    id: str
    label: str
    group: str | None        # colour by group; groups also become legend entries
    size: float | None       # relative importance, 1 to 10
    note: str | None         # shown on hover or tap

class GraphEdge(Strict):
    source: str
    target: str
    label: str | None
    weight: float | None     # line thickness, 1 to 10
    directed: bool

class NetworkGraph(Strict):
    component: Literal["network_graph"]
    title: str
    nodes: list[GraphNode]   # up to 300
    edges: list[GraphEdge]   # up to 1,000
    layout: Literal["force", "hierarchy", "circle", "concentric"]
    highlight_path: list[str] | None   # node ids to emphasise, e.g. a shortest path
    caption: str | None
```

Validation after the schema check (in the view, and in a server-side `validate_graph` used by tests): drop edges whose ends are missing, de-duplicate node ids, cap counts.

## Rendering (`web/src/components/NetworkGraphView.tsx`)

```ts
const [{ default: cytoscape }, { default: fcose }] = await Promise.all([
  import("cytoscape"), import("cytoscape-fcose"),
]);
cytoscape.use(fcose);  // once per page
const cy = cytoscape({
  container: el,
  elements: [...nodes.map(n => ({ data: n })), ...edges.map((e, i) => ({ data: { id: `e${i}`, ...e } }))],
  layout: { name: LAYOUTS[spec.layout], animate: !reducedMotion, randomize: false },
  style: buildStyle(theme),          // colours from the same palette as chart-theme.ts
  wheelSensitivity: 0.2, minZoom: 0.2, maxZoom: 4,
});
```

- Layout map: `force` → `fcose` (`quality: "default"`, `nodeRepulsion: 4500`), `hierarchy` → `breadthfirst` (`directed: true`), `circle` → `circle`, `concentric` → `concentric` by `size`.
- Labels are drawn on canvas from `data(label)`; Cytoscape does not interpret label text as HTML.
- Hover or tap a node: dim everything but its neighbourhood (`cy.elements().difference(node.closedNeighborhood()).addClass("faded")`), show `note` in a React tooltip positioned from `node.renderedPosition()`.
- `highlight_path`: add class `path` to those nodes and the edges between consecutive ids.
- Legend from distinct groups.
- Streaming: build the graph only once `nodes` and `edges` have arrived in full (the existing store's `streaming` flag); while streaming, show a skeleton with the node count so far. Re-running fcose on every patch makes nodes jump.
- Theme change: `cy.style(buildStyle(theme)).update()`; no relayout.
- Fit on resize with `cy.resize(); cy.fit(undefined, 24)`.
- Accessibility: canvas has `role="img"` and an `aria-label`; add a "show as list" toggle that renders the same data with the existing `TableView` (node, group, connections).
- Destroy in cleanup with `cy.destroy()`.

## Writer guidance

```
For network_graph, give every node a short label (1 to 4 words) and a group when there
are natural clusters. Keep under 80 nodes unless the user asks for more. Use "hierarchy"
for trees and dependencies, "force" for social or concept networks.
```

## Router

```python
("network", re.compile(r"\b(network|graph of (relationships|connections)|who (knows|is connected to)|connections between|knowledge graph|dependency graph|food web|social graph|relationship map)\b", re.I), "network_graph"),
```

Put before `diagram`. "Flowchart", "sequence", "process" stay with Mermaid.

## Security

Data only; labels and notes are text. Cap sizes to keep layout time under a second on a phone (fcose on 300 nodes and 1,000 edges takes a few hundred milliseconds on a laptop; measure on a mid-range phone and lower the caps if needed).

## Effort

| Step | Effort |
| --- | --- |
| Schema, router, prompt, demo spec (a small food web) | S |
| View with layouts, hover neighbourhood, legend, list toggle | M |
| Graph validation helper and tests | S |

## Acceptance criteria

- "Show the relationships between the Greek gods" renders a force layout with coloured groups; tapping Zeus fades unrelated nodes.
- A spec with an edge to a missing node renders without that edge and without an error.
- A 300-node spec lays out within 1.5 s on the CI machine (Playwright timing).
- The Cytoscape chunk loads only when a `network_graph` card appears.
