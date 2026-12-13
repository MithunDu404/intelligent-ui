# Globe

**Priority: 11. Effort: M. Library: `globe.gl` 2.46.2 (MIT, built on three.js; ~575 KB gzip measured including three). Alternative: MapLibre GL JS 6.22.0 (BSD-3-Clause, ~301 KB gzip) which has a globe projection.**

## Summary

A spinning 3D Earth is the right visual for things that are global by nature: flight routes between continents, where earthquakes happened this year, the spread of a language, time zones, the International Space Station's path, "where are the world's tallest mountains". On a flat Leaflet map, long routes look wrong (straight lines instead of great circles) and polar regions are distorted.

It is also the heaviest visual in this research, so it comes last and loads only on demand.

### Which library

| Option | Size | Pros | Cons |
| --- | --- | --- | --- |
| **globe.gl** | ~575 KB | One object, many layers out of the box: points, arcs, polygons, paths, heatmaps, hexagon bins, labels, rings, HTML markers, custom 3D objects, tiles; easy to theme | Large; imports all of three; textures needed |
| MapLibre GL `projection: "globe"` | ~301 KB | Real vector map you can zoom into street level; style JSON | Needs a vector tile source (self-hosted or a provider with a key); styling and data layers are more work |
| deck.gl `_GlobeView` | large | Powerful for big data | Globe view is still marked experimental; heavy |
| Own three.js sphere | reuses the `scene3d` chunk | Smallest if `scene3d` exists | You build arcs, picking, labels yourself |

Recommendation: **globe.gl** for a `globe` component. If `research/3d-views/` lands first and bundle size matters more than build time, build the globe on the `scene3d` three.js chunk instead (a textured sphere plus arcs is about 300 lines).

## Schema

```python
class GlobePoint(Strict):
    lat: float
    lon: float
    label: str
    value: float | None          # bar height or ring size
    group: str | None

class GlobeArc(Strict):
    from_lat: float
    from_lon: float
    to_lat: float
    to_lon: float
    label: str | None
    group: str | None

class Globe(Strict):
    component: Literal["globe"]
    title: str
    points: list[GlobePoint] | None      # up to 2,000
    arcs: list[GlobeArc] | None          # up to 300
    style: Literal["points", "bars", "rings"]
    focus: GlobePoint | None             # where to start the camera; null = fit data
    auto_rotate: bool
    caption: str | None
```

Places named but not given coordinates (cities, countries) are a problem the model handles badly: it writes approximate coordinates from memory. For cities this is usually within a few kilometres, which is fine at globe scale. For accuracy, reuse the server geocoder from `research/map-routes-areas/` and let the model write names in a `places` field that the server resolves; not needed for the first version.

Country shapes (choropleth, "colour countries by population") need boundary GeoJSON. Ship Natural Earth's 1:110m countries (public domain) as a static file in `web/public/geo/` (create the folder; the repo has no `web/public/` yet) and let the model refer to countries by ISO 3166-1 alpha-3 code (`Literal` enum), never by shape. That is a follow-up component (`world_choropleth`) that can also render on a flat map.

## Rendering (`web/src/components/GlobeView.tsx`)

```ts
const { default: Globe } = await import("globe.gl");
const g = new Globe(el, { animateIn: !reducedMotion })
  .globeImageUrl("/textures/earth-day-2k.jpg")      // self-hosted, see below
  .bumpImageUrl(null)
  .backgroundColor("rgba(0,0,0,0)")
  .pointsData(points).pointLat("lat").pointLng("lon").pointLabel(p => escapeHtml(p.label))
  .arcsData(arcs).arcStartLat("from_lat").arcStartLng("from_lon").arcEndLat("to_lat").arcEndLng("to_lon")
  .arcDashLength(0.4).arcDashGap(0.2).arcDashAnimateTime(reducedMotion ? 0 : 2000);
g.controls().autoRotate = spec.auto_rotate && !reducedMotion;
```

- **Labels**: globe.gl's `*Label` accessors set tooltip content as HTML. Always escape (`textContent`-equivalent escaping of `& < > " '`) before returning; the model's labels must never be inserted as raw HTML.
- **Textures**: globe.gl's examples load textures from unpkg (`three-globe/example/img/...`). Do not do that in production: copy a 2K Earth texture into `web/public/textures/` (Vite serves `web/public/` at the site root). NASA's Blue Marble imagery is public domain (NASA media usage guidelines); a 2048×1024 JPEG is about 300 KB. Provide a dark-theme variant (night lights) and swap on theme change.
- `style: "bars"` uses `pointAltitude(value scaled)`; `rings` uses `ringsData`.
- Size: follow the card width with a `ResizeObserver` and `g.width(w).height(h)`; height 420 px.
- Pause rendering off screen (`g.pauseAnimation()` / `resumeAnimation()` from an `IntersectionObserver`).
- WebGL fallback: when WebGL is missing, render the same points and arcs on the existing Leaflet map (convert arcs to great-circle polylines).
- Dispose with `g._destructor()` where available, and remove the canvas; share the WebGL context budget with `scene3d` cards.

## Router

```python
("globe", re.compile(r"\b(globe|around the world|worldwide|across (the )?continents|flights? (from|between)|global (map|distribution))\b", re.I), "globe"),
```

Kind hint `map` stays with the flat map; add `globe` as its own hint.

## Security

- Escape all labels; the model never supplies texture URLs or HTML.
- Self-host textures so no third-party CDN sees users' requests; CSP `img-src 'self' blob: data:`.
- Cap points and arcs.

## Effort

| Step | Effort |
| --- | --- |
| Schema, router, prompt, demo (busiest flight routes) | S |
| View with layers, escaping, textures (light and dark), resize, pause | M |
| Leaflet fallback | S |
| Country choropleth follow-up with Natural Earth data | M |

## Acceptance criteria

- "Show flights from London to Tokyo, New York and Sydney" draws three animated arcs on a globe.
- A label containing `<img src=x onerror=alert(1)>` shows as text.
- No network request leaves the app's origin when a globe card renders.
- With WebGL disabled, the same data shows on a flat map.
- The globe chunk loads only when a `globe` card appears.
