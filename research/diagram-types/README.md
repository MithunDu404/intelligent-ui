# More diagram types (Mermaid)

**Priority: 3. Effort: S. Library: Mermaid 12 (already installed, `^12.4.1`, MIT). No new dependencies.**

## Summary

The app already ships Mermaid with `securityLevel: "strict"`, but the router, the writer prompt and the demo specs only ever produce flowcharts and sequence diagrams. Mermaid supports many more diagram types, all inside the same lazy chunk the app already loads:

| Type | Mermaid keyword | Good for | Overlap with other reports |
| --- | --- | --- | --- |
| Flowchart | `flowchart` | processes, decisions | in use today |
| Sequence | `sequenceDiagram` | messages between parties | in use today |
| Class | `classDiagram` | object models, OOP | |
| State | `stateDiagram-v2` | state machines, lifecycles | |
| Entity relationship | `erDiagram` | database schemas | |
| User journey | `journey` | steps with satisfaction scores | |
| Gantt | `gantt` | project schedules with dates | `timelines/` for history |
| Pie | `pie` | quick share-of-total | `charts/` `pie_chart` is better themed |
| Quadrant | `quadrantChart` | 2×2 matrices (effort vs impact) | |
| Requirement | `requirementDiagram` | requirements tracing | |
| Git graph | `gitGraph` | branches and merges | |
| C4 | `C4Context` etc. | software architecture (experimental in Mermaid) | |
| Mind map | `mindmap` | brainstorming, topic breakdown | |
| Timeline | `timeline` | sections of events without a scale | `timelines/` for real scale |
| Sankey | `sankey-beta` | flows between stages | `charts/` `sankey` is interactive |
| XY chart | `xychart-beta` | simple bar or line | `charts/` |
| Block | `block-beta` | block layouts | |
| Packet | `packet-beta` | network packet layouts, bit fields | |
| Kanban | `kanban` | task boards | |
| Architecture | `architecture-beta` | cloud service diagrams with icons | see the icon note below |
| Radar | `radar-beta` | multi-axis comparisons | `charts/` `radar_chart` |
| Treemap | `treemap-beta` | hierarchy by size | `charts/` `treemap` |

Before relying on a type, render one sample with the installed version (the Mermaid docs list types by the latest release; a few `-beta` keywords change names between releases, e.g. Mermaid's docs list `radar-beta` and `treemap-beta`). Keep a test file with one valid sample per type, rendered in CI (below), so an upgrade that renames a keyword fails loudly.

**Recommendation**: enable class, state, ER, journey, gantt, quadrant, git graph, mind map, timeline, block, packet and kanban now. Leave pie, sankey, xychart, radar and treemap to the ECharts components (better theming and interaction), C4 out (experimental), and architecture out unless you self-host its icons.

## Schema change

The current `Diagram` component holds the Mermaid source. Add a `kind` so the router, the prompt and the view know what type to expect, and so the view can validate the first keyword:

```python
class Diagram(Strict):
    component: Literal["diagram"]
    title: str
    kind: Literal["flowchart", "sequence", "class", "state", "er", "journey", "gantt",
                  "quadrant", "gitgraph", "mindmap", "timeline", "block", "packet", "kanban"]
    mermaid: str        # existing field, unchanged
```

Today `Diagram` has `component`, `title` and `mermaid` only; the only change is the new `kind` field. Adding a required field is a breaking schema change: update `DEMO_SPECS` in `spec_writer.py` and the fixtures in `server/tests/test_schemas.py`, then regenerate the shared schema and TS types (see `research/adding-a-component/`).

In `DiagramView.tsx`, check that the first non-comment line starts with the keyword for `kind` (`KEYWORDS = { flowchart: /^(flowchart|graph)\b/, class: /^classDiagram\b/, ... }`); if not, show "diagram type mismatch" with the source in a `<pre>`, rather than letting Mermaid render something unexpected.

## Writer prompt

Add one short, valid example per enabled type to `SPEC_SYSTEM` (or, better, load per-kind examples only when the router picked that kind, to keep the prompt short). Models make the same few mistakes with Mermaid; state them:

```
Mermaid rules: no HTML in labels; quote labels with spaces or punctuation: A["Load data (CSV)"].
Node ids are letters and digits only. One statement per line. Do not use %%{init}%% directives.
For gantt, dates are YYYY-MM-DD and every task has an id or "after" reference.
For mindmap, indentation defines the tree; use two spaces per level.
```

`%%{init}%%` directives can change config at render time; with `securityLevel: "strict"` Mermaid already limits what they can do, but rejecting them keeps theming consistent. Strip lines matching `^\s*%%\{` in the view before rendering.

## Router

Extend the `diagram` rule into per-kind hints so the writer gets the right example:

```python
DIAGRAM_KINDS = [
    ("class",    r"\b(class diagram|classes|inheritance|uml)\b"),
    ("state",    r"\b(state machine|states? diagram|lifecycle|transitions?)\b"),
    ("er",       r"\b(er diagram|entity.relationship|database schema|tables? and relations?)\b"),
    ("journey",  r"\b(user journey|customer journey)\b"),
    ("gantt",    r"\b(gantt|project (plan|schedule)|roadmap)\b"),
    ("quadrant", r"\b(quadrant|2x2|effort (vs|versus) impact|prioriti[sz]ation matrix)\b"),
    ("gitgraph", r"\b(git (branch|graph|flow)|branching strategy)\b"),
    ("mindmap",  r"\b(mind ?map|brainstorm)\b"),
    ("kanban",   r"\b(kanban|task board)\b"),
    ("packet",   r"\b(packet (layout|format|header)|bit fields?)\b"),
    ("sequence", r"\b(sequence diagram|who calls|request flow)\b"),
]
```

`route()` returns `"diagram"` as today, plus a `diagram_kind` that the spec writer adds to its user message ("Write a Mermaid {kind} diagram"). Default kind is `flowchart`.

## Rendering details

- Theme: `DiagramView.tsx` already re-renders on theme change with `theme: "dark"` or `"neutral"`. Optionally switch to `theme: "base"` with `themeVariables` from the app's tokens so the new diagram types match the charts' palette.
- Large diagrams: wrap the SVG in a scroll container with `max-height: 600px`, and a "fit / 100%" toggle.
- Gantt and timeline need width; set `useMaxWidth: true` in their config.
- Architecture icons: `architecture-beta` uses Iconify icon packs registered with `mermaid.registerIconPacks`, typically loaded from a CDN. With the CSP proposed in `research/widget-sandbox/` (`connect-src 'self'`) that fetch fails; if you enable architecture diagrams, install the icon pack JSON from npm and register it from a local import.

## Effort

| Step | Effort |
| --- | --- |
| `kind` field, schema export, demo and fixture updates | S |
| Per-kind examples and rules in the prompt | S |
| Router kinds | S |
| Keyword check, `%%{init}` strip, scroll/fit | S |
| CI test rendering one sample per kind (Playwright, check an `<svg>` appears and no "Syntax error" text) | S |

## Acceptance criteria

- "Draw the lifecycle of an order as a state machine" produces a `stateDiagram-v2` diagram.
- "ER diagram for a blog with users, posts and comments" produces an `erDiagram` with three entities.
- A spec with `kind: "class"` and flowchart source shows the mismatch message.
- The CI sample test renders all enabled kinds with the installed Mermaid version.
