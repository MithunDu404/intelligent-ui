import {
  Box3, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3, type Object3D,
} from "three";
import { CannotDraw } from "../kinds.ts";
import type { ChartColors } from "../theme.ts";
import type { Atoms, FoundPart } from "../visual-spec.gen.ts";
import { mix } from "./charts/drawing.ts";
import { elementColor } from "./molecule.ts";
import type { Ball, Body, World } from "./solids.ts";

/** A protein, DNA or RNA as server/app/chem.py reads it. */
export interface Structure {
  id: string; title: string;
  chains: { id: string; about: string | null; kind: "protein" | "nucleic"; points: number[][]; sides: number[][]; folds: string; names: string[] }[];
  others: { name: string; chain: string; symbols: string[]; points: number[][] }[];
}

const UP = new Vector3(0, 1, 0);
const AROUND = 12;           // corners of the ribbon's cross-section
const BREAK = { protein: 4.6, nucleic: 9 };   // Å: further apart, and a piece of the chain was not seen
const STICK = 0.11;
const BALL: Record<string, number> = { H: 0.22, C: 0.34, N: 0.34, O: 0.33 };
const METAL = new Set(["Fe", "Zn", "Mg", "Ca", "Cu", "Mn", "Na", "K", "Co", "Ni"]);
const vec = (p: number[]) => new Vector3(p[0], p[1], p[2]);
const paint = (color: string, more = {}) => new MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, ...more });

/** Only the places that reach furthest out: enough to keep all of it in view. */
function outermost(balls: Ball[]): Ball[] {
  if (balls.length < 100) return balls;
  const keep = new Set<Ball>();
  for (let i = 0; i < 90; i++) {
    const [z, turn] = [1 - (2 * i + 1) / 90, i * 2.399963];   // evenly over a sphere
    const way = new Vector3(Math.cos(turn) * Math.sqrt(1 - z * z), Math.sin(turn) * Math.sqrt(1 - z * z), z);
    keep.add(balls.reduce((best, b) => (b.at.dot(way) + b.r > best.at.dot(way) + best.r ? b : best)));
  }
  return [...keep];
}

function worldOf(parts: { name: string; note: string; objects: Object3D[] }[], balls: Ball[]): World {
  const root = new Group();
  const bodies = parts.map(({ name, note, objects }, i): Body => {
    const holder = new Group();
    holder.add(...objects);
    holder.traverse((o) => { o.userData.body = i; });
    root.add(holder);
    return { name, note, holder, home: new Vector3(), tag: new Vector3(), lift: 0, around: -1, reach: 0, turns: 1, spins: 0, tilt: new Quaternion(), materials: objects.map((o) => ({ material: (o as Mesh).material as MeshStandardMaterial, opacity: 1 })) };
  });
  const box = new Box3();
  for (const { at, r } of balls) box.expandByPoint(at.clone().addScalar(r)).expandByPoint(at.clone().subScalar(r));
  return { root, bodies, box, balls: outermost(balls), radius: Math.max(1e-3, box.getSize(new Vector3()).length() / 2), broken: [], more: 0, moves: false };
}

interface Stick { from: Vector3; to: Vector3; wide: number }
function sticks(list: Stick[], color: string): InstancedMesh {
  const mesh = new InstancedMesh(new CylinderGeometry(1, 1, 1, 14, 1), paint(color), list.length);
  list.forEach(({ from, to, wide }, i) => {
    const way = to.clone().sub(from);
    mesh.setMatrixAt(i, new Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(UP, way.clone().normalize()), new Vector3(wide, way.length(), wide)));
  });
  return mesh;
}
function spheres(list: { at: Vector3; r: number }[], color: string): InstancedMesh {
  const mesh = new InstancedMesh(new SphereGeometry(1, 28, 20), paint(color), list.length);
  list.forEach(({ at, r }, i) => mesh.setMatrixAt(i, new Matrix4().compose(at, new Quaternion(), new Vector3(r, r, r))));
  return mesh;
}
const ballOf = (symbol: string) => BALL[symbol] ?? 0.42;

