# Interactive math

**Priority: 5. Effort: M. Libraries: Mafs 0.21.0 (MIT, React, ~93 KB gzip measured, no `eval`) for plotting and geometry; mathjs 15.3.0 (Apache-2.0) parse and compile subset (~91 KB gzip measured, no `eval` or `new Function`) to evaluate model-written formulas safely. KaTeX (already installed) for labels.**

## Summary

Today `math` renders a KaTeX formula. It cannot draw the function, let the user drag a slider for a parameter, or show a geometric construction. These are the visuals that make math click: "what does changing *a* do to y = a·sin(bx)", "show the derivative as a tangent line", "plot the normal distribution", "show the unit circle", "the Pythagorean theorem with a draggable triangle".

Two components:

1. **`function_plot`**: functions of x (and parametric and polar curves) on axes, with sliders for named parameters, optional points, tangent lines, shaded areas.
2. **`geometry`**: points, segments, circles, polygons, vectors and angles on a plane, some points draggable, with live measurements.

Anything beyond these goes to a widget (JSXGraph is pinned in the widget sandbox).

## The key problem: evaluating the model's formulas

The model writes formulas as strings (`"a*sin(b*x)"`). Turning a string into a number must not use `eval` or `new Function` in the main page, because the formula is model output and the model's input can be steered by a user.

| Library | Evaluates strings with | Verdict |
| --- | --- | --- |
| function-plot 1.26.1 (MIT, ~66 KB) | its built-in compiler; the bundle contains `new Function` (checked in the built file) | main page: no. Fine inside the widget sandbox. |
| JSXGraph 1.14.4 (~251 KB) | its JessieCode parser, but the bundle also contains one `new Function` | main page: no. Pinned in the widget sandbox. |
| expr-eval 2.0.2 | own parser | unmaintained for years, and a code-execution vulnerability (CVE-2025-12735) was published in late 2025; do not use |
| **mathjs 15.3.0** | own parser that compiles an expression tree into JavaScript closures, no `eval` | **use it**, with the hardening below |
| Own parser | recursive descent to closures | 200 to 300 lines; smallest; a good option if 91 KB is too much |

