import { FLOW, globeNames } from "../kinds.ts";
import type { Globe } from "../visual-spec.gen.ts";
import world from "../world.json" with { type: "json" };

const RAD = Math.PI / 180;
const LONGEST = 3;          // degrees: a longer piece of a border is cut, so it bends with the globe
const ARC = 64;

export type Vec = [x: number, y: number, z: number];
export interface Eye { lon: number; lat: number }
export interface Country { id: string; two: string | null; name: string; at: Eye; rings: number[][]; size: number }

export const toVec = ({ lon, lat }: Eye): Vec => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
export const toEye = ([x, y, z]: Vec): Eye => ({ lon: Math.atan2(y, x) / RAD, lat: Math.atan2(z, Math.hypot(x, y)) / RAD });
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: Vec): Vec => { const n = Math.hypot(...v); return [v[0] / n, v[1] / n, v[2] / n]; };

/** Every border and coast once, as points on the globe, and the countries as rings of those lines. ~3 is line 3 the other way. */
function read() {
  const [degrees, spans]: [number[], [number, number][]] = [[], []];
  for (const line of world.lines) {
    const first = degrees.length / 2;
    let [x, y] = [0, 0];
    for (let i = 0; i < line.length; i += 2) {
      const [from, to] = [[x, y], [x + line[i], y + line[i + 1]]];
      const pieces = i ? Math.ceil(Math.max(Math.abs(line[i]), Math.abs(line[i + 1])) / world.unit / LONGEST) || 1 : 1;
      for (let k = 1; k <= pieces; k++) degrees.push((from[0] + ((to[0] - from[0]) * k) / pieces) / world.unit, (from[1] + ((to[1] - from[1]) * k) / pieces) / world.unit);
      [x, y] = to;
    }
    spans.push([first, degrees.length / 2]);
  }
  const places = new Float32Array((degrees.length / 2) * 3);
  for (let i = 0; i < degrees.length / 2; i++) places.set(toVec({ lon: degrees[i * 2], lat: degrees[i * 2 + 1] }), i * 3);
  const size = (ring: number[]) => Math.abs(ring.reduce((n, a, i) => { const b = ring[(i + 1) % ring.length]; return n + degrees[a * 2] * degrees[b * 2 + 1] - degrees[b * 2] * degrees[a * 2 + 1]; }, 0) / 2);
  const countries = world.countries.map((c): Country => {
    const rings = c.rings.map((ring) => ring.flatMap((n) => {
      const [from, to] = spans[n < 0 ? ~n : n];
      const along = Array.from({ length: to - from }, (_, i) => from + i);
      return n < 0 ? along.reverse() : along;
    }));
    return { id: c.id, two: c.two, name: c.name, at: { lon: c.at[0], lat: c.at[1] }, rings, size: rings.reduce((n, r) => n + size(r), 0) };
  }).sort((a, b) => b.size - a.size);   // Lesotho lies on top of South Africa
  return { degrees, places, spans, countries };
}
let earth: ReturnType<typeof read> | undefined;
export const getEarth = () => (earth ??= read());

const ALIASES: Record<string, string> = {
  "united states of america": "USA", us: "USA", "u.s.": "USA", "u.s.a.": "USA",
  uk: "GBR", "great britain": "GBR", "south korea": "KOR", "north korea": "PRK",
  "dr congo": "COD", drc: "COD", "congo-kinshasa": "COD", "congo-brazzaville": "COG",
  "türkiye": "TUR", turkiye: "TUR", "czech republic": "CZE", "ivory coast": "CIV",
  "cote d'ivoire": "CIV", swaziland: "SWZ", burma: "MMR", "east timor": "TLS",
  "cape verde": "CPV", "vatican city": "VAT", "holy see": "VAT", macau: "MAC",
  xkx: "KOS", kosovo: "KOS",
};

export function findCountry({ code, name }: { code: string; name: string }): Country | undefined {
  const [c, n] = [code.trim().toUpperCase(), name.trim().toLowerCase()];
  const all = getEarth().countries;
  const alias = ALIASES[c.toLowerCase()] ?? ALIASES[n];
  return all.find((x) => x.id === c) ?? all.find((x) => x.two === c) ?? all.find((x) => x.name.toLowerCase() === n) ?? (alias ? all.find((x) => x.id === alias) : undefined);
}

