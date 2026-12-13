# 2D animation

**Priority: 5. Effort: M for the declarative scene; S for the widget path. Libraries: Motion 15.0.2 (MIT, ~29 KB gzip) or the browser's Web Animations API; GSAP 3.15.1 inside the widget; dotLottie web 0.83.2 (MIT) only for a curated set of ready-made animations.**

## Summary

Animation helps when the answer is a **process that moves**: how a piston engine cycles, how a packet travels a network, how blood flows through the heart, how bubble sort swaps items, how the Earth's tilt makes seasons. Three ways to get there, from safest to freest:

| Path | What the model writes | Where it runs | Good for |
| --- | --- | --- | --- |
| A. Animated SVG illustration | SVG with CSS `@keyframes` or SMIL | `<img>` (see `research/svg-illustrations/`) | loops: a spinning gear, a pulsing signal |
| B. `animated_scene` (new Tier 1) | shapes plus a list of timed steps | React + Web Animations API | step-by-step processes with captions, play/pause/scrub |
| C. Widget with GSAP or Motion | free JavaScript | sandboxed iframe (see `research/widget-sandbox/`) | anything else; interactive simulations |

Build **B** as the main feature: it is the one that is reliable for a model to write, accessible, controllable, and themeable. A comes almost free with the illustration component. C needs only the sandbox upgrade.

**Lottie is not a good target for model-written animation.** Lottie JSON (After Effects export) is verbose and hard for a model to write correctly. Use it only to play a small, curated set of pre-made animations by id (a checkmark, a loader, "thinking"), with dotLottie's player: its renderer is a ~480 KB gzip WebAssembly file that it fetches from jsDelivr or unpkg unless you call `setWasmUrl` to self-host it ([dotlottie-web README](https://unpkg.com/@lottiefiles/dotlottie-web@0.81.0/README.md)). If you use the classic `lottie-web` instead, use the `lottie_light` build (~47 KB gzip): the full build supports expressions, which are evaluated as code.

## B. The `animated_scene` component

### Schema

```python
class Shape(Strict):
    id: str
    kind: Literal["rect", "circle", "ellipse", "line", "arrow", "path", "text", "group"]
    x: float; y: float                         # scene units, viewBox 0 0 800 450
    w: float | None; h: float | None           # rect, ellipse
    r: float | None                            # circle
    x2: float | None; y2: float | None         # line, arrow
    d: str | None                              # path data
    text: str | None                           # text
    fill: Literal["none", "fg", "muted", "accent", "p1", "p2", "p3", "p4", "p5"]
    stroke: Literal["none", "fg", "muted", "accent", "p1", "p2", "p3", "p4", "p5"]
    parent: str | None                         # group id

class Tween(Strict):
    target: str                                # shape id
    prop: Literal["x", "y", "rotate", "scale", "opacity", "fill", "follow_path", "draw"]
    to: str                                    # number as text, colour token, or path id for follow_path
    duration_ms: int
    delay_ms: int
    easing: Literal["linear", "ease-in", "ease-out", "ease-in-out", "spring"]

class Step(Strict):
    caption: str                               # what is happening, read aloud on voice
    tweens: list[Tween]

class AnimatedScene(Strict):
    component: Literal["animated_scene"]
    title: str
    shapes: list[Shape]
    steps: list[Step]                          # 1 to 12
    loop: bool
```

- Discrete enums for colours keep everything themeable and keep the model from inventing CSS.
- `follow_path` moves a shape along another shape's path (a blood cell along a vessel); `draw` animates a path's stroke from 0 to 100% (a wire being traced).
- Keep the scene coordinate system fixed (800 × 450) so the model always knows the canvas size.

### Rendering (`web/src/components/AnimatedSceneView.tsx`)

- Render shapes as React SVG elements with text through React (never innerHTML).
- For each step, create animations with the Web Animations API (`element.animate(keyframes, { duration, delay, easing, fill: "forwards" })`). Motion's `animate()` adds springs and path following with less code; use Motion if `spring` and `follow_path` are wanted on day one, otherwise WAAPI plus a 30-line path helper (`getPointAtLength`) needs no dependency.
- Controls: play/pause, previous/next step, a scrubber across the whole timeline (`animation.currentTime`), speed 0.5× to 2×.
- Captions: the current step's caption shows under the scene and in an `aria-live="polite"` region.
- Reduced motion: when `prefers-reduced-motion: reduce`, show each step's end state with its caption and next/previous buttons, and no tweening.
- Voice: send `host` events back over RTVI (`sendVisualEvent(client, id, "step", { index })`) so the bot can say "now watch the valve close" in sync. That needs the bot to subscribe to UI events; start with captions only.

### Writer guidance

```
For an animated_scene, draw the setup first (shapes), then 2 to 8 steps. Each step has one caption sentence and the
tweens that happen during it. Use the 800x450 canvas, colour tokens only, durations 300 to 2000 ms.
Do not animate more than 6 shapes in one step.
```

## A. Animated SVG

No extra work beyond `research/svg-illustrations/`: tell the model it may use CSS `@keyframes` inside `<style>` in the SVG or `<animate>`/`<animateTransform>` for simple loops. Add a test that both play inside `<img>`.

## C. Widget with GSAP or Motion

Once `research/widget-sandbox/` lands, the model can write:

```html
<svg id="s" viewBox="0 0 400 200">...</svg>
<script type="module">
  import gsap from "gsap";
  const tl = gsap.timeline({ repeat: host.reducedMotion ? 0 : -1, paused: host.reducedMotion });
  tl.to("#ball", { x: 300, duration: 1.2, ease: "power2.inOut" }).to("#ball", { y: 120, duration: .6 });
</script>
```

GSAP has been free for all uses, plugins included, since Webflow's 2025 change ([Webflow](https://webflow.com/blog/gsap-becomes-free)). It is ~27 KB gzip; Motion is ~29 KB.

## Router

```python
("animation", re.compile(r"\b(animat\w*|show (me )?how .* (moves|works|flows|travels)|step by step .* (motion|movement)|simulat\w*)\b", re.I), "animated_scene"),
```

`simulat\w*` with interaction words ("let me change", "slider") should go to the widget; leave that to the classifier with the line "widget: the user should be able to change values".

## Effort

| Step | Effort |
| --- | --- |
| Schema, prompt, router, demo (a four-stroke engine) | S |
| `AnimatedSceneView`: shapes, WAAPI tweens, controls, captions, reduced motion | M |
| Path following and stroke drawing | S |
| Curated Lottie set with self-hosted WASM (optional) | S |

## Acceptance criteria

- "Animate how a four-stroke engine works" shows a scene with four captioned steps; play, pause, next, previous and scrub work.
- With reduced motion on, nothing tweens and every step's end state is reachable with the buttons.
- An invalid tween target id is skipped, not fatal (log once).
- The demo spec renders in jsdom with `element.animate` stubbed.
- Theme switch recolours shapes mid-animation without restarting.
