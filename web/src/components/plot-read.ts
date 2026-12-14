import { BadFormula, readFormula, type Formula } from "../formula.ts";
import type { Curve, Plot, PlotMark, Slider } from "../visual-spec.gen.ts";
import { areaUnder, plainNumber, reachOf, slopeAt, squared, tracePath, tracePieces, type Frame, type XY } from "./plane-math.ts";
import { curveNames, markNames } from "../kinds.ts";

export type Values = Record<string, number>;
export interface Line { name: string; curve: Curve; f?: Formula; fy?: Formula; bad?: string }
interface Mark { name: string; mark: PlotMark; line?: Line; x?: Formula; to?: Formula; y?: Formula; bad?: string }
export interface ReadSlider extends Slider { bad?: boolean }
export interface Read { lines: Line[]; marks: Mark[]; names: string[]; sliders: ReadSlider[]; start: Values; round: boolean; bad: string[] }

const theta = (s: string) => s.replace(/\\?theta|θ/gi, "t");
const why = (e: unknown) => { if (e instanceof BadFormula) return e.message; throw e; };
const RESERVED = new Set(["e", "pi", "π", "tau"]);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Reads every formula once. One that can't be read is said, and the rest are still drawn. */
export function readPlot(spec: Plot): Read {
  const bad: string[] = [];
  const hasY = spec.curves.some((c) => c.kind === "y");
  const hasT = spec.curves.some((c) => c.kind !== "y");
  const sliders: ReadSlider[] = [];
  for (const s of spec.sliders ?? []) {
    if (RESERVED.has(s.name.toLowerCase()) || (hasY && s.name === "x") || (hasT && s.name === "t")) {
      bad.push(`slider ${s.name}: "${s.name}" is reserved`);
      continue;
    }
    const badRange = !Number.isFinite(s.min) || !Number.isFinite(s.max) || s.min >= s.max;
    if (badRange) bad.push(`slider ${s.name}: min must be below max`);
    else if (!Number.isFinite(s.step) || s.step <= 0) bad.push(`slider ${s.name}: step must be above zero`);
    const value = badRange ? (Number.isFinite(s.min) ? s.min : 0) : clamp(Number.isFinite(s.value) ? s.value : s.min, s.min, s.max);
    sliders.push({ ...s, value, ...(badRange && { bad: true }) });
  }
  const names = sliders.map((s) => s.name);

  const lines = curveNames(spec).map((name, i): Line => {
    const curve = spec.curves[i];
    if (curve.start !== null && curve.end !== null && curve.start >= curve.end) return { name, curve, bad: "its start must be before its end" };
    const vars = [curve.kind === "y" ? "x" : "t", ...names];
    const source = (s: string) => (curve.kind === "y" ? s : theta(s));
    try {
      if (curve.kind === "parametric" && !curve.formula_y) return { name, curve, bad: "its second formula is missing" };
      return { name, curve, f: readFormula(source(curve.formula), vars), ...(curve.kind === "parametric" && { fy: readFormula(source(curve.formula_y!), vars) }) };
    } catch (e) { return { name, curve, bad: why(e) }; }
  });
  const marks = markNames(spec).map((name, i): Mark => {
    const mark = spec.marks![i];
    const line = mark.curve !== null ? (Number.isInteger(mark.curve) && mark.curve >= 1 ? lines[mark.curve - 1] : undefined) : lines.length === 1 ? lines[0] : undefined;
    const needs = { point: mark.y ? ["x"] : ["x", "curve"], tangent: ["x", "curve"], area: ["x", "to", "curve"], vertical: ["x"], horizontal: ["y"] }[mark.kind];
    const missing = needs.find((n) => (n === "curve" ? !line?.f : !mark[n as "x" | "to" | "y"]));
    if (missing) return { name, mark, bad: missing === "curve" ? "it has no curve to sit on" : `${missing} is missing` };
    try { return { name, mark, line, ...Object.fromEntries((["x", "to", "y"] as const).flatMap((k) => (mark[k] ? [[k, readFormula(mark[k]!, names)]] : []))) }; }
    catch (e) { return { name, mark, bad: why(e) }; }
  });
  return { lines, marks, names, sliders, start: Object.fromEntries(sliders.map((s) => [s.name, s.value])), round: hasT, bad };
}

