import {
  Box3, BoxGeometry, BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, EdgesGeometry, Float32BufferAttribute, Group, InstancedMesh, LineBasicMaterial, LineSegments, MathUtils, Matrix4, Mesh,
  MeshStandardMaterial, Quaternion, SphereGeometry, TorusGeometry, Vector3, type Material, type Object3D,
} from "three";
import { ConvexGeometry } from "three/addons/geometries/ConvexGeometry.js";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { BadFormula, readFormula } from "../formula.ts";
import { CannotDraw, solidNames } from "../kinds.ts";
import type { ChartColors } from "../theme.ts";
import type { Point3, Scene3D, Solid } from "../visual-spec.gen.ts";

const MOST = 200;
const POINTS = 2000;
const GRID = 64;           // squares along each side of a surface
const FAR = 1e5;           // anything further out is a mistake
const UP = new Vector3(0, 0, 1);

export interface Body {
  name: string | null; note: string | null;
  /** Moves and turns it. What it is made of hangs inside, around its own middle. */
  holder: Group;
  home: Vector3;
  /** Where its name goes, from its middle, and how far above that. */
  tag: Vector3; lift: number;
  around: number; reach: number; turns: number; spins: number; tilt: Quaternion;
  materials: { material: Material; opacity: number }[];
}
/** A place that has to be in view, with this much around it. */
export interface Ball { at: Vector3; r: number }
export interface World { root: Group; bodies: Body[]; radius: number; box: Box3; balls: Ball[]; broken: string[]; more: number; moves: boolean }

const vec = (p: Point3 | null | undefined, or = 0) => new Vector3(...(["x", "y", "z"] as const).map((k) => { const v = p?.[k]; return typeof v === "number" && Math.abs(v) <= FAR ? v : or; }));
const length = (n: number | null | undefined, or: number) => (typeof n === "number" && n > 0 && n <= FAR ? n : or);
export function colorOf(name: string, c: ChartColors): string {
  const known: Record<string, string> = { mark: c.palette[0], soft: c.soft, muted: c.muted, ink: c.text, c1: c.palette[0], c2: c.palette[1], c3: c.palette[2], c4: c.palette[3] };
  return Object.hasOwn(known, name) ? known[name] : /^#([\da-f]{3}|[\da-f]{6})$/i.test(name) ? name : c.palette[0];
}

