import { BadFormula, readFormula, type Formula } from "../formula.ts";
import type { Curve, Plot, PlotMark } from "../visual-spec.gen.ts";
import { areaUnder, plainNumber, reachOf, slopeAt, squared, tracePath, tracePieces, type Frame, type XY } from "./plane-math.ts";
import { curveNames, markNames } from "../kinds.ts";

export type Values = Record<string, number>;
interface Line { name: string; curve: Curve; f?: Formula; fy?: Formula; bad?: string }
interface Mark { name: string; mark: PlotMark; line?: Line; x?: Formula; to?: Formula; y?: Formula; bad?: string }
export interface Read { lines: Line[]; marks: Mark[]; names: string[]; start: Values; round: boolean }

const theta = (s: string) => s.replace(/\\?theta|θ/gi, "t");
const why = (e: unknown) => { if (e instanceof BadFormula) return e.message; throw e; };

/** Reads every formula once. One that can't be read is said, and the rest are still drawn. */
export function readPlot(spec: Plot): Read {
  const names = (spec.sliders ?? []).map((s) => s.name);
  const lines = curveNames(spec).map((name, i): Line => {
    const curve = spec.curves[i];
    const vars = [curve.kind === "y" ? "x" : "t", ...names];
    const source = (s: string) => (curve.kind === "y" ? s : theta(s));
    try {
      if (curve.kind === "parametric" && !curve.formula_y) return { name, curve, bad: "its second formula is missing" };
      return { name, curve, f: readFormula(source(curve.formula), vars), ...(curve.kind === "parametric" && { fy: readFormula(source(curve.formula_y!), vars) }) };
    } catch (e) { return { name, curve, bad: why(e) }; }
  });
  const marks = markNames(spec).map((name, i): Mark => {
    const mark = spec.marks![i];
    const line = mark.curve ? lines[mark.curve - 1] : lines.length === 1 ? lines[0] : undefined;
    const needs = { point: mark.y ? ["x"] : ["x", "curve"], tangent: ["x", "curve"], area: ["x", "to", "curve"], vertical: ["x"], horizontal: ["y"] }[mark.kind];
    const missing = needs.find((n) => (n === "curve" ? !line?.f || line.curve.kind !== "y" : !mark[n as "x" | "to" | "y"]));
    if (missing) return { name, mark, bad: missing === "curve" ? "it has no curve to sit on" : `${missing} is missing` };
    try { return { name, mark, line, ...Object.fromEntries((["x", "to", "y"] as const).flatMap((k) => (mark[k] ? [[k, readFormula(mark[k]!, names)]] : []))) }; }
    catch (e) { return { name, mark, bad: why(e) }; }
  });
  return { lines, marks, names, start: Object.fromEntries((spec.sliders ?? []).map((s) => [s.name, s.value])), round: spec.curves.some((c) => c.kind !== "y") };
}

const FULL = 2 * Math.PI;
const FINE = 900;
/** The curve for these slider values, in pieces that can each be drawn in one go. */
export function piecesOf(line: Line, values: Values, frame: Frame, steps: number): XY[][] {
  const { f, fy, curve } = line;
  if (!f) return [];
  if (curve.kind === "y") {
    const [a, b] = [Math.max(frame.x0, curve.start ?? -Infinity), Math.min(frame.x1, curve.end ?? Infinity)];
    return a < b ? tracePieces((x) => f.at({ ...values, x }), a, b, steps, frame.y1 - frame.y0) : [];
  }
  const at = (t: number): XY => {
    const r = f.at({ ...values, t });
    return fy ? [r, fy.at({ ...values, t })] : [r * Math.cos(t), r * Math.sin(t)];
  };
  return tracePath(at, curve.start ?? 0, curve.end ?? FULL, FINE);
}

/** What to show at first: what the author asked for, or what fits the curves wherever the sliders are. */
export function firstFrame(spec: Plot, read: Read, width: number, height: number): Frame {
  const wide = { x0: Math.min(spec.x_min, spec.x_max), x1: Math.max(spec.x_min, spec.x_max), y0: -1, y1: 1 };
  if (wide.x0 === wide.x1) { wide.x0 -= 5; wide.x1 += 5; }
  const given = spec.y_min !== null && spec.y_max !== null && spec.y_min < spec.y_max;
  const ys = (values: Values) => read.lines.flatMap((l) => piecesOf(l, values, { ...wide, y0: -1e9, y1: 1e9 }, 200)).flat().map(([, y]) => y);
  const first = reachOf(ys(read.start));
  const ends = (spec.sliders ?? []).flatMap((s) => [s.min, s.max].map((v) => reachOf(ys({ ...read.start, [s.name]: v }))));
  const tall = first[1] - first[0];
  const low = Math.max(Math.min(first[0], ...ends.map((e) => e[0])), first[0] - tall);
  const high = Math.min(Math.max(first[1], ...ends.map((e) => e[1])), first[1] + tall);
  const frame = { ...wide, y0: given ? spec.y_min! : low, y1: given ? spec.y_max! : high };
  return read.round ? squared(frame, width, height) : frame;
}

export interface MarkAt { name: string; kind: PlotMark["kind"]; x: number; y: number; to?: number; slope?: number; text: string; line?: Line }
const short = (n: number) => plainNumber(Math.abs(n) < 1e-9 ? 0 : Number(n.toFixed(3)));
/** Where the marks are for these slider values, and what is written at them. */
export function marksAt(read: Read, values: Values): MarkAt[] {
  return read.marks.flatMap((m): MarkAt[] => {
    if (m.bad) return [];
    const { kind, label } = m.mark;
    const [x, to, own] = [m.x?.at(values) ?? 0, m.to?.at(values), m.y?.at(values)];
    const f = (v: number) => m.line!.f!.at({ ...values, x: v });
    const base = { name: m.name, kind, x, line: m.line };
    const out: MarkAt = kind === "vertical" ? { ...base, y: 0, text: label ?? `x = ${short(x)}` }
      : kind === "horizontal" ? { ...base, y: own!, text: label ?? `y = ${short(own!)}` }
      : kind === "area" ? { ...base, y: 0, to, text: `${label ? `${label}: ` : "area "}${Number.isFinite(areaUnder(f, x, to!)) ? short(areaUnder(f, x, to!)) : "has no value"}` }
      : kind === "tangent" ? { ...base, y: f(x), slope: slopeAt(f, x), text: `${label ? `${label}: ` : ""}slope ${short(slopeAt(f, x))}` }
      : { ...base, y: own ?? f(x), text: `${label ? `${label} ` : ""}(${short(x)}, ${short(own ?? f(x))})` };
    return [out.x, out.y, out.to ?? 0, out.slope ?? 0].every(Number.isFinite) ? [out] : [];
  });
}
export const troubles = (read: Read) => [...read.lines, ...read.marks].filter((x) => x.bad).map((x) => `${x.name}: ${x.bad}`);