const FULL = 2 * Math.PI;
const FINE = 900;
export const posAt = (line: Line, values: Values, t: number): XY => {
  const r = line.f!.at({ ...values, t });
  return line.fy ? [r, line.fy.at({ ...values, t })] : [r * Math.cos(t), r * Math.sin(t)];
};

/** The curve for these slider values, in pieces that can each be drawn in one go. */
export function piecesOf(line: Line, values: Values, frame: Frame, steps: number): XY[][] {
  const { f, curve } = line;
  if (!f) return [];
  if (curve.kind === "y") {
    const [a, b] = [Math.max(frame.x0, curve.start ?? -Infinity), Math.min(frame.x1, curve.end ?? Infinity)];
    return a < b ? tracePieces((x) => f.at({ ...values, x }), a, b, steps, frame.y1 - frame.y0) : [];
  }
  const [a, b] = [curve.start ?? 0, curve.end ?? FULL];
  const span = Math.max(frame.x1 - frame.x0, frame.y1 - frame.y0);
  return a < b ? tracePath((t) => posAt(line, values, t), a, b, Math.max(FINE, steps), Number.isFinite(span) && span < 1e6 ? span : 20) : [];
}

/** What to show at first: what the author asked for, or what fits the curves wherever the sliders are. */
export function firstFrame(spec: Plot, read: Read, width: number, height: number): Frame {
  const wide = { x0: Math.min(spec.x_min, spec.x_max), x1: Math.max(spec.x_min, spec.x_max), y0: -1, y1: 1 };
  if (wide.x0 === wide.x1) { wide.x0 -= 5; wide.x1 += 5; }
  const given = spec.y_min !== null && spec.y_max !== null && spec.y_min !== spec.y_max;
  if (read.round) {
    const xs = read.lines.filter((l) => l.curve.kind !== "y").flatMap((l) => piecesOf(l, read.start, { ...wide, y0: -10, y1: 10 }, 200)).flat().map(([x]) => x);
    if (xs.length) {
      const rx = reachOf(xs);
      wide.x0 = Math.min(wide.x0, rx[0]);
      wide.x1 = Math.max(wide.x1, rx[1]);
    }
  }
  const ys = (values: Values) => read.lines.flatMap((l) => piecesOf(l, values, { ...wide, y0: -1e9, y1: 1e9 }, 200)).flat().map(([, y]) => y);
  const first = reachOf(ys(read.start));
  const ends = read.sliders.flatMap((s) => [s.min, s.max].map((v) => reachOf(ys({ ...read.start, [s.name]: v }))));
  const tall = first[1] - first[0];
  const low = Math.max(Math.min(first[0], ...ends.map((e) => e[0])), first[0] - tall);
  const high = Math.min(Math.max(first[1], ...ends.map((e) => e[1])), first[1] + tall);
  const frame = { ...wide, y0: given ? Math.min(spec.y_min!, spec.y_max!) : low, y1: given ? Math.max(spec.y_min!, spec.y_max!) : high };
  return read.round ? squared(frame, width, height) : frame;
}

