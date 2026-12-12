import { useEffect, useRef } from "react";
import type { MapView as Spec } from "../visual-spec.gen.ts";

/** Leaflet with OpenStreetMap tiles. Markers come from the spec; names are set as text, never HTML. */
export default function MapView({ spec }: { spec: Spec }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let map: import("leaflet").Map | undefined;
    let live = true;
    (async () => {
      const L = (await import("leaflet")).default;
      if (!live || !el.current) return;
      map = L.map(el.current, { scrollWheelZoom: false });   // the page scrolls; ctrl/pinch or the buttons zoom
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19, attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map);
      const pts = spec.markers.map((m) => {
        const accent = getComputedStyle(el.current!).getPropertyValue("--accent").trim() || "#5b5bd6";
        const c = L.circleMarker([m.lat, m.lon], { radius: 9, color: "#fff", weight: 2, fillColor: accent, fillOpacity: 1 }).addTo(map!);
        const label = document.createElement("span");
        label.textContent = m.name;
        c.bindTooltip(label, { permanent: spec.markers.length <= 4, direction: "top", offset: [0, -8] });
        return [m.lat, m.lon] as [number, number];
      });
      if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 14 });
      else map.setView([0, 0], 1);
    })();
    return () => { live = false; map?.remove(); };
  }, [spec]);
  return (
    <figure aria-label={spec.title} className="map">
      <figcaption className="visual-title">{spec.title}</figcaption>
      <div ref={el} className="map-canvas" />
      <ul className="sr-only">{spec.markers.map((m, i) => <li key={i}>{m.name}</li>)}</ul>
    </figure>
  );
}
