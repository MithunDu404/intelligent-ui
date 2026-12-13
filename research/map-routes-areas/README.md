# Maps: routes, areas, lines and better pins

**Priority: 3. Effort: M. Libraries: Leaflet 1.9.4 (already installed, BSD-2-Clause); OSRM or openrouteservice on the server for real routes.**

## Summary

`MapView` draws circle markers only. A question like "how do I get from Howrah station to Victoria Memorial" matches the router's `route|directions` rule and then shows two pins. This report adds:

1. **Routes** that follow real roads, computed on the server by a routing engine, never drawn by the model.
2. **Lines** the model may draw itself (a flight path, a river, a trek outline) from coordinates it was given.
3. **Areas**: circles (a radius around a point) and polygons (a district, a delivery zone).
4. **Richer pins**: categories with colours, numbered stops, and a short description.
5. **Fit, legend and accessibility** for all of the above.

Stay on **Leaflet**: it is ~42 KB gzip, already installed, and does polylines, polygons, circles and GeoJSON natively. MapLibre GL JS 6.22.0 (BSD-3-Clause) adds vector tiles, 3D terrain and a globe view, but costs ~301 KB gzip and needs a vector tile source; consider it only together with `research/globe/` or if 3D terrain becomes a goal.

## Schema

Replace `MapView` in `server/schemas/components.py` with:

```python
MarkerKind = Literal["place", "start", "end", "stop", "food", "stay", "transport", "warning"]

class Marker(Strict):
    name: str
    lat: float
    lon: float
    kind: MarkerKind              # NEW: colour and icon
    note: str | None              # NEW: one short line shown in the popup

class Line(Strict):
    name: str
    points: list[LatLon]          # 2 to 500 points
    style: Literal["solid", "dashed", "arc"]   # arc = great-circle look for flights

class LatLon(Strict):
    lat: float
    lon: float

class Area(Strict):
    name: str
    shape: Literal["circle", "polygon"]
    center: LatLon | None         # circle only
    radius_m: float | None        # circle only
    points: list[LatLon] | None   # polygon only, 3+ points

class RouteRequest(Strict):
    from_name: str
    to_name: str
    via: list[str] | None
    mode: Literal["driving", "walking", "cycling"]

class MapView(Strict):
    component: Literal["map"]
    title: str
    markers: list[Marker]
    lines: list[Line] | None
    areas: list[Area] | None
    route: RouteRequest | None    # the server fills `route_geometry`; the model never writes it
```

The model writes `route` as **names**, not coordinates or geometry. A post-processing step on the server (below) geocodes the names and asks a routing engine for the road geometry, then patches the spec with:

```json
"route_result": {"distance_km": 4.8, "duration_min": 18, "mode": "driving",
                 "geometry": [[22.5851, 88.3468], ...], "source": "OSRM"}
```

`route_result` is not in the model's schema (the model can't fake it); add it to a separate `MapViewRendered` schema the browser validates, or make it a nullable field the writer prompt says to leave `null`.

## Server: geocoding and routing

New module `server/app/geo.py`, called from both the text and voice paths after the writer finishes a `map` spec and before the final `done`:

1. **Geocode** each name in `route` with Nominatim (`https://nominatim.openstreetmap.org/search?format=jsonv2&q=...`). Nominatim's policy allows at most 1 request a second with an identifying User-Agent; cache results. For production use a hosted geocoder or self-host Nominatim or Photon.
2. **Route** with one of:

