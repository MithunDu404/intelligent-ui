import { formatNumber } from "../spec-text.ts";

export type Spot = [lat: number, lon: number];
const STEPS = 48;

/** The shortest way over the globe between two places, as a plane would fly it. Longitudes go on past 180, so it never jumps across the map. */
export function flight(from: Spot, to: Spot): Spot[] {
  const rad = Math.PI / 180;
  const vector = ([lat, lon]: Spot) => [Math.cos(lat * rad) * Math.cos(lon * rad), Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad)];
  const cross = (u: number[], v: number[]) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const unit = (v: number[]) => { const n = Math.hypot(...v) || 1; return v.map((k) => k / n); };
  const [a, b] = [vector(from), vector(to)];
  const angle = Math.acos(Math.min(1, Math.max(-1, a.reduce((n, v, i) => n + v * b[i], 0))));
  if (angle < 1e-6) return [from, to];
  const turn = cross(a, b);
  const axis = Math.hypot(...turn) > 1e-6 ? unit(turn) : unit(cross(a, Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const side = cross(axis, a);
  let last = from[1];
  return Array.from({ length: STEPS + 1 }, (_, i): Spot => {
    const t = i / STEPS;
    const [c, s] = [Math.cos(t * angle), Math.sin(t * angle)];
    const [x, y, z] = a.map((v, k) => v * c + side[k] * s);
    let lon = Math.atan2(y, x) / rad;
    while (lon - last > 180) lon -= 360;
    while (last - lon > 180) lon += 360;
    last = lon;
    return [Math.atan2(z, Math.hypot(x, y)) / rad, lon];
  });
}

/** A way along these points that takes the short side each time, so it never jumps across the map at 180 degrees. */
export function onward(points: Spot[]): Spot[] {
  let last = points[0]?.[1] ?? 0;
  return points.map(([lat, lon]) => { last = lon + 360 * Math.round((last - lon) / 360); return [lat, last]; });
}

/** Where each place goes on a map that repeats itself sideways: together, when they sit on both sides of 180 degrees. `crossing` says a line goes over it. */
export function together(lons: number[], crossing: boolean): (lon: number) => number {
  const sorted = [...new Set(lons)].sort((a, b) => a - b);
  if (sorted.length < 2) return (lon) => lon;
  const gaps = sorted.map((lon, i) => (i ? lon - sorted[i - 1] : lon + 360 - sorted.at(-1)!));
  const widest = gaps.indexOf(Math.max(...gaps));
  const cut = widest || !crossing ? widest : 1 + gaps.slice(1).indexOf(Math.max(...gaps.slice(1)));
  if (!cut || (!crossing && 360 - gaps[cut] > 180)) return (lon) => lon;
  const start = sorted[cut];
  return (lon) => (lon < start ? lon + 360 : lon);
}

const MILES = /-(US|GB|LR)$/;
/** A road's length as people there say it. */
export const distance = (km: number, language: string) => (MILES.test(language) ? `${formatNumber(Math.round(km * 6.21371) / 10)} miles` : `${formatNumber(km)} km`);

/** "12 minutes", "1 hour 20 minutes", "5 days 3 hours". */
export function minutes(all: number): string {
  const say = (n: number, one: string) => (n ? `${n} ${one}${n === 1 ? "" : "s"}` : "");
  const total = Math.max(1, Math.round(all));
  const hours = Math.floor(total / 60);
  const parts = total < 60 ? [say(total, "minute")] : hours < 24 ? [say(hours, "hour"), say(total % 60, "minute")] : [say(Math.floor(hours / 24), "day"), say(hours % 24, "hour")];
  return parts.filter(Boolean).join(" ");
}
