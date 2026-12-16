import { nodesOf } from "../kinds.ts";
import type { Link, Network } from "../visual-spec.gen.ts";
import { folded } from "./timeline-layout.ts";

export const LINE = 17;
const MOST = 150;
const MOST_LINKS = 600;
const NAME = 124;          // px: a longer name goes on to the next line
const TICKS = 260;
const REACH = 2.4;         // how many links away they still push each other
const AIR = 7;             // px kept free around a name
type Measure = (text: string, weight?: number, size?: number) => number;

export interface Dot { name: string; group: string | null; note: string | null; lines: string[]; r: number; half: number; x: number; y: number }
export interface Edge { link: Link; from: number; to: number; bend: number; wide: number }
export interface Laid { dots: Dot[]; edges: Edge[]; height: number; unknown: string[]; more: number; moreLinks: number }
interface Box { half: number; top: number; bottom: number }

const ROOMY = 520;   // px wide, for hubs drawn larger
/** Where everyone goes: joined ones near each other, no name on top of another. The same network always comes out the same. */
export function layOut(spec: Network, width: number, measure: Measure): Laid {
  const all = nodesOf(spec);
  const nodes = all.slice(0, MOST);
  const at = new Map(nodes.map((n, i) => [n.name, i]));
  const known = new Set(all.map((n) => n.name));
  const unknown = [...new Set(spec.links.flatMap((l) => [l.source, l.target]).filter((n) => !known.has(n)))];
  const fit = spec.links.filter((l) => at.has(l.source) && at.has(l.target));
  const joined = fit.slice(0, MOST_LINKS);
  const largest = Math.max(...nodes.map((n) => n.size ?? 0), 0);
  const heaviest = Math.max(...joined.map((l) => l.weight ?? 0), 0);
  const linksOf = (name: string) => joined.filter((l) => l.source === name || l.target === name).length;
  const busiest = Math.max(1, ...nodes.map((n) => linksOf(n.name)));
  const dots: Dot[] = nodes.map((n) => ({
    name: n.name, group: n.group, note: n.note, lines: folded(n.name, NAME, measure), half: 0, x: 0, y: 0,
    // Without sizes of their own, the ones with most links are the largest, where there is room for it.
    r: largest > 0 ? 6 + 13 * Math.sqrt(Math.max(0, n.size ?? 0) / largest) : width >= ROOMY ? 7 + 5 * Math.sqrt(linksOf(n.name) / busiest) : 9,
  }));
  const pairs = new Map<string, number>();
  const pairOf = (l: Link) => [l.source, l.target].sort().join("\n");
  joined.forEach((l) => pairs.set(pairOf(l), (pairs.get(pairOf(l)) ?? 0) + 1));
  const used = new Map<string, number>();
  const edges = joined.map((link): Edge => {
    const key = pairOf(link);
    const nth = used.get(key) ?? 0;
    used.set(key, nth + 1);
    const bend = (nth - (pairs.get(key)! - 1) / 2) * 36;
    return { link, from: at.get(link.source)!, to: at.get(link.target)!, bend: link.source < link.target ? bend : -bend, wide: heaviest > 0 ? 1 + 4 * (Math.max(0, link.weight ?? 0) / heaviest) : 1.5 };
  });

  for (const d of dots) d.half = Math.max(...d.lines.map((l) => measure(l, 600))) / 2;
  const boxes = dots.map((d): Box => ({ half: Math.max(d.r, d.half) + AIR, top: -d.r - AIR, bottom: d.r + 4 + d.lines.length * LINE + AIR }));
  const area = boxes.reduce((n, b) => n + (2 * b.half + 22) * (b.bottom - b.top + 22), 0);
  let height = Math.max(dots.length < 6 ? 260 : 340, (area * 2.1) / width);
  for (let tries = 0; tries < 5; tries++) {
    if (settle(dots, edges, boxes, width, height)) break;
    height *= 1.25;
  }
  const bows = edges.filter((e) => e.bend || e.from === e.to).map((e) => lineOf(dots[e.from], dots[e.to], e.bend, 0).middle[1]);   // a bent link may reach further than its ends
  const top = Math.min(...dots.map((d, i) => d.y + boxes[i].top), ...bows.map((y) => y - 10), Infinity);
  if (dots.length) dots.forEach((d) => { d.y -= top; });
  return { dots, edges, height: dots.length ? Math.ceil(Math.max(...dots.map((d, i) => d.y + boxes[i].bottom), ...bows.map((y) => y - top + 10))) : 0, unknown, more: all.length - nodes.length, moreLinks: fit.length - joined.length };
}

