# 3D views

**Priority: 6. Effort: L overall (M for the declarative scene). Libraries: three.js r187 (`three@0.187.0`, MIT); optionally `@google/model-viewer` 4.4.0 (Apache-2.0) for glTF models and `echarts-gl` 2.1.0 (MIT) for 3D charts.**

## Summary

3D helps for shapes and space: molecules and crystals, solar system scale, geometry solids and their cross-sections, 3D vectors, a room layout, a mechanical part, data with three dimensions. Four routes, each for a different need:

| Route | Model writes | Runs in | Size (gzip, measured) | Use for |
| --- | --- | --- | --- | --- |
| **`scene3d`** (new Tier 1) | primitives, positions, colours, labels, camera | main page, three.js | ~135 KB (scene, camera, meshes, lights, `OrbitControls`) | most "show me this in 3D" answers |
| **`chart3d`** (new Tier 1) | a 3D bar, scatter or surface dataset | main page, `echarts-gl` | add to ECharts; check before adopting | 3D data |
| **`model3d`** (new Tier 1) | the id of a vetted glTF model | main page, `<model-viewer>` | ~295 KB including three | real objects: a heart, an engine, a planet |
| **Widget with three.js** | free JavaScript | sandboxed iframe | loaded from the pinned CDN | anything custom or interactive |

Build `scene3d` first. Writing three.js code freely is where models fail most (wrong imports, cameras pointing nowhere, black screens); a small declarative scene removes those failure modes. Use the widget route for the long tail.

React Three Fiber (`@react-three/fiber` 9.8.2) is the idiomatic React wrapper, but it adds a reconciler (~243 KB gzip together with three) to render what a 150-line imperative component can do. Use plain three.js in a `useEffect`, like the existing Leaflet and ECharts views.

## `scene3d`

### Schema

```python
Vec3 = tuple[float, float, float]   # export as an array of 3 numbers; check strict mode accepts prefixItems,
                                    # otherwise use class V3(Strict): x: float; y: float; z: float

class Object3D(Strict):
    id: str
    kind: Literal["box", "sphere", "cylinder", "cone", "torus", "plane", "arrow", "line", "tube", "text", "points"]
    position: V3
    rotation_deg: V3 | None
    size: V3 | None              # box w,h,d; plane w,h; others use radius/height below
    radius: float | None
    height: float | None
    points: list[V3] | None      # line, tube, points
    color: Literal["fg", "muted", "accent", "p1", "p2", "p3", "p4", "p5"]
    opacity: float | None        # 0.1 to 1
    wireframe: bool
    label: str | None            # a 2D label pinned to the object

class Camera(Strict):
    position: V3
    look_at: V3

class Spin(Strict):
    target: str                  # object id or "scene"
    axis: Literal["x", "y", "z"]
    degrees_per_second: float

class Scene3D(Strict):
    component: Literal["scene3d"]
    title: str
    objects: list[Object3D]      # up to 200
    camera: Camera | None        # null = auto-fit to the objects
    axes: bool                   # show x, y, z axes with labels
    grid: bool
    spin: list[Spin] | None
    caption: str | None
```

### Rendering (`web/src/components/Scene3DView.tsx`)