/** Balls for atoms and sticks for bonds, as one part for each element. Each half of a bond has the colour of its own atom. */
export function moleculeWorld(atoms: Atoms, parts: FoundPart[], c: ChartColors): World {
  const at = atoms.symbols.map((_, i) => new Vector3(atoms.x[i], atoms.y[i], atoms.z[i]));
  const near = at.map(() => [] as number[]);
  for (const [a, b] of atoms.bonds) { near[a].push(b); near[b].push(a); }
  const halves = new Map<string, Stick[]>(atoms.symbols.map((s) => [s, []]));
  for (const [a, b, many] of atoms.bonds) {
    const way = at[b].clone().sub(at[a]).normalize();
    // A second line lies beside the first in the plane of the atoms around it.
    const normal = [...near[a], ...near[b]].map((i) => at[i].clone().sub(at[a]).cross(way)).find((v) => v.length() > 0.1) ?? (Math.abs(way.z) < 0.9 ? new Vector3(0, 0, 1) : UP).clone().cross(way);
    const side = normal.normalize().cross(way);
    const middle = at[a].clone().add(at[b]).multiplyScalar(0.5);
    for (const off of many === 1 ? [0] : many === 2 ? [-0.13, 0.13] : [-0.18, 0, 0.18]) for (const end of [a, b]) {
      halves.get(atoms.symbols[end])!.push({ from: at[end].clone().addScaledVector(side, off), to: middle.clone().addScaledVector(side, off), wide: many === 1 ? STICK : STICK * 0.68 });
    }
  }
  return worldOf(parts.map(({ key: symbol, name, note }) => {
    const color = elementColor(symbol, c);
    const own = at.flatMap((p, i) => (atoms.symbols[i] === symbol ? [{ at: p, r: ballOf(symbol) }] : []));
    const joined = halves.get(symbol) ?? [];
    return { name, note, objects: [spheres(own, color), ...(joined.length ? [sticks(joined, color)] : [])] };
  }), at.map((p, i) => ({ at: p, r: ballOf(atoms.symbols[i]) })));
}

type Fold = "H" | "S" | "-";
const SHAPE: Record<Fold, [wide: number, high: number]> = { H: [1.35, 0.28], S: [1.15, 0.24], "-": [0.32, 0.32] };
const ARROW = 2;
const NUCLEIC: [number, number] = [0.95, 0.4];