/** Pushes and pulls until everything rests. False when some names still overlap. */
function settle(dots: Dot[], edges: Edge[], boxes: Box[], width: number, height: number): boolean {
  const n = dots.length;
  const near = dots.map((): number[] => []);
  edges.forEach((e) => { near[e.from].push(e.to); near[e.to].push(e.from); });
  const order: number[] = [];
  const seen = new Set<number>();
  for (const first of dots.map((_, i) => i).sort((a, b) => near[b].length - near[a].length || a - b)) {
    const line = seen.has(first) ? [] : [first];
    seen.add(first);
    for (let i = 0; i < line.length; i++) { order.push(line[i]); for (const m of near[line[i]]) if (!seen.has(m)) { seen.add(m); line.push(m); } }
  }
  order.forEach((i, k) => {
    const far = Math.sqrt((k + 0.5) / n) * 0.42;
    dots[i].x = width / 2 + Math.cos(k * 2.39996) * far * width;
    dots[i].y = height / 2 + Math.sin(k * 2.39996) * far * height;
  });

  const ideal = Math.min(170, Math.max(64, 0.72 * Math.sqrt((width * height) / Math.max(1, n))));
  const inside = (i: number) => {
    const [d, b] = [dots[i], boxes[i]];
    d.x = b.half * 2 > width ? width / 2 : Math.min(width - b.half, Math.max(b.half, d.x));
    d.y = Math.min(height - b.bottom, Math.max(-b.top, d.y));
  };
  const move = dots.map(() => [0, 0]);
  for (let tick = 0; tick < TICKS; tick++) {
    const most = 1 + (ideal / 2) * (1 - tick / TICKS) ** 2;
    for (const m of move) m[0] = m[1] = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const [dx, dy] = [dots[i].x - dots[j].x || 0.1, dots[i].y - dots[j].y || 0.1];
      const apart2 = dx * dx + dy * dy;
      if (apart2 > (REACH * ideal) ** 2) continue;
      const push = (ideal * ideal) / apart2;
      move[i][0] += dx * push; move[i][1] += dy * push; move[j][0] -= dx * push; move[j][1] -= dy * push;
    }
    for (const e of edges) {
      const [dx, dy] = [dots[e.to].x - dots[e.from].x, dots[e.to].y - dots[e.from].y];
      const pull = Math.hypot(dx, dy) / ideal;
      move[e.from][0] += dx * pull; move[e.from][1] += dy * pull; move[e.to][0] -= dx * pull; move[e.to][1] -= dy * pull;
    }
    for (let i = 0; i < n; i++) {
      const home = near[i].length ? 0.12 : 0.4;   // those with no links have only this to hold them
      const [mx, my] = [move[i][0] + (width / 2 - dots[i].x) * home * Math.min(1, Math.max(0.4, height / width)), move[i][1] + (height / 2 - dots[i].y) * home * Math.min(1, Math.max(0.4, width / height))];
      const by = Math.min(1, most / (Math.hypot(mx, my) || 1));
      dots[i].x += mx * by; dots[i].y += my * by;
      inside(i);
    }
    if (tick > TICKS * 0.6) { offLines(dots, edges); dots.forEach((_, i) => inside(i)); apart(dots, boxes, inside, width); }
  }
  for (let pass = 0; pass < 120; pass++) if (!apart(dots, boxes, inside, width)) return true;
  return false;
}

/** Moves overlapping names off each other. True when some were. */
function apart(dots: Dot[], boxes: Box[], inside: (i: number) => void, width: number): boolean {
  let any = false;
  for (let i = 0; i < dots.length; i++) for (let j = i + 1; j < dots.length; j++) {
    const [a, b, p, q] = [dots[i], dots[j], boxes[i], boxes[j]];
    const x = p.half + q.half - Math.abs(a.x - b.x);
    const below = a.y < b.y;
    const y = below ? a.y + p.bottom - (b.y + q.top) : b.y + q.bottom - (a.y + p.top);
    if (x <= 0.5 || y <= 0.5) continue;
    any = true;
    if (x < y && (p.half + q.half) * 2 <= width) { const s = a.x < b.x ? x / 2 : -x / 2; a.x -= s; b.x += s; } else { const s = below ? y / 2 : -y / 2; a.y -= s; b.y += s; }
    inside(i); inside(j);
  }
  return any;
}

/** Nudges dots off the lines between others. */
function offLines(dots: Dot[], edges: Edge[]) {
  for (const e of edges) {
    const [a, b] = [dots[e.from], dots[e.to]];
    const [vx, vy] = [b.x - a.x, b.y - a.y];
    const long = vx * vx + vy * vy || 1;
    dots.forEach((d, i) => {
      if (i === e.from || i === e.to) return;
      const t = ((d.x - a.x) * vx + (d.y - a.y) * vy) / long;
      if (t < 0.05 || t > 0.95) return;
      const [ox, oy] = [d.x - a.x - t * vx, d.y - a.y - t * vy];
      const [off, want] = [Math.hypot(ox, oy) || 0.1, d.r + 12];
      if (off < want) { const by = ((want - off) / off) * 0.3; d.x += (ox || 0.1) * by; d.y += oy * by; }
    });
  }
}

