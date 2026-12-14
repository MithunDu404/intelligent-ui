import { useEffect, useRef, useState } from "react";
import type { CircleMarker, LayerGroup, Map as LeafletMap } from "leaflet";
import { CURVE, after, still } from "../motion.ts";
import { usePicking } from "../pick.ts";
import { uniqueNames } from "../spec-text.ts";
import type { MapView as Spec } from "../visual-spec.gen.ts";
import { DETAIL, drawLand, setLabels, shortName } from "./map-land.ts";
import { distance, flight, minutes, onward, together, type Spot } from "./map-text.ts";

type Leaflet = typeof import("leaflet");
const MAX_NAMED = 4;
const DRIVE = 900;   // ms: how long the road takes to draw
const HOW = { driving: "by car", walking: "on foot", cycling: "by bicycle" };

const text = (words: string, more?: string | null) => {
  const el = document.createElement("span");
  el.textContent = words;
  if (more) { const note = document.createElement("small"); note.textContent = more; el.append(note); }
  return el;
};

/** Leaflet: our own countries from far away, OpenStreetMap's streets from near. Everything comes from the spec; names are set as text, never HTML. */
export default function MapView({ spec, streaming }: { spec: Spec; streaming: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const [made, setMade] = useState<{ L: Leaflet; map: LeafletMap; shapes: LayerGroup; pins: LayerGroup; countries: LayerGroup } | null>(null);
  const [noTiles, setNoTiles] = useState(false);
  const [failed, setFailed] = useState<Error | null>(null);
  if (failed) throw failed;
  const drawn = useRef<CircleMarker[]>([]);
  const halts = useRef<CircleMarker[]>([]);
  const { picked, marked, toggle, live } = usePicking();
  const shown = useRef<string[]>([]);
  const press = useRef(toggle);
  press.current = toggle;

  useEffect(() => {
    let map: LeafletMap | undefined;
    let live = true;
    let loaded = false;
    const ro = new ResizeObserver(() => map?.invalidateSize());
    (async () => {
      const L = (await import("leaflet")).default as unknown as Leaflet;
      if (!live || !el.current) return;
      // The page scrolls, not the map: on a touch screen it takes two fingers, with a mouse the buttons zoom.
      map = L.map(el.current, { scrollWheelZoom: false, dragging: !matchMedia("(pointer: coarse)").matches, minZoom: 1, zoomSnap: 0.25 }).setView([20, 0], 2);
      map.attributionControl.setPrefix(false);
      drawLand(L, map);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        minZoom: DETAIL, maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).on("tileerror", () => setNoTiles(!loaded)).on("tileload", () => { loaded = true; setNoTiles(false); }).addTo(map);
      ro.observe(el.current);
      setMade({ L, map, shapes: L.layerGroup().addTo(map), pins: L.layerGroup().addTo(map), countries: L.layerGroup().addTo(map) });
    })().catch((e: Error) => { if (live) setFailed(e); });
    return () => {
      live = false;
      ro.disconnect();
      if (map) (map as unknown as { _animatingZoom: boolean })._animatingZoom = false;   // or Leaflet ends the zoom on a map that is gone
      map?.remove();
      setMade(null);
    };
  }, []);

  const { found, route, markers } = spec;
  const [lines, areas, stops] = [spec.lines ?? [], spec.areas ?? [], found?.stops ?? []];
  const names = uniqueNames(markers.map((m) => m.name));
  const contents = JSON.stringify([markers, lines, areas, found]);
  const listed = markers.length > MAX_NAMED;
  useEffect(() => {
    if (!made) return;
    const { L, map, shapes, pins } = made;
    pins.clearLayers();
    shapes.clearLayers();
    const was = shown.current;
    const all = [...names, ...lines.map((l) => `line ${l.name}`), ...areas.map((a) => `area ${a.name}`), ...(found?.line.length ? ["the road"] : [])];
    const fresh = live ? names.filter((n) => !was.includes(n)) : [];
    shown.current = all;
    const bounds = L.latLngBounds([]);

    const road = (found?.line ?? []) as Spot[];
    const spots = (points: { lat: number; lon: number }[]) => points.map((p): Spot => [p.lat, p.lon]);
    const shape = (points: Spot[], look?: string) => onward(look === "flight" ? points.slice(1).flatMap((p, i) => flight(points[i], p)) : points);
    const over = [...lines.map((l) => shape(spots(l.points), l.look)), ...areas.map((a) => shape(spots(a.points ?? []))), shape(road)].some((way) => way.some((p) => Math.abs(p[1]) > 180));
    const seat = together([...markers, ...stops, ...lines.flatMap((l) => l.points), ...areas.flatMap((a) => [...(a.points ?? []), ...(a.center ? [a.center] : [])])].map((p) => p.lon).concat(road.map((p) => p[1])), over);
    const seated = (points: Spot[], look?: string) => shape(points.map(([lat, lon], i) => [lat, i ? lon : seat(lon)]), look);

    for (const a of areas) {
      const area = a.center && a.radius_km && a.radius_km > 0 ? L.circle([a.center.lat, seat(a.center.lon)], { radius: a.radius_km * 1000, className: "map-area" })
        : a.points && a.points.length > 2 ? L.polygon(seated(spots(a.points)), { className: "map-area" }) : null;
      if (!area) continue;
      area.bindTooltip(text(a.name), { sticky: true }).addTo(shapes);
      bounds.extend(area.getBounds());
    }
    for (const l of lines) {
      if (l.points.length < 2) continue;
      const line = L.polyline(seated(spots(l.points), l.look), { className: `map-line map-line-${l.look}` });
      line.bindTooltip(text(l.name), { sticky: true }).addTo(shapes);
      bounds.extend(line.getBounds());
    }
    if (road.length) {
      const way = seated(road);
      L.polyline(way, { className: "map-road-edge", interactive: false }).addTo(shapes);
      bounds.extend(L.polyline(way, { className: "map-road", interactive: false }).addTo(shapes).getBounds());
    }
    halts.current = stops.map((s) => {
      bounds.extend([s.lat, seat(s.lon)]);
      return L.circleMarker([s.lat, seat(s.lon)], { radius: 7, weight: 3, className: "map-stop" })
        .bindTooltip(text(s.name.split(",")[0]), { permanent: stops.length <= MAX_NAMED, direction: "top", offset: [0, -12], opacity: 1 }).addTo(shapes);
    });
    drawn.current = markers.map((m, i) => {
      bounds.extend([m.lat, seat(m.lon)]);
      return L.circleMarker([m.lat, seat(m.lon)], { radius: 8, weight: 2.5, className: "pin" })
        .bindTooltip(text(shortName(m.name), m.note), { permanent: markers.length <= MAX_NAMED, direction: "top", offset: [0, -12], opacity: 1, className: markers.length > 1 ? "label-short" : "" })
        .on("click", () => press.current?.(names[i])).on("mouseover mouseout", (e) => { e.target.getTooltip().getElement()?.classList.toggle("label-open", e.type === "mouseover"); }).addTo(pins);
    });
    for (const [i, name] of fresh.entries()) {
      const pin = drawn.current[names.indexOf(name)].getElement() as SVGElement;
      pin.classList.add("pin-new");
      pin.style.animationDelay = `${after(i)}ms`;
    }
    // It moves only when something would be out of sight, or when something was taken away.
    const grown = was.length > 0 && was.every((n) => all.includes(n));
    const drawing = road.length > 0 && !!live && !was.includes("the road") && !still();
    if (bounds.isValid() && !(grown && map.getBounds().contains(bounds))) {
      const zoom = map.getBoundsZoom(bounds, false, L.point(112, 112));
      map.fitBounds(bounds, { padding: [56, 56], maxZoom: zoom < DETAIL ? zoom : Math.min(14, Math.floor(zoom)), animate: was.length > 0 && !drawing && !still() });   // streets are only sharp at whole steps
    }
    if (drawing) {
      const path = el.current!.querySelector<SVGPathElement>(".map-road")!;
      const length = path.getTotalLength();
      path.animate([{ strokeDasharray: `${length}`, strokeDashoffset: length }, { strokeDasharray: `${length}`, strokeDashoffset: 0 }], { duration: DRIVE, easing: CURVE.move });
    }
  }, [made, contents]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!made) return;
    const place = () => {
      made.map.options.zoomSnap = made.map.getZoom() < DETAIL - 1 ? 0.25 : 1;
      setLabels(made.L, made.map, [...drawn.current, ...halts.current], made.countries);
    };
    place();
    made.map.on("moveend resize", place);
    return () => { made.map.off("moveend resize", place); };
  }, [made, contents]);
  useEffect(() => {
    const on = picked.length ? picked : marked;
    drawn.current.forEach((pin, i) => {
      const name = names[i];
      pin.getElement()?.classList.toggle("pin-quiet", on.length > 0 && !on.includes(name));
      pin.getElement()?.classList.toggle("pin-on", picked.includes(name));
      pin.getTooltip()?.getElement()?.classList.toggle("label-on", picked.includes(name));
    });
  }, [made, contents, picked, marked]);   // eslint-disable-line react-hooks/exhaustive-deps

  function find(pin?: CircleMarker) {
    if (!made || !pin) return;   // the map is still loading
    [...drawn.current, ...halts.current].forEach((p) => { if (p !== pin && !p.getTooltip()?.options.permanent) p.closeTooltip(); });
    made.map.panTo(pin.getLatLng());
    pin.openTooltip();
  }

  const others = ([["Lines", lines], ["Areas", areas]] as const).flatMap(([what, all]) => (all.length ? [`${what}: ${all.map((x) => x.name).join(", ")}`] : []));
  return (
    <div className="map" role="group" aria-label={spec.title}>
      <div ref={el} className="map-canvas" role="group" aria-label="Map" />
      {noTiles && <p className="quiet small" role="status">The streets couldn't load. The places are still in the right spots.</p>}
      {route && !found && streaming && <p className="quiet small" role="status">Finding the way…</p>}
      {route && found?.problem && <p className="problem" role="status">The way couldn't be found: {found.problem}.</p>}
      {route && found && found.km !== null && found.minutes !== null && (
        <p className="map-way"><b>{distance(found.km, navigator.language)}, about {minutes(found.minutes)} {HOW[route.mode]}</b> <span className="quiet small">without traffic</span></p>
      )}
      <ul className={listed ? "places" : "places places-few"}>
        {markers.map((m, i) => <li key={i}><button type="button" className="link" aria-pressed={picked.includes(names[i])} onClick={() => { find(drawn.current[i]); toggle?.(names[i]); }}>{m.name}</button></li>)}
        {stops.map((s, i) => <li key={`stop ${i}`}><button type="button" className="link" onClick={() => find(halts.current[i])}>{s.name.split(",")[0]}</button></li>)}
      </ul>
      {others.length > 0 && <p className="sr-only">{others.join(". ")}</p>}
    </div>
  );
}