export interface MarkAt { name: string; kind: PlotMark["kind"]; x: number; y: number; to?: number; slope?: number; dir?: XY; areaValid?: boolean; text: string; line?: Line }
const short = (n: number) => plainNumber(Math.abs(n) < 1e-9 ? 0 : Number(n.toFixed(3)));
/** Where the marks are for these slider values, and what is written at them. */
export function marksAt(read: Read, values: Values): MarkAt[] {
  return read.marks.flatMap((m): MarkAt[] => {
    if (m.bad) return [];
    const { kind, label } = m.mark;
    const [x, to, own] = [m.x?.at(values) ?? 0, m.to?.at(values), m.y?.at(values)];
    const base = { name: m.name, kind, x, line: m.line };
    if (kind === "vertical") return Number.isFinite(x) ? [{ ...base, y: 0, text: label ?? `x = ${short(x)}` }] : [];
    if (kind === "horizontal") return Number.isFinite(own) ? [{ ...base, y: own!, text: label ?? `y = ${short(own!)}` }] : [];
    const line = m.line!;
    const c = line.curve;
    const [lo, hi] = c.kind === "y" ? [c.start ?? -Infinity, c.end ?? Infinity] : [c.start ?? 0, c.end ?? FULL];
    const inDom = (v: number) => Number.isFinite(v) && v >= lo && v <= hi;
    if (kind === "point") {
      if (own !== undefined) return Number.isFinite(x) && Number.isFinite(own) ? [{ ...base, y: own, text: `${label ? `${label} ` : ""}(${short(x)}, ${short(own)})` }] : [];
      if (!inDom(x)) return [];
      const [px, py] = c.kind === "y" ? [x, line.f!.at({ ...values, x })] : posAt(line, values, x);
      return Number.isFinite(px) && Number.isFinite(py) ? [{ ...base, x: px, y: py, text: `${label ? `${label} ` : ""}(${short(px)}, ${short(py)})` }] : [];
    }
    if (kind === "tangent") {
      if (!inDom(x)) return [];
      if (c.kind === "y") {
        const f = (v: number) => (v >= lo && v <= hi ? line.f!.at({ ...values, x: v }) : NaN);
        const y = f(x);
        if (!Number.isFinite(y)) return [];
        const s = slopeAt(f, x);
        return [{ ...base, y, ...(Number.isFinite(s) ? { slope: s, dir: [1, s] as XY, text: `${label ? `${label}: ` : ""}slope ${short(s)}` } : { text: `${label ? `${label}: ` : ""}has no slope` }) }];
      }
      const [px, py] = posAt(line, values, x);
      if (!Number.isFinite(px) || !Number.isFinite(py)) return [];
      const dx = slopeAt((t) => (t >= lo && t <= hi ? posAt(line, values, t)[0] : NaN), x);
      const dy = slopeAt((t) => (t >= lo && t <= hi ? posAt(line, values, t)[1] : NaN), x);
      if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) return [{ ...base, x: px, y: py, text: `${label ? `${label}: ` : ""}has no slope` }];
      if (Math.abs(dx) <= 1e-6 * Math.abs(dy)) return [{ ...base, x: px, y: py, dir: [0, dy > 0 ? 1 : -1], text: `${label ? `${label}: ` : ""}vertical tangent` }];
      const s = dy / dx;
      return [{ ...base, x: px, y: py, slope: s, dir: [dx, dy], text: `${label ? `${label}: ` : ""}slope ${short(s)}` }];
    }
    if (!Number.isFinite(x) || !Number.isFinite(to)) return [];
    const [a, b] = [Math.min(x, to!), Math.max(x, to!)];
    const valid = a >= lo && b <= hi;
    const area = !valid ? NaN
      : c.kind === "y" ? areaUnder((v) => line.f!.at({ ...values, x: v }), a, b)
      : c.kind === "polar" ? 0.5 * areaUnder((t) => { const r = line.f!.at({ ...values, t }); return r * r; }, a, b)
      : areaUnder((t) => posAt(line, values, t)[1] * slopeAt((u) => posAt(line, values, u)[0], t), a, b);
    const areaValid = Number.isFinite(area);
    return [{ ...base, x: a, to: b, y: 0, areaValid, text: `${label ? `${label}: ` : "area "}${areaValid ? short(area) : "has no value"}` }];
  });
}
export const troubles = (read: Read) => [...read.bad, ...[...read.lines, ...read.marks].filter((x) => x.bad).map((x) => `${x.name}: ${x.bad}`)];
