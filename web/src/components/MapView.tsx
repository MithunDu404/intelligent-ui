import { useEffect, useRef, useState } from "react";
import type { CircleMarker, LayerGroup, Map as LeafletMap } from "leaflet";
import { after, still } from "../motion.ts";
import { usePicking } from "../pick.ts";
import { uniqueNames } from "../spec-text.ts";
import type { MapView as Spec } from "../visual-spec.gen.ts";

type Leaflet = typeof import("leaflet");
const MAX_NAMED = 4;

/** Leaflet with OpenStreetMap tiles. Markers come from the spec; names are set as text, never HTML. */
export default function MapView({ spec }: { spec: Spec }) {
  const el = useRef<HTMLDivElement>(null);
  const [made, setMade] = useState<{ L: Leaflet; map: LeafletMap; pins: LayerGroup } | null>(null);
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
      setMade({ L, map, pins: L.layerGroup().addTo(map) });
    })();
    return () => { live = false; ro.disconnect(); map?.remove(); setMade(null); };
  }, []);

  const names = uniqueNames(spec.markers.map((m) => m.name));
  const places = JSON.stringify(spec.markers);
  const listed = spec.markers.length > MAX_NAMED;
  useEffect(() => {
    if (!made) return;
    const { L, map, pins } = made;
    const markers = JSON.parse(places) as Spec["markers"];
    pins.clearLayers();
    const told = uniqueNames(markers.map((m) => m.name));
    const was = shown.current;
    const fresh = live ? told.filter((n) => !was.includes(n)) : [];
    shown.current = told;
    drawn.current = markers.map((m, i) => {
      const label = document.createElement("span");
      label.textContent = m.name;
      return L.circleMarker([m.lat, m.lon], { radius: 8, weight: 2.5, className: "pin" })
        .bindTooltip(label, { permanent: markers.length <= MAX_NAMED, direction: "top", offset: [0, -8] }).on("click", () => press.current?.(told[i])).addTo(pins);
    });
    for (const [i, name] of fresh.entries()) {
      const pin = drawn.current[told.indexOf(name)].getElement() as SVGElement;
      pin.classList.add("pin-new");
      pin.style.animationDelay = `${after(i)}ms`;
    }
    // It moves only when a place would be out of sight, or when places were taken away.
    const bounds = L.latLngBounds(markers.map((m) => [m.lat, m.lon]));
    const grown = was.length > 0 && was.every((n) => told.includes(n));
    if (markers.length && !(grown && map.getBounds().contains(bounds))) map.fitBounds(bounds, { padding: [48, 48], maxZoom: 14, animate: was.length > 0 && !still() });
  }, [made, places]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const on = picked.length ? picked : marked;
    drawn.current.forEach((pin, i) => {
      const name = names[i];
      pin.getElement()?.classList.toggle("pin-quiet", on.length > 0 && !on.includes(name));
      pin.getElement()?.classList.toggle("pin-on", picked.includes(name));
    });
  }, [made, places, picked, marked]);   // eslint-disable-line react-hooks/exhaustive-deps

  function find(i: number) {
    drawn.current.forEach((p, j) => { if (j !== i) p.closeTooltip(); });
    made?.map.panTo(drawn.current[i].getLatLng());
    drawn.current[i].openTooltip();
    toggle?.(names[i]);
  }

  return (
    <div className="map" role="group" aria-label={spec.title}>
      <div ref={el} className="map-canvas" />
      {noTiles && <p className="quiet small" role="status">The map's background couldn't load. The places are still in the right spots.</p>}
      <ul className={listed ? "places" : "places places-few"}>
        {spec.markers.map((m, i) => <li key={i}><button type="button" className="link" aria-pressed={picked.includes(names[i])} onClick={() => find(i)}>{m.name}</button></li>)}
      </ul>
    </div>
  );
}
