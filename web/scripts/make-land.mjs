// Makes src/land.json from src/world.json: the land as level strips, for the turning globe on the start page.
//   node scripts/make-land.mjs
import { readFileSync, writeFileSync } from "node:fs";

const ROWS = 10.6;       // strips from the equator to a pole
const LOWEST = -8;       // the ones below are hidden behind the text box
const STEP = 0.25, JOIN = 3, SHORTEST = 1.5;       // degrees

const { unit, lines, countries } = JSON.parse(readFileSync("src/world.json", "utf8"));
const points = lines.map((line) => { let [x, y] = [0, 0]; const out = []; for (let i = 0; i < line.length; i += 2) out.push([(x += line[i]) / unit, (y += line[i + 1]) / unit]); return out; });
const rings = countries.flatMap((c) => c.rings.map((ring) => ring.flatMap((n) => (n < 0 ? [...points[~n]].reverse() : points[n]))));

const rows = [];
for (let k = LOWEST; k <= Math.floor(ROWS); k++) {
  const lat = (Math.asin(k / ROWS) * 180) / Math.PI + 1e-4;
  const cuts = rings.map((ring) => ring.flatMap(([x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; return y > lat !== v > lat ? [x + ((lat - y) * (u - x)) / (v - y)] : []; }).sort((a, b) => a - b));
  const land = (lon) => cuts.some((cut) => cut.filter((x) => x < lon).length % 2);
  const runs = [];
  for (let lon = -180; lon < 180; lon += STEP) {
    if (!land(lon)) continue;
    const last = runs.at(-1);
    if (last && lon - last[1] <= JOIN) last[1] = lon + STEP; else runs.push([lon, lon + STEP]);
  }
  rows.push({ up: +(k / ROWS).toFixed(4), runs: runs.filter(([a, b]) => b - a >= SHORTEST) });
}
writeFileSync("src/land.json", JSON.stringify(rows) + "\n");
console.log(`${rows.length} rows, ${rows.reduce((n, r) => n + r.runs.length, 0)} strips`);