/** A ribbon through one unbroken piece of a chain: wide along a spiral, an arrow along a strand, a thread elsewhere. */
function ribbon(points: Vector3[], sides: Vector3[], folds: string, protein: boolean, steps: number, color: (f: Fold) => Color): BufferGeometry {
  const n = points.length;
  const fold = (i: number) => (folds[Math.min(n - 1, i)] ?? "-") as Fold;
  const smooth = points.map((p, i) => (protein && fold(i) === "S" && i > 0 && i < n - 1 ? p.clone().multiplyScalar(2).add(points[i - 1]).add(points[i + 1]).multiplyScalar(0.25) : p));
  const curve = new CatmullRomCurve3(smooth, false, "centripetal");
  const across: Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const along = smooth[Math.min(n - 1, i + 1)].clone().sub(smooth[Math.max(0, i - 1)]).normalize();
    const out = sides[i].clone().sub(points[i]);
    out.addScaledVector(along, -out.dot(along));
    if (out.length() < 1e-3) out.copy(across[i - 1] ?? (Math.abs(along.z) < 0.9 ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0)).cross(along));
    out.normalize();
    if (i && out.dot(across[i - 1]) < 0) out.negate();
    across.push(out);
  }
  const size = (t: number): [number, number] => {
    if (!protein) return NUCLEIC;
    const i = Math.min(n - 2, Math.floor(t));
    const part = t - i;
    if (fold(i) === "S" && fold(i + 1) !== "S") return [ARROW * (1 - part) + SHAPE["-"][0] * part, SHAPE.S[1]];
    const [a, b] = [SHAPE[fold(i)], SHAPE[fold(i + 1)]];
    const soft = part * part * (3 - 2 * part);
    return [a[0] + (b[0] - a[0]) * soft, a[1] + (b[1] - a[1]) * soft];
  };
  const rings = (n - 1) * steps + 1;
  const [places, colors, index]: [number[], number[], number[]] = [[], [], []];
  for (let k = 0; k < rings; k++) {
    const t = k / steps;
    const i = Math.min(n - 2, Math.floor(t));
    const middle = curve.getPoint(t / (n - 1));
    const along = curve.getTangent(t / (n - 1));
    const wide = across[i].clone().lerp(across[i + 1], t - i);
    wide.addScaledVector(along, -wide.dot(along)).normalize();
    const high = along.clone().cross(wide);
    const [w, h] = size(t);
    const shade = color(fold(Math.floor(t)));
    for (let a = 0; a < AROUND; a++) {
      const turn = (a / AROUND) * 2 * Math.PI;
      const p = middle.clone().addScaledVector(wide, Math.cos(turn) * w).addScaledVector(high, Math.sin(turn) * h);
      places.push(p.x, p.y, p.z);
      colors.push(shade.r, shade.g, shade.b);
      if (k === rings - 1) continue;
      const [x, y] = [k * AROUND + a, k * AROUND + ((a + 1) % AROUND)];
      index.push(x, y, x + AROUND, y, y + AROUND, x + AROUND);
    }
  }
  const last = (rings - 1) * AROUND;
  for (let a = 1; a < AROUND - 1; a++) index.push(0, a + 1, a, last, last + a, last + a + 1);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(places, 3));
  g.setAttribute("color", new Float32BufferAttribute(colors, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export const foldColors = (c: ChartColors): Record<Fold, string> => ({ H: c.palette[0], S: c.palette[1], "-": c.muted });
export const chainColors = (c: ChartColors) => [...c.palette, ...c.palette.map((p) => mix(p, c.page, 0.45))];
/** Whether its one chain has a colour for each way it folds. With more chains, each has its own colour. */
export const byFold = ({ chains }: Structure) => chains.length === 1 && chains[0].kind === "protein";

export function structureWorld(s: Structure, parts: FoundPart[], c: ChartColors): World {
  const balls: Ball[] = [];
  const size = s.chains.reduce((n, x) => n + x.points.length, 0);
  const steps = size > 2500 ? 3 : size > 900 ? 5 : 8;
  const [folds, colors] = [foldColors(c), chainColors(c)];
  const made = parts.flatMap(({ key: code, name, note }) => {
    const which = name.startsWith("Chain ") ? s.chains.findIndex((x) => x.id === code) : -1;
    const objects: Object3D[] = [];
    if (which >= 0) {
      const { points, sides, folds: folded, kind } = s.chains[which];
      const [at, to, protein] = [points.map(vec), sides.map(vec), kind === "protein"];
      const own = colors[which % colors.length];
      const tint = (f: Fold) => new Color(byFold(s) ? folds[f] : own);
      balls.push(...at.map((p) => ({ at: p, r: 1.5 })));
      for (let from = 0, i = 1; i <= at.length; i++) {
        if (i < at.length && at[i].distanceTo(at[i - 1]) < BREAK[kind]) continue;
        if (i - from > 1) objects.push(new Mesh(ribbon(at.slice(from, i), to.slice(from, i), folded.slice(from, i), protein, steps, tint), paint("#ffffff", { vertexColors: true })));
        from = i;
      }
      const rungs = protein ? [] : at.flatMap((p, i) => (p.distanceTo(to[i]) > 1 ? [{ from: p, to: to[i], wide: 0.34 }] : []));
      if (rungs.length) objects.push(sticks(rungs, mix(own, c.page, 0.35)));
    } else {
      const held = s.others.filter((o) => o.name === code).map((o) => o.points.map((p, i) => ({ at: vec(p), symbol: o.symbols[i] })));
      const atoms = held.flat();
      const wide = (symbol: string) => (METAL.has(symbol) ? 0.8 : 0.42);
      for (const symbol of new Set(atoms.map((a) => a.symbol))) objects.push(spheres(atoms.filter((a) => a.symbol === symbol).map((a) => ({ at: a.at, r: wide(symbol) })), elementColor(symbol, c)));
      const joined = held.flatMap((one) => one.flatMap((a, i) => one.slice(i + 1).flatMap((b) => (a.at.distanceTo(b.at) < (METAL.has(a.symbol) || METAL.has(b.symbol) ? 2.4 : 1.95) ? [{ from: a.at, to: b.at, wide: 0.2 }] : []))));
      if (joined.length) objects.push(sticks(joined, elementColor("C", c)));
      balls.push(...atoms.map((a) => ({ at: a.at, r: 0.5 })));
    }
    return objects.length ? [{ name, note, objects }] : [];
  });
  if (!made.length) throw new CannotDraw("its shape can't be read");
  return worldOf(made, balls);
}