/** Which country a spot is in. */
export function countryAt({ lon, lat }: Eye): Country | null {
  const { countries, degrees } = getEarth();
  const inside = (ring: number[]) => {
    let within = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x1, y1, x2, y2] = [degrees[ring[i] * 2], degrees[ring[i] * 2 + 1], degrees[ring[j] * 2], degrees[ring[j] * 2 + 1]];
      if (y1 > lat !== y2 > lat && lon < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) within = !within;
    }
    return within;
  };
  return [...countries].reverse().find((c) => c.rings.some(inside)) ?? null;
}

/** Where things are seen from: right, up and towards the eye. */
export interface Facing { right: Vec; up: Vec; out: Vec }
export function facing({ lon, lat }: Eye): Facing {
  const right: Vec = [-Math.sin(lon * RAD), Math.cos(lon * RAD), 0];
  const out = toVec({ lon, lat });
  return { right, up: cross(out, right), out };
}
/** A point on the globe as it is seen, with the globe's middle at 0 and its edge at 1. Above 0, z is on this side. */
export const seen = (f: Facing, v: Vec): Vec => [dot(v, f.right), dot(v, f.up), dot(v, f.out)];
/** The spot under a point of the picture, or null beside the globe. */
export function spotAt(f: Facing, x: number, y: number): Eye | null {
  const z = 1 - x * x - y * y;
  if (z < 0) return null;
  const d = Math.sqrt(z);
  return toEye([0, 1, 2].map((i) => f.right[i] * x + f.up[i] * y + f.out[i] * d) as Vec);
}

/** The shortest way between two spots, lifted off the ground in the middle unless on the ground. */
export function arcOver(from: Eye, to: Eye, look?: string | null, bend = 0): Vec[] {
  const [a, b] = [toVec(from), toVec(to)];
  const angle = Math.acos(Math.min(1, Math.max(-1, dot(a, b))));
  if (angle < 1e-4) return [];
  const turn = cross(a, b);
  const axis = Math.hypot(...turn) > 1e-6 ? unit(turn) : unit(cross(a, Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const side = cross(axis, a);
  const lift = look === "ground" ? 0 : 0.02 + 0.13 * (angle / Math.PI);
  return Array.from({ length: ARC + 1 }, (_, i): Vec => {
    const t = i / ARC;
    const [c, s, d] = [Math.cos(t * angle), Math.sin(t * angle), bend * Math.sin(t * Math.PI)];
    const high = (1 + lift * 4 * t * (1 - t)) / Math.hypot(1, d);
    return [0, 1, 2].map((k) => (a[k] * c + side[k] * s + axis[k] * d) * high) as Vec;
  });
}

export const segDist = (x: number, y: number, x1: number, y1: number, x2: number, y2: number) => {
  const [dx, dy] = [x2 - x1, y2 - y1];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2)) : 0;
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
};