const edgeKey = (a: number, b: number) => Math.min(a, b) * 65536 + Math.max(a, b);
/** The height of a surface, in triangles. Places where the formula has no value, or jumps, stay open. */
function surface(source: string, half: Vector3): BufferGeometry {
  const f = readFormula(source.replace(/^\s*(z|[fz]\s*\(\s*x\s*,\s*y\s*\))\s*=/i, ""), ["x", "y"]);
  const [places, index]: [number[], number[]] = [[], []];
  const there: boolean[] = [];
  for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) {
    const [x, y] = [half.x * ((2 * i) / GRID - 1), half.y * ((2 * j) / GRID - 1)];
    const z = f.at({ x, y });
    there.push(Number.isFinite(z) && Math.abs(z) <= FAR);
    places.push(x, y, there.at(-1) ? z : 0);
  }
  const jump = Math.max(0.25, (4 * (half.x + half.y)) / GRID);
  const split = new Map<number, boolean>();
  const ok = (u: number, v: number) => {
    if (!there[u] || !there[v]) return false;
    const key = edgeKey(u, v);
    if (split.has(key)) return split.get(key)!;
    let [x0, y0, z0] = [places[3 * u], places[3 * u + 1], places[3 * u + 2]];
    let [x1, y1, z1] = [places[3 * v], places[3 * v + 1], places[3 * v + 2]];
    const first = Math.abs(z1 - z0);
    let good = true;
    if (first > jump) {
      for (let k = 0; k < 6; k++) {
        const [xm, ym] = [(x0 + x1) / 2, (y0 + y1) / 2];
        const zm = f.at({ x: xm, y: ym });
        if (!Number.isFinite(zm) || Math.abs(zm) > FAR) { good = false; break; }
        if (Math.abs(zm - z0) > Math.abs(z1 - zm)) { x1 = xm; y1 = ym; z1 = zm; } else { x0 = xm; y0 = ym; z0 = zm; }
      }
      if (good && Math.abs(z1 - z0) > first * 0.35) good = false;
    }
    split.set(key, good);
    return good;
  };
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    const [a, b, c, d] = [j * (GRID + 1) + i, j * (GRID + 1) + i + 1, (j + 1) * (GRID + 1) + i, (j + 1) * (GRID + 1) + i + 1];
    if (ok(a, b) && ok(b, c) && ok(a, c)) index.push(a, b, c);
    if (ok(b, d) && ok(d, c) && ok(b, c)) index.push(b, d, c);
  }
  if (index.length) {
    const used = new Set(index);
    const [fx, fy, fz] = [places[3 * index[0]], places[3 * index[0] + 1], places[3 * index[0] + 2]];
    for (let k = 0; k < there.length; k++) if (!used.has(k)) { places[3 * k] = fx; places[3 * k + 1] = fy; places[3 * k + 2] = fz; }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(places, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
/** Every eighth line of the grid, so the eye can follow the slope. */
function ribs(g: BufferGeometry): BufferGeometry {
  const at = g.getAttribute("position");
  const idx = g.getIndex()!.array;
  const edges = new Set<number>();
  for (let k = 0; k < idx.length; k += 3) { edges.add(edgeKey(idx[k], idx[k + 1])); edges.add(edgeKey(idx[k + 1], idx[k + 2])); edges.add(edgeKey(idx[k], idx[k + 2])); }
  const out: number[] = [];
  const join = (a: number, b: number) => { if (edges.has(edgeKey(a, b))) for (const i of [a, b]) out.push(at.getX(i), at.getY(i), at.getZ(i)); };
  for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) {
    const here = j * (GRID + 1) + i;
    if (j % 8 === 0 && i < GRID) join(here, here + 1);
    if (i % 8 === 0 && j < GRID) join(here, here + GRID + 1);
  }
  const lines = new BufferGeometry();
  lines.setAttribute("position", new Float32BufferAttribute(out, 3));
  return lines;
}

/** A round thing from the origin to `to`. */
function along(g: BufferGeometry, to: Vector3): BufferGeometry {
  const long = to.length();
  g.rotateX(Math.PI / 2).translate(0, 0, long / 2);
  return g.applyQuaternion(new Quaternion().setFromUnitVectors(UP, to.clone().normalize()));
}

export function lineThrough(points: Vector3[], color: string, wide: number, opacity = 1): Line2 {
  const g = new LineGeometry().setPositions(points.flatMap((p) => [p.x, p.y, p.z]));
  const line = new Line2(g, new LineMaterial({ color: new Color(color).getHex(), linewidth: wide, transparent: true, opacity }));
  line.computeLineDistances();
  return line;
}

/** One solid, standing where the spec has it apart from `at`. Null when it has no shape. */
function shapeOf(s: Solid, c: ChartColors, fine: number): { objects: Object3D[]; tag?: Vector3 | "top" } | null {
  const color = colorOf(s.color, c);
  const size = vec(s.size);
  const to = s.to ? vec(s.to).sub(vec(s.at)) : new Vector3(0, 0, length(size.z, 2));
  const paint = (flat = false, two = false) => new MeshStandardMaterial({ color, roughness: 0.62, metalness: 0, flatShading: flat, side: two ? DoubleSide : undefined, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const solid = (g: BufferGeometry, flat = false, two = false) => new Mesh(g, paint(flat, two));
  const edges = (g: BufferGeometry) => new LineSegments(new EdgesGeometry(g, 20), new LineBasicMaterial({ color: c.text, transparent: true, opacity: 0.55 }));
  const r = length(s.radius, 1);
  const points = (s.points ?? []).slice(0, POINTS).map((p) => vec(p));
  switch (s.kind) {
    case "sphere": return { objects: [solid(new SphereGeometry(r, fine, fine * 0.66))] };
    case "box": { const g = new BoxGeometry(length(size.x, 2), length(size.y, 2), length(size.z, 2)); return { objects: [solid(g, true), edges(g)] }; }
    case "cylinder": { if (!to.length()) return null; const g = along(new CylinderGeometry(r, r, to.length(), fine), to); return { objects: [solid(g)] }; }
    case "cone": if (!to.length()) return null; return { objects: [solid(along(new ConeGeometry(r, to.length(), fine), to))] };
    case "pyramid": { if (!to.length()) return null; const g = along(new ConeGeometry(r * Math.SQRT2, to.length(), 4).rotateY(Math.PI / 4), to); return { objects: [solid(g, true), edges(g)] }; }
    case "arrow": {
      const long = to.length();
      if (!long) return null;
      const thin = length(s.radius, long * 0.018);
      const head = Math.min(long * 0.4, thin * 8);
      const way = to.clone().normalize();
      const tip = along(new ConeGeometry(thin * 3, head, 32), way.clone().multiplyScalar(head)).translate(...way.clone().multiplyScalar(long - head).toArray());
      return { objects: [solid(along(new CylinderGeometry(thin, thin, long - head, 20), way.clone().multiplyScalar(long - head))), solid(tip)], tag: to.clone().multiplyScalar(0.5) };
    }
    case "ring": {
      const wide = length(size.x, r * 0.03);
      return { objects: [solid(new TorusGeometry(r, wide / 2, 20, 96).scale(1, 1, size.z > 0 ? size.z / wide : 1))], tag: new Vector3(r, 0, 0) };
    }
    case "disc": return { objects: [solid(new CircleGeometry(r, 72), false, true)] };
    case "line": return points.length > 1 ? { objects: [lineThrough(points, color, 3)], tag: points.at(-1) } : null;
    case "points": {
      if (!points.length) return null;
      const wide = new Box3().setFromPoints(points).getSize(new Vector3()).length();
      const dots = new InstancedMesh(new SphereGeometry(length(s.radius, wide * 0.012 || 0.1), 14, 10), paint(), points.length);
      points.forEach((p, i) => dots.setMatrixAt(i, new Matrix4().makeTranslation(p)));
      return { objects: [dots] };
    }
    case "hull": {
      if (points.length < 4) return null;
      const [a, ...rest] = points;
      const b = rest.find((p) => p.distanceToSquared(a) > 1e-12);
      const n = b && rest.map((p) => b.clone().sub(a).cross(p.clone().sub(a))).find((v) => v.lengthSq() > 1e-12);
      if (!n || rest.every((p) => Math.abs(p.clone().sub(a).dot(n)) <= 1e-6 * n.length())) return null;
      const g = new ConvexGeometry(points);
      if (!g.getAttribute("position")?.count) { g.dispose(); return null; }
      return { objects: [solid(g, true), edges(g)] };
    }
    case "surface": {
      if (!s.formula) return null;
      const g = surface(s.formula, new Vector3(length(size.x, 5), length(size.y, 5), size.z));
      if (!g.getIndex()!.count) { g.dispose(); return null; }
      return { objects: [solid(g, false, true), new LineSegments(ribs(g), new LineBasicMaterial({ color: c.text, transparent: true, opacity: 0.4 }))], tag: "top" };
    }
  }
}

export const cornersOf = ({ min, max }: Box3) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z));

export function build(spec: Scene3D, c: ChartColors): World {
  const names = solidNames(spec);
  const root = new Group();
  const [bodies, broken]: [Body[], string[]] = [[], []];
  const placed = new Map<string, number>();
  const solids = spec.solids.slice(0, MOST);
  const fine = solids.length > 40 ? 20 : 48;
  const made = solids.map((s, i): Body | null => {
    let shape;
    try { shape = shapeOf(s, c, fine); } catch (e) { if (e instanceof BadFormula) throw new CannotDraw(`"${s.formula}" can't be read: ${e.message}`); throw e; }
    if (!shape) { broken.push(names[i] ?? s.kind); return null; }
    const holder = new Group();
    const inner = new Group();
    inner.add(...shape.objects);
    const extent = new Box3().setFromObject(inner);
    const middle = extent.getCenter(new Vector3());
    inner.position.copy(middle).negate();
    const turn = vec(s.turn).multiplyScalar(MathUtils.DEG2RAD);
    holder.rotation.set(turn.x, turn.y, turn.z);
    holder.add(inner);
    holder.traverse((o) => { o.userData.body = bodies.length; });
    const see = typeof s.opacity === "number" ? Math.min(1, Math.max(0.05, s.opacity)) : 1;
    const materials = shape.objects.map((o) => { const material = (o as Mesh).material as Material; return { material, opacity: (material.transparent ? material.opacity : 1) * see }; });
    if (names[i] && !placed.has(s.name!)) placed.set(s.name!, bodies.length);
    const body: Body = {
      name: names[i], note: s.note, holder, home: vec(s.at).add(middle), tag: shape.tag === "top" ? new Vector3(0, 0, extent.max.z - middle.z) : shape.tag ? shape.tag.clone().sub(middle) : new Vector3(), lift: s.kind === "sphere" ? length(s.radius, 1) : 0,
      around: -1, reach: 0, turns: s.around_seconds ? Math.max(1, Math.abs(s.around_seconds)) * Math.sign(s.around_seconds) : 12, spins: s.spin_seconds ? Math.max(1, Math.abs(s.spin_seconds)) * Math.sign(s.spin_seconds) : 0, tilt: holder.quaternion.clone(), materials,
    };
    bodies.push(body);
    root.add(holder);
    return body;
  });
  if (!bodies.length) throw new CannotDraw("none of its parts has a shape");
  // Who circles whom. A circle of circles would never end, so the link that closes it is left out.
  solids.forEach((s, i) => {
    const body = made[i];
    const centre = s.around === null ? undefined : placed.get(s.around);
    if (!body || centre === undefined) return;
    for (let up = centre; up >= 0; up = bodies[up].around) if (bodies[up] === body) return;
    body.around = centre;
  });
  for (const body of bodies) if (body.around >= 0) body.reach = Math.hypot(body.home.x - bodies[body.around].home.x, body.home.y - bodies[body.around].home.y);

  const box = new Box3();
  const balls: Ball[] = [];
  for (const body of bodies) {
    body.holder.position.copy(body.home);
    body.holder.updateMatrixWorld(true);
    const own = new Box3().setFromObject(body.holder);
    box.union(own);
    if (body.around < 0) { balls.push(...(body.lift ? [{ at: body.home, r: body.lift }] : cornersOf(own).map((at) => ({ at, r: 0 })))); continue; }
    let [far, up] = [body.reach, body.around];
    while (bodies[up].around >= 0) { far += bodies[up].reach; up = bodies[up].around; }
    const half = own.getSize(new Vector3()).length() / 2;
    const [centre, out] = [bodies[up].home.clone().setZ(body.home.z), new Vector3(far + half, far + half, half)];
    for (let i = 0; i < 12; i++) balls.push({ at: centre.clone().add(new Vector3(Math.cos((i / 6) * Math.PI), Math.sin((i / 6) * Math.PI), 0).multiplyScalar(far)), r: half });
    box.union(new Box3(centre.clone().sub(out), centre.add(out)));
  }
  bodies.forEach((body, i) => {
    if (body.reach <= 0) return;
    const ring = lineThrough(Array.from({ length: 97 }, (_, k) => new Vector3(Math.cos((k / 48) * Math.PI) * body.reach, Math.sin((k / 48) * Math.PI) * body.reach, body.home.z - bodies[body.around].home.z)), c.border, 1.25, 0.8);
    ring.raycast = () => {};
    ring.userData.centre = body.around;
    ring.userData.of = i;
    root.add(ring);
  });
  return { root, bodies, box, balls, radius: Math.max(1e-3, box.getSize(new Vector3()).length() / 2), broken, more: spec.solids.length - solids.length, moves: bodies.some((b) => b.reach > 0 || b.spins !== 0) };
}

/** How far away the camera has to be for all of it to stay in view while it is turned around. */
export function distanceFor(balls: Ball[], middle: Vector3, up: number, across: number, down: number): number {
  let most = 0;
  for (let i = 0; i < 24; i++) {
    const round = (i / 24) * 2 * Math.PI;
    const out = new Vector3(Math.cos(round) * Math.cos(up), Math.sin(round) * Math.cos(up), Math.sin(up));
    const side = new Vector3(-Math.sin(round), Math.cos(round), 0);
    const above = out.clone().cross(side);
    for (const { at, r } of balls) {
      const p = at.clone().sub(middle);
      most = Math.max(most, p.dot(out) + Math.max((Math.abs(p.dot(side)) + r) / across, (Math.abs(p.dot(above)) + r) / down));
    }
  }
  return most;
}

/** Puts everything where it is after `t` seconds. */
export function place(world: World, t: number) {
  const done = new Set<Body>();
  const set = (b: Body) => {
    if (done.has(b)) return;
    done.add(b);
    b.holder.position.copy(b.home);
    if (b.around >= 0) {
      const centre = world.bodies[b.around];
      set(centre);
      const from = b.home.clone().sub(centre.home).applyAxisAngle(UP, (t / b.turns) * 2 * Math.PI);
      b.holder.position.copy(centre.holder.position).add(from);
    }
    b.holder.quaternion.copy(b.tilt);
    if (b.spins) b.holder.quaternion.multiply(new Quaternion().setFromAxisAngle(UP, (t / b.spins) * 2 * Math.PI));
  };
  world.bodies.forEach(set);
  for (const o of world.root.children) if (o.userData.centre !== undefined) o.position.copy(world.bodies[o.userData.centre].holder.position);
}

/** Lets all but these fade back. */
export function fade(world: World, on: string[]) {
  const lit = (b: Body) => !on.length || (b.name !== null && on.includes(b.name));
  for (const b of world.bodies) for (const { material, opacity } of b.materials) {
    const now = lit(b) ? opacity : opacity * 0.18;
    material.opacity = now;
    if (material.transparent !== now < 1) { material.transparent = now < 1; material.needsUpdate = true; }   // how see-through it is is part of its shader
    material.depthWrite = now >= 1;
  }
  for (const o of world.root.children) if (o.userData.of !== undefined) (o as Line2).material.opacity = lit(world.bodies[o.userData.of]) ? 0.8 : 0.8 * 0.18;
}

export function dispose(world: World) {
  world.root.traverse((o) => {
    const m = o as Mesh;
    m.geometry?.dispose();
    (m.material as Material | undefined)?.dispose();
    if (o instanceof InstancedMesh) o.dispose();
  });
}