- Lazy-load three inside the effect: `const THREE = await import("three"); const { OrbitControls } = await import("three/addons/controls/OrbitControls.js");`. Vite resolves `three/addons/*` from the package's `exports`.
- One `WebGLRenderer` per card with `antialias: true`, sized by a `ResizeObserver`, `setPixelRatio(Math.min(devicePixelRatio, 2))`.
- Geometries: `BoxGeometry`, `SphereGeometry(32 segments)`, `CylinderGeometry`, `ConeGeometry`, `TorusGeometry`, `PlaneGeometry`; arrows with `ArrowHelper`; lines with `Line` + `BufferGeometry`; tubes with `TubeGeometry(CatmullRomCurve3)`; point clouds with `Points`.
- Materials: `MeshStandardMaterial` with colours from the theme palette; a hemisphere light plus one directional light; background transparent so the card background shows.
- Labels: HTML elements positioned by projecting each labelled object's position every frame (`vector.project(camera)`), text set with `textContent`. Avoids loading fonts for `TextGeometry`.
- Auto-fit: compute a `Box3` over all objects and place the camera so it fits with 20% margin when `camera` is null.
- Controls: `OrbitControls` with damping; "reset view" button; disable zoom on scroll unless the canvas is focused (same pattern as the map's `scrollWheelZoom: false`).
- Render on demand: render only when controls change or a spin is active; stop the loop when the card is off screen (`IntersectionObserver`). Saves battery on phones.
- Reduced motion: ignore `spin`.
- Fallback: if WebGL is unavailable (`renderer` throws), show the caption, a static list of objects, and "3D isn't available on this device".
- Accessibility: `role="img"` on the canvas with `aria-label` from title plus caption; a hidden list of labelled objects.
- Dispose geometries, materials and the renderer in cleanup; browsers cap live WebGL contexts (about 16), so a feed of many 3D cards must dispose off-screen ones and re-create on scroll back.

### Writer guidance

```
For scene3d, use units where the whole scene fits in -10..10 on each axis. y is up.
Prefer 3 to 40 objects. Give a label only to parts the answer talks about.
Use spin only for a turntable view or a planet's rotation. Leave camera null unless a specific view matters.
```

## `chart3d` with echarts-gl

`echarts-gl` 2.1.0 lists ECharts `^5.1.2 || ^6.0.0` as its peer dependency and adds `bar3D`, `scatter3D`, `surface` and `line3D` series. It ships its own WebGL layer, and it was last published in May 2026. Before adopting it: measure its chunk in this app, check that it works with ECharts 6.1's new default theme, and check it does not use `eval`. If any check fails, render 3D data with `scene3d` (`points` for scatter, `box` for bars) instead.

Schema sketch: `{ component: "chart3d", kind: "bar"|"scatter"|"surface", x_label, y_label, z_label, points: [{x, y, z, label}] }`.

## `model3d` with model-viewer

`<model-viewer>` is a web component for showing glTF and GLB models with orbit controls, optional AR and hotspots; it needs three.js as a peer dependency at the version it tests ([model-viewer README](https://unpkg.com/@google/model-viewer@4.4.0/README.md)). Measured ~295 KB gzip.

Version clash to plan for: `@google/model-viewer` 4.4.0 declares `three: ^0.183.0` as its peer dependency, which for a 0.x version means 0.183.x only. If `scene3d` uses `three@0.187.0`, npm will refuse the install or the app will carry two copies of three. Either pin the app's three to 0.183.x while model-viewer is in use, or load model-viewer's own prebuilt bundle (which includes its three) only on `model3d` cards and accept the duplicate.

Do **not** let the model write a model URL: it will invent ones that 404, or point at an untrusted host. Instead:

- Keep a server-side catalogue (`server/app/models3d.json`) of vetted models with an id, a title, tags, a licence and a file stored in `web/public/models/` (for example from the Khronos glTF Sample Assets, the Smithsonian 3D open-access set, or NASA's 3D resources; check each model's licence and keep the attribution).
- The schema is `{ component: "model3d", title, model_id: Literal[...ids from the catalogue], hotspots: [{ position: V3, label }] | null }`. Generate the `Literal` from the catalogue at export time so the model can only pick real ids.
- Serve files from the app's own origin; the page CSP then needs nothing extra.

## Widget with three.js

After `research/widget-sandbox/`, the model may `import * as THREE from "three"` and `three/addons/...`. WebGL works inside a `sandbox="allow-scripts"` iframe. Give the widget a fixed aspect ratio (`host.size({ aspect: 16/9 })`) since a canvas has no intrinsic height. Use this for interactive 3D (drag a slider to change a molecule's bond angle, a playable demo).

## Router

```python
("3d", re.compile(r"\b(3d|3-d|three.dimensional|in 3 dimensions|rotate (the|a) model|solid (shape|figure)|cube|sphere|cylinder|cone|pyramid)\b", re.I), "scene3d"),
```

Place before `math`, since "volume of a cylinder" should still be a formula: only route to `scene3d` when the intent also contains "show", "draw" or "3d". Leave it to the classifier otherwise.

## Security

- `scene3d` and `chart3d` take numbers and enum values only; labels are text nodes. No code or URLs from the model reach three.js.
- `model3d` only loads files from the app's own origin, chosen from a fixed list.
- WebGL in the main page is a GPU resource risk (a scene with 10 million triangles can hang a phone): cap `objects` at 200, sphere segments at 32, tube segments at 128, points at 20,000.

## Effort

| Step | Effort |
| --- | --- |
| `scene3d` schema, prompt, router, demo (the solar system or a water molecule) | S |
| `Scene3DView` with geometries, labels, auto-fit, controls, on-demand rendering, disposal | M |
| WebGL context limit handling across many cards | S |
| `model3d` catalogue, model-viewer view, 5 starter models | M |
| `chart3d` evaluation and view | S to M |

## Acceptance criteria

- "Show a water molecule in 3D" renders three labelled spheres with bonds that the user can rotate; the theme switch recolours them.
- With 20 `scene3d` cards in the feed, scrolling does not hit "too many active WebGL contexts".
- With WebGL disabled (Playwright `--disable-gpu --disable-webgl`), the card shows the fallback text, not an error.
- `model3d` with an unknown id is rejected by schema validation.
- The `scene3d` chunk stays under 160 KB gzip.