const apartRad = (a: number, b: number) => ((((a - b) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
export function traceRing(
  out: { moveTo: (x: number, y: number) => void; lineTo: (x: number, y: number) => void; arc: (x: number, y: number, r: number, a0: number, a1: number, ccw: boolean) => void; closePath: () => void },
  ring: number[], px: Float32Array, py: Float32Array, pz: Float32Array, cx: number, cy: number, R: number,
) {
  const first = ring.findIndex((i) => pz[i] >= 0);
  if (first < 0) return false;
  const edge = (a: number, b: number) => {
    const t = pz[a] / (pz[a] - pz[b]);
    return Math.atan2(py[a] + t * (py[b] - py[a]), px[a] + t * (px[b] - px[a]));
  };
  let [prev, exit, back, dTheta] = [ring[first], 0, 0, 0];
  out.moveTo(cx + px[prev] * R, cy - py[prev] * R);
  for (let k = 1; k <= ring.length; k++) {
    const cur = ring[(first + k) % ring.length];
    if (pz[prev] >= 0 && pz[cur] >= 0) {
      out.lineTo(cx + px[cur] * R, cy - py[cur] * R);
    } else if (pz[prev] >= 0 && pz[cur] < 0) {
      exit = edge(prev, cur);
      out.lineTo(cx + Math.cos(exit) * R, cy - Math.sin(exit) * R);
      const a = Math.atan2(py[cur], px[cur]);
      dTheta = apartRad(a, exit);
      back = a;
    } else if (pz[prev] < 0 && pz[cur] < 0) {
      const a = Math.atan2(py[cur], px[cur]);
      dTheta += apartRad(a, back);
      back = a;
    } else {
      const enter = edge(prev, cur);
      dTheta += apartRad(enter, back);
      out.arc(cx, cy, R, -exit, -enter, dTheta > 0);
      out.lineTo(cx + px[cur] * R, cy - py[cur] * R);
    }
    prev = cur;
  }
  out.closePath();
  return true;
}
/** The middle of some spots. Null when they lie all around the globe. */
export function middleOf(spots: Eye[]): Eye | null {
  const sum = spots.map(toVec).reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0] as Vec);
  return Math.hypot(...sum) > spots.length * 0.15 ? toEye(sum) : null;
}

export interface Shown {
  places: { name: string; at: Eye; value: number | null; note: string | null }[];
  arcs: { name: string; from: number; to: number; label: string | null; look: string | null }[];
  countries: { name: string; country: Country; value: number | null; note: string | null }[];
  lost: string[];
}
/** What of the spec can be shown, and the names of what can't. */
export function readGlobe(spec: Globe): Shown {
  const names = globeNames(spec);
  const lost: string[] = [];
  const at = spec.places.map((p, i) => (Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 360 ? i : (lost.push(names.places[i]), -1)));
  const kept = at.filter((i) => i >= 0);
  const number = (v: number | null) => (v !== null && Number.isFinite(v) ? v : null);
  const plain = (s: string) => s.trim().toLowerCase();
  const find = (name: string) => kept.findIndex((i) => plain(spec.places[i].name) === plain(name));
  return {
    places: kept.map((i) => ({ name: names.places[i], at: { lon: spec.places[i].lon, lat: spec.places[i].lat }, value: number(spec.places[i].value), note: spec.places[i].note })),
    arcs: spec.arcs.flatMap((a, i) => {
      const [from, to] = [find(a.source), find(a.target)];
      if (from < 0 || to < 0 || from === to) { lost.push(`${a.source}${FLOW}${a.target}`); return []; }
      return [{ name: names.arcs[i], from, to, label: a.label, look: a.look ?? null }];
    }),
    countries: spec.countries.flatMap((c, i) => {
      const country = findCountry(c);
      if (!country) { lost.push(names.countries[i]); return []; }
      return [{ name: names.countries[i], country, value: number(c.value), note: c.note }];
    }),
    lost,
  };
}

/** Where a value stands between the smallest (0) and the largest (1). When a few values dwarf the others, each step counts
 *  how many times larger, and the key says so by its middle number. Values on both sides of zero have zero at 0.5. */
export interface Scale { at: (value: number) => number; marks: [number, number, number]; both: boolean; below: boolean }
export function scaleOf(values: number[]): Scale | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const [low, high, middle] = [sorted[0], sorted.at(-1)!, sorted[Math.floor(sorted.length / 2)]];
  if (low < 0 && high > 0) { const far = Math.max(-low, high); return { at: (v) => 0.5 + v / far / 2, marks: [-far, 0, far], both: true, below: false }; }
  if (low === high) return { at: () => 1, marks: [low, low, low], both: false, below: false };
  if (low > 0 && high / middle > 8) {
    const from = Math.max(low, Number((middle * middle / high).toPrecision(1)));   // a tiny island would take half of the colours for itself
    return { at: (v) => Math.max(0, Math.log(v / from) / Math.log(high / from)), marks: [from, Number(Math.sqrt(from * high).toPrecision(2)), high], both: false, below: from > low };
  }
  return { at: (v) => (v - low) / (high - low), marks: [low, Number(((low + high) / 2).toPrecision(3)), high], both: false, below: false };
}
