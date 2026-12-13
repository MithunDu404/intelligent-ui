// Makes src/world.json from a Natural Earth file of countries (public domain, naturalearthdata.com):
//   node scripts/make-world.mjs ne_10m_admin_0_countries_ind.geojson
// That file draws the borders as India does. Borders are cut into shared lines first, so two neighbours never drift apart.
import { readFileSync, writeFileSync } from "node:fs";

const SLACK = 0.13;        // degrees a line may be off
const SMALLEST = 0.12;     // square degrees: smaller islands go, unless they are all a country has
const UNIT = 100;          // steps in a degree

const { features } = JSON.parse(readFileSync(process.argv[2], "utf8"));
const id = (p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
const rings = features.flatMap((f, country) => (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates).map(([outer]) => ({ country, points: outer.slice(0, -1) })));

const beside = new Map();
for (const { points } of rings) points.forEach((p, i) => {
  const key = id(p);
  if (!beside.has(key)) beside.set(key, new Set());
  beside.get(key).add(id(points.at(i - 1))).add(id(points[(i + 1) % points.length]));
});
const isCorner = (p) => beside.get(id(p)).size !== 2;

function simpler(line) {
  const keep = new Set([0, line.length - 1]);
  const todo = [[0, line.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop();
    const wide = Math.cos((((line[a][1] + line[b][1]) / 2) * Math.PI) / 180);
    const [dx, dy] = [(line[b][0] - line[a][0]) * wide, line[b][1] - line[a][1]];
    const long = Math.hypot(dx, dy);
    let [far, at] = [0, 0];
    for (let i = a + 1; i < b; i++) {
      const [x, y] = [(line[i][0] - line[a][0]) * wide, line[i][1] - line[a][1]];
      const t = long ? Math.max(0, Math.min(1, (x * dx + y * dy) / (long * long))) : 0;
      const off = Math.hypot(x - t * dx, y - t * dy);
      if (off > far) [far, at] = [off, i];
    }
    if (far > SLACK) { keep.add(at); todo.push([a, at], [at, b]); }
  }
  return [...keep].sort((a, b) => a - b).map((i) => line[i]);
}
const area = (points) => Math.abs(points.reduce((n, [x, y], i) => { const [u, v] = points[(i + 1) % points.length]; return n + x * v - u * y; }, 0) / 2);

const lines = [];
const known = new Map();
function lineOf(points) {
  const [a, b] = [id(points[0]), id(points.at(-1))];
  const back = a > b || (a === b && id(points[1]) > id(points.at(-2)));
  const way = back ? [...points].reverse() : points;
  const key = `${id(way[0])} ${id(way[1])} ${id(way.at(-1))} ${way.length}`;
  if (!known.has(key)) {
    let [x, y] = [0, 0];
    known.set(key, lines.length);
    lines.push(simpler(way).flatMap((p) => { const [u, v] = p.map((n) => Math.round(n * UNIT)); const step = [u - x, v - y]; [x, y] = [u, v]; return step; }));
  }
  return back ? ~known.get(key) : known.get(key);
}
const largest = new Map();
for (const r of rings) { r.area = area(r.points); largest.set(r.country, Math.max(largest.get(r.country) ?? 0, r.area)); }
const made = features.map(({ properties: p }) => ({ id: p.ISO_A3_EH === "-99" ? p.ADM0_A3 : p.ISO_A3_EH, two: p.ISO_A2_EH === "-99" ? null : p.ISO_A2_EH, name: p.NAME_LONG, at: [+p.LABEL_X.toFixed(1), +p.LABEL_Y.toFixed(1)], rings: [] }));
for (const { country, points, area: size } of rings) {
  if (size < SMALLEST && size < largest.get(country)) continue;
  let corners = points.flatMap((p, i) => (isCorner(p) ? [i] : []));
  if (corners.length < 2) {   // an island: cut it in two, or its line would shrink to nothing
    const first = corners[0] ?? 0;
    const far = points.reduce((best, p, i) => (Math.hypot(p[0] - points[first][0], p[1] - points[first][1]) > Math.hypot(points[best][0] - points[first][0], points[best][1] - points[first][1]) ? i : best), first);
    corners = [first, far].sort((a, b) => a - b);
  }
  made[country].rings.push(corners.map((from, n) => {
    const to = corners[(n + 1) % corners.length];
    return lineOf(to > from ? points.slice(from, to + 1) : [...points.slice(from), ...points.slice(0, to + 1)]);
  }));
}
const byId = new Map();
for (const c of made) if (byId.has(c.id)) byId.get(c.id).rings.push(...c.rings); else byId.set(c.id, c);   // far islands go with their country
const countries = [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
const out = JSON.stringify({ unit: UNIT, lines, countries });
writeFileSync(new URL("../src/world.json", import.meta.url), `${out}\n`);
console.log(`${countries.length} countries, ${lines.length} lines, ${lines.reduce((n, l) => n + l.length / 2, 0)} points, ${Math.round(out.length / 1024)} KB`);
