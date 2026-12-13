export type Spot = [lat: number, lon: number];
const STEPS = 48;

/** The shortest way over the globe between two places, as a plane would fly it. Longitudes go on past 180, so it never jumps across the map. */
export function flight(from: Spot, to: Spot): Spot[] {
  const rad = Math.PI / 180;
  const vector = ([lat, lon]: Spot) => [Math.cos(lat * rad) * Math.cos(lon * rad), Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad)];
  const [a, b] = [vector(from), vector(to)];
  const angle = Math.acos(Math.min(1, Math.max(-1, a.reduce((n, v, i) => n + v * b[i], 0))));
  if (angle < 1e-6 || Math.PI - angle < 1e-6) return [from, to];
  let last = from[1];
  return Array.from({ length: STEPS + 1 }, (_, i): Spot => {
    const t = i / STEPS;
    const [p, q] = [Math.sin((1 - t) * angle) / Math.sin(angle), Math.sin(t * angle) / Math.sin(angle)];
    const [x, y, z] = a.map((v, k) => v * p + b[k] * q);
    let lon = Math.atan2(y, x) / rad;
    while (lon - last > 180) lon -= 360;
    while (last - lon > 180) lon += 360;
    last = lon;
    return [Math.atan2(z, Math.hypot(x, y)) / rad, lon];
  });
}

/** "12 minutes", "1 hour 20 minutes", "5 days 3 hours". */
export function minutes(all: number): string {
  const say = (n: number, one: string) => (n ? `${n} ${one}${n === 1 ? "" : "s"}` : "");
  const total = Math.max(1, Math.round(all));
  const hours = Math.floor(total / 60);
  const parts = total < 60 ? [say(total, "minute")] : hours < 24 ? [say(hours, "hour"), say(total % 60, "minute")] : [say(Math.floor(hours / 24), "day"), say(hours % 24, "hour")];
  return parts.filter(Boolean).join(" ");
}
