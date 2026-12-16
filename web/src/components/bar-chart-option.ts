import type { EChartsCoreOption } from "echarts/core";
import type { BarChart as Spec, LineChart } from "../visual-spec.gen.ts";
import type { ChartColors } from "../theme.ts";
import { readableLabels, shortNumber, uniqueNames, xsOf } from "../spec-text.ts";
import { inTurn, lit, see, themed } from "./chart-theme.ts";
import { mix } from "./charts/drawing.ts";

const CHAR = 7.5;         // average width of a label character
const MAX_LABELLED = 12;
const SHORT_LABEL = 10;

const widest = (sideways: boolean) => (sideways ? 26 : 72);
const gapOf = (bars: number, sideways: boolean) => (sideways ? 0.34 : bars <= MAX_LABELLED ? 0.45 : 0.25);
/** How thick a bar is drawn when each has this much room. */
export const barWidth = (slot: number, bars: number, sideways: boolean) => Math.min(widest(sideways), slot * (1 - gapOf(bars, sideways)));

/** Bars run sideways when their labels would not fit side by side. Many short labels stay upright, and some are skipped. */
export function isSideways(spec: Spec | LineChart, width: number): boolean {
  const names = spec.component === "bar_chart" ? spec.bars.map((b) => b.label) : spec.look?.endsWith("bars") ? xsOf(spec) : [];
  if (!width || !names.length) return false;
  const labels = readableLabels(names);
  if (labels.length > MAX_LABELLED && labels.every((l) => l.length <= SHORT_LABEL)) return false;
  const slot = (width - 48) / labels.length;
  return labels.some((l) => l.length * CHAR + 10 > slot);
}

/** The corners at the far end of a bar are round, those on the zero line are not. */
export const tipOf = (v: number, sideways: boolean) => (sideways ? (v < 0 ? [5, 0, 0, 5] : [0, 5, 5, 0]) : v < 0 ? [0, 0, 5, 5] : [5, 5, 0, 0]);
/** The way a bar grows from zero: its light is at that end. */
export const towards = (v: number, sideways: boolean) => (sideways ? (v < 0 ? "left" : "right") : v < 0 ? "down" : "up");

export interface Layout {
  sideways?: boolean; width?: number; done?: boolean;
  /** Labels the user picked, or that were highlighted. */
  picked?: string[]; marked?: string[];
  /** Labels whose numbers the user never gave, while those are being shown. */
  doubtful?: string[];
  /** Fixed ends for the axis, when two charts share one. */
  scale?: number[] | null;
}

export function toOption(spec: Spec, colors?: ChartColors, { sideways = false, width = 0, done = false, picked = [], marked = [], doubtful = [], scale }: Layout = {}): EChartsCoreOption {
  const t = themed(colors, spec.unit);
  const values = spec.bars.map((b) => b.value);
  const labelled = values.length <= MAX_LABELLED;
  const most = Math.max(...values);
  const least = Math.min(...values);
  const losses = least < 0;
  const on = picked.length ? picked : marked;
  const highlight = !on.length && done && labelled && !losses && values.length > 1 && most > least;
  const roomFor = (vs: number[]) => Math.max(40, ...vs.map((v) => shortNumber(v).length * 8 + 14));
  const leftRoom = sideways && labelled && losses ? roomFor(values.filter((v) => v < 0)) : 0;
  const rightRoom = sideways ? roomFor(labelled ? values.filter((v) => v >= 0) : []) : 0;
  const category = {
    type: "category", data: readableLabels(spec.bars.map((b) => b.label)), ...t.category, inverse: sideways,
    ...(sideways && (t.label || leftRoom) && { axisLabel: { ...t.label, ...(leftRoom && { margin: leftRoom }), width: Math.max(90, width * 0.36), overflow: "break", interval: 0 } }),
  };
  const value = {
    type: "value", ...t.value, boundaryGap: losses && !scale ? ["10%", "10%"] : [0, 0], min: scale?.[0] ?? null, max: scale?.[1] ?? null,
    ...(sideways && labelled && { axisLabel: { show: false }, splitLine: { show: false } }),
  };
  const names = uniqueNames(spec.bars.map((b) => b.label));
  const styled = (v: number, i: number) => {
    if (!colors || (!losses && !highlight && !on.length && !doubtful.length)) return v;
    const name = names[i];
    const strong = on.length ? on.includes(name) : losses || v === most;
    const doubted = doubtful.includes(name);
    const color = doubted ? colors.page : strong ? lit(colors.palette[v < 0 ? 2 : 0], towards(v, sideways)) : colors.soft;
    return { value: v, ...(!strong && !doubted && { emphasis: { itemStyle: { color: mix(colors.soft, colors.palette[0], 0.3) } } }), itemStyle: { color, borderRadius: tipOf(v, sideways), ...((picked.includes(name) || doubted) && { borderColor: colors.text, borderWidth: 2, borderType: doubted ? "dashed" : "solid" }) },
      label: { position: sideways ? (v < 0 ? "left" : "right") : v < 0 ? "bottom" : "top", ...(colors && { color: strong ? colors.text : colors.muted, fontWeight: strong ? 600 : 500 }) } };
  };
  return {
    ...(colors && { color: t.color, textStyle: t.textStyle, grid: { left: 0, right: rightRoom, top: 26, bottom: 0, outerBoundsMode: "same", outerBoundsContain: "axisLabel" } }),
    aria: { enabled: true },                       // ECharts writes a text description for screen readers
    tooltip: { trigger: "axis", axisPointer: colors ? { type: "shadow", shadowStyle: { color: see(colors.text, 0.04) } } : { type: "none" }, ...t.tooltip },
    xAxis: sideways ? value : category,
    yAxis: sideways ? category : value,
    series: [{
      type: "bar", id: "one", barMaxWidth: widest(sideways), barCategoryGap: `${gapOf(values.length, sideways) * 100}%`, animationDelay: inTurn,
      itemStyle: { borderRadius: tipOf(0, sideways), ...(colors && { color: lit(colors.palette[0], towards(1, sideways), 0.45) }) },
      data: values.map(styled),
      label: {
        show: labelled, position: sideways ? "right" : "top", ...t.label, fontSize: 14,
        ...(colors && { color: colors.text, textBorderColor: colors.page, textBorderWidth: 4 }),
        formatter: (p: { value: number }) => shortNumber(p.value),
      },
    }],
  };
}
