import { useEffect, useRef, useState } from "react";
import type { CircleMarker, LayerGroup, Map as LeafletMap } from "leaflet";
import { CURVE, after, still } from "../motion.ts";
import { usePicking } from "../pick.ts";
import { formatNumber, uniqueNames } from "../spec-text.ts";
import type { MapView as Spec } from "../visual-spec.gen.ts";
import { flight, minutes, type Spot } from "./map-text.ts";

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

/** Leaflet with OpenStreetMap tiles. Everything comes from the spec; names are set as text, never HTML. */
export default function MapView({ spec, streaming }: { spec: Spec; streaming: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const [made, setMade] = useState<{ L: Leaflet; map: LeafletMap; shapes: LayerGroup; pins: LayerGroup } | null>(null);
  const [noTiles, setNoTiles] = useState(false);
  const drawn = useRef<CircleMarker[]>([]);
  const { picked, marked, toggle, live } = usePicking();
  const shown = useRef<string[]>([]);
  const press = useRef(toggle);
  press.current = toggle;

  useEffect(() => {
    let map: LeafletMap | undefined;
    let live = true;
    const ro = new ResizeObserver(() => map?.invalidateSize());
    (async () => {
      const L = (await import("leaflet")).default as unknown as Leaflet;
      if (!live || !el.current) return;
      // The page scrolls, not the map: on a touch screen it takes two fingers, with a mouse the buttons zoom.
      map = L.map(el.current, { scrollWheelZoom: false, dragging: !matchMedia("(pointer: coarse)").matches }).setView([20, 0], 2);
      map.attributionControl.setPrefix(false);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).on("tileerror", () => setNoTiles(true)).on("tileload", () => setNoTiles(false)).addTo(map);
      ro.observe(el.current);
      setMade({ L, map, shapes: L.layerGroup().addTo(map), pins: L.layerGroup().addTo(map) });
    })();
    return () => { live = false; ro.disconnect(); map?.remove(); setMade(null); };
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

    for (const a of areas) {
      const shape = a.center && a.radius_km ? L.circle([a.center.lat, a.center.lon], { radius: a.radius_km * 1000, className: "map-area" })
        : a.points && a.points.length > 2 ? L.polygon(a.points.map((p) => [p.lat, p.lon] as Spot), { className: "map-area" }) : null;
      if (!shape) continue;
      shape.bindTooltip(text(a.name), { sticky: true }).addTo(shapes);
      bounds.extend(shape.getBounds());
    }
    for (const l of lines) {
      const points = l.points.map((p) => [p.lat, p.lon] as Spot);
      if (points.length < 2) continue;
      const line = L.polyline(l.look === "flight" ? points.slice(1).flatMap((p, i) => flight(points[i], p)) : points, { className: `map-line map-line-${l.look}` });
      line.bindTooltip(text(l.name), { sticky: true }).addTo(shapes);
      bounds.extend(line.getBounds());
    }
    const road = (found?.line ?? []) as Spot[];
    if (road.length) {
      L.polyline(road, { className: "map-road-edge", interactive: false }).addTo(shapes);
      bounds.extend(L.polyline(road, { className: "map-road", interactive: false }).addTo(shapes).getBounds());
    }
    for (const s of stops) {
      L.circleMarker([s.lat, s.lon], { radius: 7, weight: 3, className: "map-stop", interactive: false })
        .bindTooltip(text(s.name.split(",")[0]), { permanent: true, direction: "top", offset: [0, -7] }).addTo(shapes);
      bounds.extend([s.lat, s.lon]);
    }
    drawn.current = markers.map((m, i) => {
      bounds.extend([m.lat, m.lon]);
      return L.circleMarker([m.lat, m.lon], { radius: 8, weight: 2.5, className: "pin" })
        .bindTooltip(text(m.name, m.note), { permanent: markers.length <= MAX_NAMED, direction: "top", offset: [0, -8] }).on("click", () => press.current?.(names[i])).addTo(pins);
    });
    for (const [i, name] of fresh.entries()) {
      const pin = drawn.current[names.indexOf(name)].getElement() as SVGElement;
      pin.classList.add("pin-new");
      pin.style.animationDelay = `${after(i)}ms`;
    }
    // It moves only when something would be out of sight, or when something was taken away.
    const grown = was.length > 0 && was.every((n) => all.includes(n));
    const drawing = road.length > 0 && !!live && !was.includes("the road") && !still();
    if (bounds.isValid() && !(grown && map.getBounds().contains(bounds))) map.fitBounds(bounds, { padding: [48, 48], maxZoom: 14, animate: was.length > 0 && !drawing && !still() });
    if (drawing) {
      const path = el.current!.querySelector<SVGPathElement>(".map-road")!;
      const length = path.getTotalLength();
      path.animate([{ strokeDasharray: `${length}`, strokeDashoffset: length }, { strokeDasharray: `${length}`, strokeDashoffset: 0 }], { duration: DRIVE, easing: CURVE.move });
    }
  }, [made, contents]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const on = picked.length ? picked : marked;
    drawn.current.forEach((pin, i) => {
      const name = names[i];
      pin.getElement()?.classList.toggle("pin-quiet", on.length > 0 && !on.includes(name));
      pin.getElement()?.classList.toggle("pin-on", picked.includes(name));
    });
  }, [made, contents, picked, marked]);   // eslint-disable-line react-hooks/exhaustive-deps

  function find(i: number) {
    drawn.current.forEach((p, j) => { if (j !== i) p.closeTooltip(); });
    made?.map.panTo(drawn.current[i].getLatLng());
    drawn.current[i].openTooltip();
    toggle?.(names[i]);
  }

  const others = [...stops, ...lines, ...areas].map((x) => x.name);
  return (
    <div className="map" role="group" aria-label={spec.title}>
      <div ref={el} className="map-canvas" />
      {noTiles && <p className="quiet small" role="status">The map's background couldn't load. The places are still in the right spots.</p>}
      {route && !found && streaming && <p className="quiet small" role="status">Finding the way…</p>}
      {route && found?.problem && <p className="problem" role="status">The way couldn't be found: {found.problem}.</p>}
      {route && found && found.km !== null && found.minutes !== null && (
        <p className="map-way"><b>{formatNumber(found.km)} km, about {minutes(found.minutes)} {HOW[route.mode]}</b> <span className="quiet small">without traffic</span></p>
      )}
      <ul className={listed ? "places" : "places places-few"}>
        {markers.map((m, i) => <li key={i}><button type="button" className="link" aria-pressed={picked.includes(names[i])} onClick={() => find(i)}>{m.name}</button></li>)}
      </ul>
      {others.length > 0 && <p className="sr-only">{others.join(". ")}</p>}
    </div>
  );
}
