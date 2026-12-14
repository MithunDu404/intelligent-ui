import type { CircleMarker, LayerGroup, Map as LeafletMap } from "leaflet";
import { getEarth } from "./globe.ts";

type Leaflet = typeof import("leaflet");
interface Box { x: number; y: number; w: number; h: number }

/** From this zoom on the streets of OpenStreetMap are shown. Below it, the app's own countries. */
export const DETAIL = 5;
const COPIES = [-360, 0, 360];   // the map repeats itself sideways
const GAP = 12;
const PIN = 11;
const MAX_NAME = 28;

/** "Daniel K. Inouye International Airport, Honolulu, Hawaii" is too long beside a pin. */
export const shortName = (name: string) => (name.length > MAX_NAME ? name.split(",")[0] : name);

export function drawLand(L: Leaflet, map: LeafletMap) {
  map.createPane("land").style.zIndex = "150";   // under the streets
  const { countries, degrees } = getEarth();
  const rings = countries.flatMap((c) => c.rings.map((ring) => [ring]));
  for (const turn of COPIES) {
    L.polygon(rings.map((r) => r.map((ring) => ring.map((i): [number, number] => [degrees[i * 2 + 1], degrees[i * 2] + turn]))), {
      pane: "land", className: "map-land", interactive: false, smoothFactor: 0.7, fillRule: "nonzero",
    }).addTo(map);
  }
}

const shared = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** The side of its pin where each label fits best: inside the map, and clear of the pins and the labels before it. */
export function seat(size: { x: number; y: number }, pins: { x: number; y: number; w: number; h: number }[]): { side: "top" | "right" | "left" | "bottom"; shift: number; box: Box }[] {
  const taken = pins.map((p): Box => ({ x: p.x - PIN, y: p.y - PIN, w: 2 * PIN, h: 2 * PIN }));
  return pins.map(({ x, y, w, h }) => {
    const middle = x - w / 2;
    const shift = Math.max(-w / 2, Math.min(w / 2, Math.max(4, Math.min(middle, size.x - w - 4)) - middle));   // along the edge of the map
    const sides = ([["top", middle + shift, y - GAP - h], ["right", x + GAP, y - h / 2], ["left", x - GAP - w, y - h / 2], ["bottom", middle + shift, y + GAP]] as const)
      .map(([side, left, top]) => {
        const box = { x: left, y: top, w, h };
        return { side, shift: side === "top" || side === "bottom" ? shift : 0, box, cost: w * h - shared(box, { x: 4, y: 4, w: size.x - 8, h: size.y - 8 }) + taken.reduce((n, t) => n + shared(box, t), 0) };
      });
    const best = sides.reduce((a, b) => (b.cost < a.cost ? b : a));
    taken.push(best.box);
    return best;
  });
}

const OFFSET = { top: [0, -GAP], bottom: [0, GAP], left: [GAP, 0], right: [GAP, 0] };

/** Puts the labels of the pins where they fit, and the names of countries where there is still room. */
export function setLabels(L: Leaflet, map: LeafletMap, pins: CircleMarker[], names: LayerGroup) {
  const size = map.getSize();
  const named = pins.filter((p) => p.getTooltip()?.options.permanent);
  const seats = seat(size, named.map((p) => {
    const el = p.getTooltip()!.getElement()!;
    return { ...map.latLngToContainerPoint(p.getLatLng()), w: el.offsetWidth, h: el.offsetHeight };
  }));
  named.forEach((p, i) => {
    const label = p.getTooltip()!;
    Object.assign(label.options, { direction: seats[i].side, offset: L.point(OFFSET[seats[i].side][0] + seats[i].shift, OFFSET[seats[i].side][1]) });
    label.update();
  });
  names.clearLayers();
  if (map.getZoom() >= DETAIL) return;
  const taken = [...seats.map((s) => s.box), ...pins.map((p): Box => { const at = map.latLngToContainerPoint(p.getLatLng()); return { x: at.x - PIN, y: at.y - PIN, w: 2 * PIN, h: 2 * PIN }; })];
  const degree = (256 * 2 ** map.getZoom()) / 360;
  for (const c of getEarth().countries) {
    const w = c.name.length * 7;
    if (Math.sqrt(c.size) * degree * 1.15 < w) continue;
    for (const turn of COPIES) {
      const at = map.latLngToContainerPoint([c.at.lat, c.at.lon + turn]);
      const box = { x: at.x - w / 2, y: at.y - 9, w, h: 18 };
      if (shared(box, { x: 0, y: 0, w: size.x, h: size.y }) < w * 18 || taken.some((t) => shared(box, t))) continue;
      taken.push(box);
      const el = document.createElement("span");
      el.textContent = c.name;
      L.marker([c.at.lat, c.at.lon + turn], { icon: L.divIcon({ html: el, className: "map-country", iconSize: [w, 18] }), interactive: false, keyboard: false }).addTo(names);
    }
  }
}