/** The line of a link, from the rim of one dot to the rim of the other, and where its arrow and its words go. */
export function lineOf(a: Dot, b: Dot, bend: number, gap: number) {
  const n = (v: number) => v.toFixed(1);
  if (a === b || (a.x === b.x && a.y === b.y)) {
    const r = a.r + 2;
    const loop = a.r + 28 + Math.abs(bend) * 0.4;
    const [a1, a2] = [-Math.PI * 0.72, -Math.PI * 0.28];
    const from: [number, number] = [a.x + Math.cos(a1) * r, a.y + Math.sin(a1) * r];
    const tip: [number, number] = [a.x + Math.cos(a2) * r, a.y + Math.sin(a2) * r];
    const to: [number, number] = [a.x + Math.cos(a2) * (r + gap), a.y + Math.sin(a2) * (r + gap)];
    const [cp1, cp2]: [[number, number], [number, number]] = [[a.x - loop * 0.65, a.y - loop], [a.x + loop * 0.65, a.y - loop]];
    const angle = Math.atan2(tip[1] - cp2[1], tip[0] - cp2[0]);
    const spot = (t: number): [number, number] => [0, 1].map((k) => (1 - t) ** 3 * from[k] + 3 * (1 - t) ** 2 * t * cp1[k] + 3 * (1 - t) * t ** 2 * cp2[k] + t ** 3 * to[k] - 10 * k) as [number, number];   // its words stand above the loop
    const wing = (turn: number) => `${n(tip[0] - 10 * Math.cos(angle + turn))},${n(tip[1] - 10 * Math.sin(angle + turn))}`;
    return {
      path: `M${n(from[0])},${n(from[1])}C${n(cp1[0])},${n(cp1[1])} ${n(cp2[0])},${n(cp2[1])} ${n(to[0])},${n(to[1])}`,
      head: `${n(tip[0])},${n(tip[1])} ${wing(0.42)} ${wing(-0.42)}`,
      middle: spot(0.5), spot,
    };
  }
  const [vx, vy] = [b.x - a.x, b.y - a.y];
  const long = Math.hypot(vx, vy) || 1;
  const [cx, cy] = [(a.x + b.x) / 2 - (vy / long) * bend, (a.y + b.y) / 2 + (vx / long) * bend];
  // A link stops where its dot or the name under it begins.
  const rim = (d: Dot, more: number) => {
    const l = Math.hypot(cx - d.x, cy - d.y) || 1;
    const [ux, uy] = [(cx - d.x) / l, (cy - d.y) / l];
    const [floor, side] = [d.r + 6 + d.lines.length * LINE, d.half + 4];
    const down = uy > 0 ? floor / uy : 0;
    const out = ux ? side / Math.abs(ux) : Infinity;
    const name = uy > 0 && Math.min(down, out) * uy > d.r ? Math.min(down, out) : 0;
    const by = Math.min(Math.max(d.r + 2, name) + more, l * 0.9);
    return [d.x + ux * by, d.y + uy * by];
  };
  const [from, to] = [rim(a, 0), rim(b, gap)];
  const [tip, angle] = [rim(b, 0), Math.atan2(b.y - cy, b.x - cx)];
  const spot = (t: number): [number, number] => [0, 1].map((k) => (1 - t) ** 2 * from[k] + 2 * t * (1 - t) * [cx, cy][k] + t * t * to[k]) as [number, number];
  const wing = (turn: number) => `${n(tip[0] - 10 * Math.cos(angle + turn))},${n(tip[1] - 10 * Math.sin(angle + turn))}`;
  return {
    path: `M${n(from[0])},${n(from[1])}Q${n(cx)},${n(cy)} ${n(to[0])},${n(to[1])}`, head: `${n(tip[0])},${n(tip[1])} ${wing(0.42)} ${wing(-0.42)}`,
    middle: spot(0.5), spot,
  };
}

/** Where the words of these links go: on their line, off every name and every other word. Null when there is no room. */
export function wordsOf(dots: Dot[], edges: Edge[], measure: Measure, width = Infinity): ([number, number] | null)[] {
  const taken = dots.map((d) => ({ x: d.x, y: d.y + (4 + d.lines.length * LINE) / 2, w: Math.max(d.r, d.half) + 2, h: d.r + (4 + d.lines.length * LINE) / 2 }));
  return edges.map((e) => {
    if (!e.link.label) return null;
    const { spot } = lineOf(dots[e.from], dots[e.to], e.bend, 0);
    const w = measure(e.link.label, 500, 13) / 2 + 3;
    const free = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74].map(spot).find(([x, y]) => x - w >= 2 && x + w <= width - 2 && taken.every((t) => Math.abs(t.x - x) >= t.w + w || Math.abs(t.y - y) >= t.h + 9));
    if (!free) return null;
    taken.push({ x: free[0], y: free[1], w, h: 8 });
    return free;
  });
}