| Engine | Cost | Limits and terms | Fit |
| --- | --- | --- | --- |
| OSRM demo server (`router.project-osrm.org`) | free | No numeric limit, but "excessive use is not allowed"; must send a real User-Agent and show ODbL and OSRM attribution; can be withdrawn any time; no paywalled commercial use ([OSRM policy](https://github.com/Project-OSRM/osrm-backend/wiki/API%20Usage%20Policy)) | development and demos only |
| openrouteservice | free key | daily and per-minute quotas on the free plan (check the current plan page) | small production use |
| Self-hosted OSRM or Valhalla (Docker, one region's OSM extract) | a small server | none | production; an India extract fits on a modest VM |
| GraphHopper, Mapbox, Google | paid | commercial terms | if already licensed |

Use OSRM's `/route/v1/{profile}/{lon,lat};{lon,lat}?overview=simplified&geometries=geojson` and convert `[lon, lat]` pairs to `[lat, lon]` for Leaflet. Simplify to at most 500 points before sending (Douglas-Peucker, `shapely.simplify` or a 20-line function) so the spec stays under the 12 KB inline limit.

3. Emit the result as one more `ui.patch` (it goes through the same `PatchStreamer`, so seq numbers stay ordered).
4. On any failure, patch `route_result: null` and add a marker note "Route unavailable"; never let the model's guess stand in for a route.

Configuration in `server/.env.example`:

```
ROUTING_PROVIDER=osrm            # osrm | ors | none
ROUTING_URL=https://router.project-osrm.org
ORS_API_KEY=
GEOCODER_URL=https://nominatim.openstreetmap.org
APP_USER_AGENT=IntelligentUI/0.1 (contact: set-me)
```

## Rendering (`web/src/components/MapView.tsx`)

- `lines`: `L.polyline(points, { color: accent, weight: 4, dashArray: style === "dashed" ? "6 8" : undefined })`. For `arc`, interpolate a great-circle path (about 64 points) in a helper; no plugin needed.
- `areas`: `L.circle(center, { radius })` and `L.polygon(points)`, fill at 15% opacity of a palette colour.
- `route_result`: a thick line in the accent colour with a white casing (draw twice, 7 px white then 4 px accent), start and end markers, and a small panel over the map: "4.8 km · about 18 min by car · via OSRM".
- Marker kinds: keep `circleMarker` and vary colour per kind from `CHART_COLORS`; number `stop` markers 1, 2, 3 with a `divIcon` whose text is set with `textContent`.
- Popups: build a DOM node with `textContent` for name and note, as the tooltip does today. Never bind an HTML string.
- `fitBounds` over markers, line points, polygon points and circle bounds together.
- Legend: a list under the map (also the screen-reader fallback) with every marker, line and area name; for a route, the distance and time.
- Dark mode: add a CSS filter on the tile pane (`filter: invert(1) hue-rotate(180deg) brightness(.9) contrast(.9)`) or switch to a dark tile style if you use a provider that has one.

## Tiles

`MapView` loads tiles straight from `tile.openstreetmap.org`. The OSM Foundation's policy requires clear attribution, an identifying User-Agent and a valid Referer, honouring cache headers, and no heavy use or bulk downloading; access can be blocked without notice and there is no SLA ([OSM tile policy](https://operations.osmfoundation.org/policies/tiles/)). Fine for development; before real traffic, move to a tile provider with a plan (MapTiler, Stadia, Thunderforest, Geoapify) or self-host, and make the tile URL a setting (`TILE_URL`, `TILE_ATTRIBUTION`).

## Router

Change the map rule so a route request keeps working:

```python
("map", re.compile(r"\b(map|where is|route|directions|how (do i|to) get|distance from|near(by)?|location|area of|zone)\b", re.I), "map"),
```

`SPEC_SYSTEM` addition: "For a map, only use coordinates you were given or that are well known landmarks; for directions, fill `route` with place names and leave the route geometry to the server."

## Security and privacy

- Geocoding and routing calls go from the server, so the user's IP is not sent to third parties; the place names are.
- Never geocode a user's home address without them asking; the prompt should not volunteer it.
- Coordinates and names are data. Popups and labels use `textContent`.

## Effort

| Step | Effort |
| --- | --- |
| Lines, areas, marker kinds, legend, fit | S |
| `geo.py` with Nominatim and OSRM, caching, patching the spec | M |
| Tile provider setting and dark tiles | S |

## Acceptance criteria

- "Route from Howrah station to Victoria Memorial" shows a road-following line, start and end pins, and distance and time from the routing engine.
- With `ROUTING_PROVIDER=none` or a routing error, the map still shows both pins and says the route is unavailable.
- "Show a 5 km radius around IIEST Shibpur" shows a circle of the right size.
- The spec the browser receives for a long route stays under 12 KB.
- No HTML from the spec reaches the DOM (test with a marker named `<img src=x onerror=alert(1)>`).