mathjs hardening (from its security documentation's guidance): create a separate instance with only the parse and compile dependencies, evaluate with a fresh plain scope object holding just `x` and the declared parameters, and before compiling walk the parsed tree and reject anything that is not a number, a known symbol, an operator, a parenthesis, or a call to an allowlisted function. That rejects assignments, function definitions, object and matrix literals, property access and `import`:

```ts
import { create, parseDependencies, compileDependencies } from "mathjs";
const math = create({ parseDependencies, compileDependencies });
const FUNCS = new Set(["sin","cos","tan","asin","acos","atan","sinh","cosh","tanh","exp","log","log10","log2","sqrt","cbrt","abs","floor","ceil","round","sign","min","max","pow","mod"]);
const CONSTS = new Set(["pi","e"]);

export function compileFormula(src: string, vars: string[]) {
  if (src.length > 200) throw new Error("formula too long");
  const node = math.parse(src);
  node.traverse((n: any) => {
    switch (n.type) {
      case "ConstantNode": case "ParenthesisNode": case "OperatorNode": return;
      case "SymbolNode": if (vars.includes(n.name) || CONSTS.has(n.name) || FUNCS.has(n.name)) return; break;
      case "FunctionNode": if (n.fn.type === "SymbolNode" && FUNCS.has(n.fn.name)) return; break;
    }
    throw new Error(`not allowed: ${n.type}`);
  });
  const code = node.compile();
  return (scope: Record<string, number>) => {
    const v = code.evaluate({ ...scope });
    return typeof v === "number" && Number.isFinite(v) ? v : NaN;
  };
}
```

Also check `OperatorNode.fn` against an allowlist (`add`, `subtract`, `multiply`, `divide`, `pow`, `unaryMinus`, `unaryPlus`, `mod`, `factorial` if wanted). Run the same check on the server (Python) before streaming, using a small `ast`-free tokenizer, so bad formulas fail early with a clear message; the client check is the one that matters.

## `function_plot`

### Schema

```python
class Param(Strict):
    name: str                         # single letter or short identifier, not x, y, t, pi, e
    label: str | None
    min: float
    max: float
    step: float
    value: float

class Curve(Strict):
    kind: Literal["y_of_x", "parametric", "polar"]
    expr: str | None                  # y_of_x: f(x); polar: r(theta)
    x_expr: str | None                # parametric x(t)
    y_expr: str | None                # parametric y(t)
    t_min: float | None
    t_max: float | None
    label: str                        # LaTeX allowed, rendered with KaTeX
    color: Literal["p1", "p2", "p3", "p4", "p5"]
    dashed: bool

class Marker(Strict):
    kind: Literal["point", "tangent", "area", "vertical_line", "horizontal_line"]
    curve_index: int | None           # for tangent and area
    x: float | None
    x_to: float | None                # area from x to x_to
    y: float | None
    label: str | None

class FunctionPlot(Strict):
    component: Literal["function_plot"]
    title: str
    curves: list[Curve]               # up to 6
    params: list[Param] | None        # up to 4 sliders
    markers: list[Marker] | None
    x_range: tuple[float, float]      # check strict mode accepts the tuple; else x_min, x_max
    y_range: tuple[float, float] | None   # null = auto
    caption: str | None
```

### Rendering (`web/src/components/FunctionPlotView.tsx`)

- Mafs: `<Mafs viewBox={{ x: xRange, y: yRange }} preserveAspectRatio={false}>` with `<Coordinates.Cartesian />` (or `.Polar` for polar curves), `<Plot.OfX y={fn} />`, `<Plot.Parametric xy={fn} t={[tMin,tMax]} />`, `<Point>`, `<Line.PointSlope>` for tangents, `<Polygon>` or `Plot.Inequality` for areas, `<Text>` for labels. Import Mafs's CSS (`mafs/core.css`) and map its CSS variables (`--mafs-bg`, `--mafs-fg`, `--mafs-line-color`, `--mafs-blue` ...) to the app's theme tokens.
- Each curve compiles once per formula; slider changes only re-evaluate (`fn = x => compiled({ x, ...paramValues })`).
- Tangent at x₀: numerical derivative `(f(x₀+h) − f(x₀−h)) / 2h`, h = 1e-5 × range.
- Sliders: native `<input type="range">` styled with tokens, label rendered with KaTeX, current value shown; keyboard accessible.
- Discontinuities: Mafs samples adaptively; break the path where `|Δy|` jumps beyond 10× the visible y-range so `tan(x)` does not draw vertical lines.
- Errors: if a formula fails the allowlist or parse, show that curve's label with "couldn't draw this formula" and draw the rest.
- Pan and zoom: Mafs supports `pan` and `zoom` props; enable pan, enable zoom only on focus.
- Mobile: height 320 px; sliders under the plot.
- Accessibility: `aria-label` lists the curves; each slider has a label.

## `geometry`

```python
class GPoint(Strict):
    id: str
    x: float
    y: float
    label: str | None
    draggable: bool
    constraint: Literal["free", "on_x_axis", "on_y_axis", "on_circle"] | None
    circle_id: str | None          # for on_circle

class GShape(Strict):
    kind: Literal["segment", "line", "ray", "circle", "polygon", "vector", "angle"]
    points: list[str]              # point ids: segment 2, circle centre + point on circle, polygon 3+, angle 3
    label: str | None
    color: Literal["p1", "p2", "p3", "p4", "p5"]

class Measure(Strict):
    kind: Literal["length", "angle", "area", "slope"]
    of: list[str]                  # point ids
    label: str

class Geometry(Strict):
    component: Literal["geometry"]
    title: str
    points: list[GPoint]
    shapes: list[GShape]
    measures: list[Measure] | None # live values shown in a side panel
    x_range: tuple[float, float]
    y_range: tuple[float, float]
    caption: str | None
```

Render with Mafs: draggable points are `useMovablePoint` with `constrain` functions; shapes recompute from point state; measures compute in the component (no formulas from the model here at all, so no parser needed). Example: the Pythagorean demo has draggable C, and the panel shows a², b², c² updating.

## Router

```python
("plot", re.compile(r"\b(plot|graph (of|the)|sketch|draw the (curve|function|graph)|y\s*=|f\(x\)\s*=|slope|tangent|derivative of .+ (graph|visual)|unit circle|parabola|sine wave)\b", re.I), "function_plot"),
("geometry", re.compile(r"\b(triangle|angle bisector|perpendicular|circle theorem|pythagor|polygon|construction|congruent|similar triangles)\b", re.I), "geometry"),
```

Place both before `math`. A request that needs both a formula and a plot ("derive and plot") can be two `show_visual` calls.

## Writer guidance

```
For function_plot, write expressions with x as the variable using + - * / ^ and functions
like sin, cos, exp, log, sqrt, abs. Name slider parameters with single letters other than
x, y, t, e. Choose x_range so the interesting part is visible. Never write code.
```

## Security

- No `eval`/`new Function` in the main page: mathjs's compile uses closures; the allowlist walk blocks everything but arithmetic and named functions.
- Caps: formula length 200, 6 curves, 4 params, 200 geometry points; sampling uses Mafs's limits.
- Text labels via KaTeX with `trust: false` and `throwOnError: false` (as `MathView` does today).

## Effort

| Step | Effort |
| --- | --- |
| `compileFormula` with allowlist and a fuzz test (random strings never throw past the guard, never call anything) | S |
| `function_plot` schema, view, sliders, tangents, areas | M |
| `geometry` schema and view with constraints and measures | M |
| Router, prompts, demos (a·sin(bx) sliders; Pythagoras) | S |

## Acceptance criteria

- "Show how a and b change y = a·sin(bx)" renders a plot with two working sliders.
- `"constructor.constructor('alert(1)')()"`, `"x.__proto__"` and `"import('x')"` are rejected by `compileFormula` and the card shows the error label.
- `tan(x)` over [−2π, 2π] has no vertical connecting lines.
- Dragging a triangle vertex updates the angle sum (always 180°) and the side lengths.
- The plotting chunk (Mafs + mathjs subset) stays under 200 KB gzip.
