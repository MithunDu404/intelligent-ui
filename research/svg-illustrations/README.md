# SVG illustrations

**Priority: 4. Effort: M. Libraries: DOMPurify 3.5.1 (MPL-2.0 or Apache-2.0, ~12 KB gzip); no drawing library needed.**

## Summary

Many answers want a labelled drawing rather than a chart or a box-and-arrow diagram: the parts of a cell, a circuit, the water cycle, a floor plan, a labelled machine, a geometry figure, an icon. Models write SVG well. Today the only way to show one is a Tier 2 widget whose prompt discourages it.

Add a Tier 1 `illustration` component: the model writes an SVG document plus a list of labels and a caption; the browser sanitises it and shows it as an **image**, so no script in it can ever run.

## Why render as an image, not inline

| Approach | Script can run? | External fetches? | Animations? | Theme colours? |
| --- | --- | --- | --- | --- |
| Inline `<svg>` in the page after sanitising | Only if the sanitiser misses something (DOMPurify has had mutation-XSS bypasses, for example CVE-2024-45801) | blocked by sanitiser and page CSP | yes | yes, via CSS variables |
| `<img src="blob:...svg">` | **No**, by the browser's image rules | **No** | declarative (CSS and SMIL) animations run; script does not | no CSS variables from the page; bake colours in |
| Sandboxed iframe | No (no `allow-scripts`) | per CSP | yes | via postMessage only with script, so no |

The `<img>` route gives a structural guarantee that does not depend on the payload ([Grida's untrusted SVG notes](https://grida.co/docs/wg/research/untrusted-svg-rendering)). Under the SVG Integration spec an SVG loaded as an image runs in "secure animated mode": no script, no external resources, but CSS and SMIL animations still play, which also serves `research/2d-animation/`. Verify animation playback in Chromium, Firefox and Safari with a Playwright test.

Theme: because an image can't read the page's CSS variables, the browser substitutes them before creating the blob. The model writes `var(--fg)`, `var(--accent)`, `var(--palette-1)`... in `fill` and `stroke`; `IllustrationView` replaces those tokens with the current theme's hex values (string replace on an allowlist of names), so dark mode works.

Still sanitise with DOMPurify (`USE_PROFILES: { svg: true, svgFilters: true }`) before making the blob: it strips `<script>`, event handlers, `<foreignObject>` HTML and `javascript:` URLs, which keeps the SVG clean if it is ever downloaded or inlined later ([DOMPurify README](https://unpkg.com/dompurify@3.4.17/README.md)).

## Schema

```python
class SvgLabel(Strict):
    id: str            # must match an element id inside the SVG
    text: str          # what the part is, for the legend and screen readers

class Illustration(Strict):
    component: Literal["illustration"]
    title: str
    svg: str           # one <svg> element with a viewBox, no width/height, under 30 KB
    alt: str           # one sentence describing the picture
    labels: list[SvgLabel] | None
    caption: str | None
```

Writer guidance (add to `SPEC_SYSTEM`, or a dedicated `ILLUSTRATION_SYSTEM`):

```
For an illustration, write one <svg> with viewBox="0 0 800 500" (or another ratio), no width or height,
no <script>, no <foreignObject>, no external href, no <image> elements, no web fonts.
Use only these colours: var(--fg) var(--muted) var(--bg) var(--accent) var(--grid) var(--palette-1) to var(--palette-5).
Draw with simple shapes (rect, circle, ellipse, line, polyline, polygon, path) and <text> labels at 16px or larger.
Give each labelled part an id and list it in labels. Keep it under 30 KB.
```

## Rendering (`web/src/components/IllustrationView.tsx`)

```tsx
import DOMPurify from "dompurify";   // lazy: import("dompurify") inside the effect

const VARS = ["--fg", "--muted", "--bg", "--accent", "--grid", "--palette-1", "--palette-2", "--palette-3", "--palette-4", "--palette-5"];

function bake(svg: string, colours: Record<string, string>) {
  return svg.replace(/var\((--[a-z0-9-]+)\)/g, (m, name) => (VARS.includes(name) ? colours[name] : "currentColor"));
}

// in the effect:
const clean = DOMPurify.sanitize(bake(spec.svg, themeColours), { USE_PROFILES: { svg: true, svgFilters: true } });
if (!/^<svg[\s>]/.test(clean.trim())) throw new Error("not an svg");
const url = URL.createObjectURL(new Blob([clean], { type: "image/svg+xml" }));
// <img src={url} alt={spec.alt} /> ; revoke the URL on cleanup and on theme change
```

- Size cap: reject `svg` over 60 KB before sanitising (keeps the main thread fast).
- Zoom: wrap the `<img>` in a container that supports pinch and ctrl-wheel zoom, with a "fit" button.
- Labels: render the `labels` list as a legend beside the picture (numbered to match). For interactive "hover a part to highlight it", you would need inline SVG; keep that for a later, separately reviewed step.
- Download button: offers the sanitised SVG as a file.
- While streaming, the `svg` string appears only once complete (jiter's `partial_mode="on"`), so show the skeleton until then.

Optional upgrade: progressive drawing while streaming. Change the schema to `elements: list[str]` (one SVG element per item) and assemble them as they arrive. This makes long drawings appear piece by piece, at the cost of a less natural format for the model. Try it only if long illustrations feel slow on voice.

## Router

```python
("illustration", re.compile(r"\b(draw|sketch|illustrat\w*|labell?ed (diagram|drawing)|parts of (a|the)|anatomy of|what does .* look like)\b", re.I), "illustration"),
```

Place before the `diagram` rule. Add `illustration` to `CLASSIFY_SYSTEM`: "a labelled drawing of a thing or scene, not a flow".

## Security checklist

- Rendered only through `<img>` from a blob URL: no script runs even if sanitising failed.
- DOMPurify with the SVG profile, kept up to date (pin and watch advisories).
- `<image>` and `href` to anything but `#fragment` stripped (add `FORBID_TAGS: ["image", "foreignObject"]`, and a hook that drops non-fragment `href`).
- Size limits on input.
- The page CSP (from `research/widget-sandbox/`) must allow `img-src blob:`.

## Effort

| Step | Effort |
| --- | --- |
| Schema, prompt, router, demo spec | S |
| View with sanitise, colour baking, blob image, legend, zoom, download | M |
| Cross-browser test for animations in image mode | S |

## Acceptance criteria

- "Draw the parts of a plant cell" shows a labelled drawing with a legend, in light and dark mode.
- An SVG containing `<script>`, `onload=`, `<foreignObject><iframe>` and `<a href="javascript:...">` renders without any of them (unit test on the sanitise function, Playwright test that no dialog opens).
- An SVG with a CSS `@keyframes` rotation animates in the image (Chromium, Firefox, WebKit).
- An SVG over 60 KB shows "This visual could not be shown." rather than freezing the page.
