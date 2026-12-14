import { CHART_COLORS, type ChartColors } from "../theme.ts";
import type { Atoms } from "../visual-spec.gen.ts";
import { mix } from "./charts/drawing.ts";

const WIDEST = 46;        // px for a bond
const FEW = { atoms: 9, wide: 64 };
const CLOSE = 15;         // px between two letters that would touch
const PAD = 34;
const SIZE = 17;          // of the letters
const GAP = 5;            // between the lines of a double bond
const RING = 8;

/** The colours chemists use for the elements. */
const COLORS: Record<string, string> = {
  C: "#56666e", H: "#d3dce0", O: "#d8433b", N: "#3f62d8", S: "#d3a012", P: "#dd7a2b", F: "#3aa655", Cl: "#3aa655", Br: "#a1452f", I: "#7d46ad", B: "#d98f86", Si: "#b49a6c",
  Na: "#8a5fd0", K: "#8a5fd0", Li: "#8a5fd0", Mg: "#4f8f3f", Ca: "#4f8f3f", Fe: "#d0732e", Cu: "#b87333", Zn: "#7d80b0", Ag: "#9aa5ab", Au: "#d4a72c", Pt: "#9aa5ab", Hg: "#9aa5ab",
};
export const elementColor = (symbol: string, c: ChartColors) =>
  symbol === "C" && c.page === CHART_COLORS.dark.page ? mix(COLORS.C, c.text, 0.35)
  : symbol === "H" && c.page === CHART_COLORS.light.page ? mix(COLORS.H, c.text, 0.14)
  : COLORS[symbol] ?? c.muted;
const letterColor = (symbol: string, c: ChartColors) => (symbol === "C" || symbol === "H" ? c.text : mix(elementColor(symbol, c), c.text, 0.28));

const SUB = "₀₁₂₃₄₅₆₇₈₉";
const SUP = ["", "", "²", "³", "⁴", "⁵", "⁶"];
/** C8H10N4O2 with its numbers lowered. */
export const lowered = (formula: string) => formula.replace(/(?<=[A-Za-z)\]])\d+/g, (n) => [...n].map((d) => SUB[Number(d)]).join(""));
const chargeOf = (n: number) => (n ? `${SUP[Math.abs(n)] ?? Math.abs(n)}${n > 0 ? "⁺" : "⁻"}` : "");

export interface FlatLabel { symbol: string; before: string; after: string; x: number; y: number; color: string }
export interface FlatBond { look: "line" | "wedge" | "hash" | "dash" | "wavy"; x1: number; y1: number; x2: number; y2: number; ends: [string, string] }
export interface Flat { width: number; height: number; labels: FlatLabel[]; bonds: FlatBond[]; spots: { symbol: string; x: number; y: number }[]; hidden: number }

/** The structural formula: carbon is a corner without a letter, and the hydrogen on it is left out. With `every`, all atoms have their letter. */
export function flatOf(atoms: Atoms, c: ChartColors, room: number, every = false): Flat {
  const { symbols, charges } = atoms;
  if (!symbols.length) return { width: 0, height: 0, labels: [], bonds: [], spots: [], hidden: 0 };
  const near = symbols.map(() => [] as number[]);
  const tilted = new Set<number>();
  for (const [a, b, , stereo] of atoms.bonds) {
    near[a].push(b); near[b].push(a);
    if (stereo === 1 || stereo === 6) tilted.add(a).add(b);
  }
  // A hydrogen that shows which way a corner points stays.
  const plain = (i: number) => symbols[i] === "H" && near[i].length === 1 && symbols[near[i][0]] !== "H" && !charges[i] && !(tilted.has(i) && symbols[near[i][0]] === "C");
  const all = every || symbols.filter((s) => s === "C").length < 2 || symbols.filter((s) => s !== "H").length < 3;
  const gone = new Set(symbols.flatMap((_, i) => (!all && plain(i) ? [i] : [])));
  const stays = symbols.flatMap((_, i) => (gone.has(i) ? [] : [i]));
  const [xs, ys] = [stays.map((i) => atoms.x[i]), stays.map((i) => -atoms.y[i])];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pad = Math.min(PAD, Math.max(8, room * 0.2));
  const maxHigh = Math.max(360, room * 1.1);
  let by = Math.min(stays.length < FEW.atoms ? FEW.wide : WIDEST, Math.max(1, room - 2 * pad) / Math.max(1, right - left), Math.max(1, maxHigh - 2 * pad) / Math.max(1, bottom - top));
  const seen = near.map((list) => list.filter((j) => !gone.has(j)));
  const span = (text: string) => [...text].reduce((w, ch) => w + (SUB.includes(ch) || "⁺⁻²³⁴⁵⁶".includes(ch) ? SIZE * 0.44 : SIZE * 0.62), 0);
  const place = (scale: number) => {
    const at = symbols.map((_, i) => ({ x: pad + (atoms.x[i] - left) * scale, y: pad + (-atoms.y[i] - top) * scale }));
    for (const i of stays) {
      if (symbols[i] !== "H" || near[i].length !== 1 || !stays.some((j) => j !== i && Math.hypot(at[i].x - at[j].x, at[i].y - at[j].y) < CLOSE)) continue;
      const from = at[near[i][0]];
      const [dx, dy] = [at[i].x - from.x, at[i].y - from.y];
      const aside = [0.6, -0.6, 1.1, -1.1].map((turn) => ({ x: from.x + dx * Math.cos(turn) - dy * Math.sin(turn), y: from.y + dx * Math.sin(turn) + dy * Math.cos(turn) }));
      const clearance = (p: { x: number; y: number }) => stays.reduce((best, k) => (k === i ? best : Math.min(best, Math.hypot(p.x - at[k].x, p.y - at[k].y))), Infinity);
      at[i] = aside.sort((p, q) => clearance(q) - clearance(p))[0];
    }
    const labels: FlatLabel[] = [];
    const named = new Set<number>();
    const boxOf = new Map<number, { left: number; right: number; halfH: number }>();
    for (const i of stays) {
      const symbol = symbols[i];
      if (symbol === "C" && !all && !charges[i] && seen[i].length) continue;
      named.add(i);
      const held = near[i].length - seen[i].length;
      const h = held ? `H${held > 1 ? SUB[held] : ""}` : "";
      const side = seen[i].reduce((sum, j) => sum + at[j].x - at[i].x, 0);
      const first = !!h && side > 1 && seen[i].every((j) => at[j].x - at[i].x >= -1);
      const [before, after] = [first ? h : "", `${first ? "" : h}${chargeOf(charges[i])}`];
      const half = span(symbol) / 2;
      boxOf.set(i, { left: half + span(before), right: half + span(after), halfH: SIZE * 0.68 });
      labels.push({ symbol, before, after, ...at[i], color: letterColor(symbol, c) });
    }
    const minX = Math.min(...stays.map((i) => Math.min(at[i].x - pad, at[i].x - (boxOf.get(i)?.left ?? 0) - 8)));
    const maxX = Math.max(...stays.map((i) => Math.max(at[i].x + pad, at[i].x + (boxOf.get(i)?.right ?? 0) + 8)));
    const minY = Math.min(...stays.map((i) => Math.min(at[i].y - pad, at[i].y - (named.has(i) ? SIZE * 0.68 + 4 : 0))));
    const maxY = Math.max(...stays.map((i) => Math.max(at[i].y + pad, at[i].y + (named.has(i) ? SIZE * 0.68 + 4 : 0))));
    return { at, labels, boxOf, minX, maxX, minY, maxY };
  };
  let fit = place(by);
  for (let pass = 0; pass < 2 && fit.maxX - fit.minX > room; pass++) {
    let next = by;
    for (const i of stays) for (const j of stays) {
      const dx = fit.at[j].x - fit.at[i].x;
      if (dx <= 0) continue;
      const leftPad = Math.max(pad, (fit.boxOf.get(i)?.left ?? 0) + 8);
      const rightPad = Math.max(pad, (fit.boxOf.get(j)?.right ?? 0) + 8);
      next = Math.min(next, (Math.max(1, room - leftPad - rightPad) / dx) * by);
    }
    if (next >= by * 0.999) break;
    by = next;
    fit = place(by);
  }
  const { at, labels, boxOf, minX, maxX, minY, maxY } = fit;
  const [shiftX, shiftY] = [-minX, -minY];
  for (const p of at) { p.x += shiftX; p.y += shiftY; }
  for (const l of labels) { l.x += shiftX; l.y += shiftY; }

  /** The other atoms of the smallest ring this bond is part of. */
  const ringOf = (a: number, b: number): number[] | null => {
    const from = new Map<number, number>([[a, a]]);
    let edge = [a];
    for (let far = 1; far < RING && edge.length; far++) {
      const next: number[] = [];
      for (const i of edge) for (const j of near[i]) {
        if (from.has(j) || (i === a && j === b)) continue;
        from.set(j, i);
        if (j === b) { const way: number[] = []; for (let k = i; k !== a; k = from.get(k)!) way.push(k); return way; }
        next.push(j);
      }
      edge = next;
    }
    return null;
  };
  const heavy = (i: number) => near[i].filter((j) => symbols[j] !== "H").length;
  const trim = (i: number, ux: number, uy: number, long: number) => {
    const box = boxOf.get(i);
    if (!box) return 0;
    const hx = Math.abs(ux) > 1e-4 ? ((ux > 0 ? box.right : box.left) + 3) / Math.abs(ux) : Infinity;
    const hy = Math.abs(uy) > 1e-4 ? box.halfH / Math.abs(uy) : Infinity;
    return Math.min(hx, hy, long * 0.45);
  };
  const bonds: FlatBond[] = [];
  for (const [a, b, many, stereo] of atoms.bonds) {
    if (gone.has(a) || gone.has(b)) continue;
    const [p, q] = [at[a], at[b]];
    const long = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const [ux, uy] = [(q.x - p.x) / long, (q.y - p.y) / long];
    const [from, to] = [trim(a, ux, uy, long), trim(b, -ux, -uy, long)];
    const ends: [string, string] = [symbols[a], symbols[b]];
    const line = (off: number, short = 0): FlatBond => ({
      look: "line", x1: p.x + ux * Math.max(from, short) - uy * off, y1: p.y + uy * Math.max(from, short) + ux * off, x2: q.x - ux * Math.max(to, short) - uy * off, y2: q.y - uy * Math.max(to, short) + ux * off, ends,
    });
    if (many === 1) { bonds.push({ ...line(0), look: stereo === 1 ? "wedge" : stereo === 6 ? "hash" : stereo === 4 ? "wavy" : "line" }); continue; }
    if (many === 3) { bonds.push(line(0), line(GAP), line(-GAP)); continue; }
    const ring = ringOf(a, b);
    if (many !== 4 && !ring && (heavy(a) <= 1 || heavy(b) <= 1)) { bonds.push(line(GAP / 2), line(-GAP / 2)); continue; }
    const beside = ring ?? [...seen[a], ...seen[b]].filter((i) => i !== a && i !== b);
    const lean = beside.reduce((sum, i) => sum - (at[i].x - p.x) * uy + (at[i].y - p.y) * ux, 0);
    bonds.push(line(0), { ...line(lean < 0 ? -GAP : GAP, long * 0.13), look: many === 4 ? "dash" : "line" });
  }
  return { width: maxX - minX, height: maxY - minY, labels, bonds, spots: stays.map((i) => ({ symbol: symbols[i], ...at[i] })), hidden: gone.size };
}
