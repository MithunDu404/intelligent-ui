import type { EChartsCoreOption } from "echarts/core";
import type { LineChart as Spec } from "../visual-spec.gen.ts";
import type { ChartColors } from "../theme.ts";
import { readableLabels, shortNumber, uniqueNames, xsOf } from "../spec-text.ts";
import { tipOf, towards, type Layout } from "./bar-chart-option.ts";
import { fitsValues, inTurn, lit as glow, moreLegend, see, themed } from "./chart-theme.ts";

const DASHES = ["solid", "dashed", "dotted"];

export const fitsData = (spec: Spec) => fitsValues(spec.series.flatMap((s) => s.points.map((p) => p.y)));
export const isBars = (spec: Spec) => spec.look === "bars" || spec.look === "stacked_bars";

const ROOM = 180;   // px, for the names at the ends
const longestOf = (spec: Spec) => Math.max(0, ...spec.series.map((s) => s.name.length));

/** Where the top of a series is when they are stacked: values above zero go on one another, and so do those below. */
export function stackedTo(spec: Spec, k: number, x: string): number | undefined {
  const value = (i: number) => spec.series[i].points.find((p) => p.x === x)?.y;
  const own = value(k);
  if (own === undefined || !spec.look?.startsWith("stacked")) return own;
  return spec.series.slice(0, k).reduce((n, _, i) => { const v = value(i) ?? 0; return (v < 0) === (own < 0) ? n + v : n; }, own);
}

/** Lines are named at their ends when there is room and the ends sit apart; otherwise a legend names them. */
export function namedAtEnds(spec: Spec, width: number): boolean {
  if (spec.series.length < 2 || spec.series.length > 4 || width < 560) return false;
  const values = spec.series.flatMap((s) => s.points.map((p) => p.y));
  const range = Math.max(...values) - Math.min(...values) || 1;
  if (longestOf(spec) * 8 + 16 > ROOM || spec.series.some((s) => s.points.at(-1)?.x !== spec.series[0].points.at(-1)?.x)) return false;
  const ends = spec.series.map((s) => s.points.at(-1)?.y ?? 0).sort((a, b) => a - b);
  return ends.every((e, i) => i === 0 || (e - ends[i - 1]) / range > 0.07);
}

export function toLineOption(spec: Spec, colors?: ChartColors, { width = 0, picked = [], marked = [], doubtful = [], scale, sideways = false }: Omit<Layout, "done"> = {}): EChartsCoreOption {
  const t = themed(colors, spec.unit);
  const xs = xsOf(spec);
  const look = spec.look ?? "lines";
  const bars = isBars(spec);
  const stacked = look.startsWith("stacked");
  const atEnds = look === "lines" && namedAtEnds(spec, width);
  const legend = spec.series.length > 1 && !atEnds;
  const valued = spec.series.length === 1 && xs.length <= 12;
  const roomy = bars && !stacked && (sideways || width / Math.max(1, xs.length * spec.series.length) > 40);   // for a number on each bar
  const ids = uniqueNames(spec.series.map((s) => s.name));
  const namesOf = (s: Spec["series"][number], x: string) => (spec.series.length > 1 ? `${s.name}, ${x}` : x);
  const on = picked.length ? picked : marked;
  const someLines = spec.series.length > 1 && spec.series.some((s) => on.includes(s.name));
  const along = { type: "category", boundaryGap: valued || bars, data: readableLabels(xs), ...t.category, inverse: sideways,
    ...(t.label && !valued && !bars && { axisLabel: { ...t.label, showMinLabel: true, showMaxLabel: true, alignMinLabel: "left", alignMaxLabel: "right", hideOverlap: true } }),
    ...(t.label && sideways && { axisLabel: { ...t.label, width: Math.max(90, width * 0.32), overflow: "break", interval: 0 } }) };
  const values = { type: "value", ...t.value, min: scale?.[0] ?? null, max: scale?.[1] ?? null, ...(!scale && look === "lines" && fitsData(spec) && { scale: true, boundaryGap: ["12%", "12%"] }) };
  return {
    ...(colors && {
      color: t.color, textStyle: t.textStyle,
      grid: { left: 0, right: atEnds ? longestOf(spec) * 8 + 16 : sideways && roomy ? 64 : valued ? 0 : 14, top: 26, bottom: legend ? 40 + moreLegend(spec.series.map((s) => s.name), width, 26) : 0, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
    }),
    aria: { enabled: true },
    tooltip: { trigger: "axis", axisPointer: bars && colors ? { type: "shadow", shadowStyle: { color: see(colors.text, 0.04) } } : { lineStyle: { color: colors?.border, type: [2, 4], width: 1 } }, ...t.tooltip },
    legend: { show: legend, bottom: 0, left: 0, ...(bars ? { icon: "roundRect", itemWidth: 10, itemHeight: 10 } : { itemWidth: 26 }), itemGap: 20, data: spec.series.map((s) => s.name), textStyle: { ...t.label, fontSize: 14 } },
    xAxis: sideways ? values : along,
    yAxis: sideways ? along : values,
    series: spec.series.map((s, i) => {
      const byX = new Map(s.points.map((p) => [p.x, p.y]));
      const extra = i - (colors?.palette.length ?? Infinity);
      const quiet = someLines && !on.includes(s.name);
      const doubted = (x: string) => doubtful.includes(namesOf(s, x));
      const strong = (x: string) => on.includes(x) || on.includes(namesOf(s, x));
      const color = extra >= 0 ? colors?.muted : colors?.palette[i];
      if (bars) return {
        type: "bar", id: ids[i], name: s.name, barMaxWidth: 56, barGap: "8%", barCategoryGap: stacked ? "40%" : "28%", ...(stacked && { stack: "all" }), animationDelay: (k: number) => inTurn(k + i * 2),
        itemStyle: { color, ...(stacked && { borderColor: colors?.page, borderWidth: 1 }) },
        label: { show: roomy, position: sideways ? "right" : "top", ...t.label, ...(colors && { color: colors.text }), formatter: (p: { value: number }) => shortNumber(p.value) },
        data: xs.map((x) => {
          const y = byX.get(x) ?? null;
          if (y === null) return null;
          const lit = !on.length || strong(x) || on.includes(s.name);
          const lined = doubted(x) || picked.includes(namesOf(s, x));
          return { value: y, ...(y < 0 && !stacked && { label: { position: sideways ? "left" : "bottom" } }), itemStyle: { opacity: lit ? 1 : 0.25, ...(!stacked && { borderRadius: tipOf(y, sideways), ...(color && { color: glow(color, towards(y, sideways), 0.55) }) }), ...(lined && { borderColor: colors?.text, borderWidth: 2, borderType: doubted(x) ? "dashed" : "solid" }) } };
        }),
      };
      const alone = look === "lines" && spec.series.length === 1 && color;   // the light under a single line
      return {
        ...(look !== "lines" && { areaStyle: { opacity: quiet ? 0.06 : stacked ? 0.4 : 0.18, color } }), ...(stacked && { stack: "all" }),
        ...(alone && { areaStyle: { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: see(color, 0.16) }, { offset: 1, color: see(color, 0) }] } } }),
        animationDelay: inTurn(i * 3),
        type: "line", id: spec.series.length > 1 ? ids[i] : "one", name: s.name, symbol: "circle", symbolSize: 7, showSymbol: xs.length <= 24 || on.length > 0 || doubtful.length > 0,
        lineStyle: { width: i === 0 ? 2.5 : 2, opacity: quiet ? 0.25 : 1, ...(colors && { color: extra >= 0 ? colors.muted : colors.palette[i], type: extra >= 0 ? DASHES[extra % DASHES.length] : "solid" }) },
        itemStyle: { borderColor: colors?.page, borderWidth: 1.5, opacity: quiet ? 0.25 : 1, ...(colors && { color: extra >= 0 ? colors.muted : colors.palette[i] }) },
        endLabel: { show: atEnds, formatter: "{a}", distance: 10, ...t.label, fontSize: 14, ...(colors && { color: colors.text }) },
        label: { show: valued, position: "top", ...t.label,
          ...(colors && { color: colors.text, textBorderColor: colors.page, textBorderWidth: 4 }), formatter: (p: { value: number }) => shortNumber(p.value) },
        data: xs.map((x) => {
          const y = byX.get(x) ?? null;
          if (y === null || !colors || (!on.length && !doubtful.length)) return y;
          if (doubted(x)) return { value: y, symbolSize: 14, itemStyle: { color: colors.page, borderColor: colors.text, borderWidth: 2, borderType: "dashed", opacity: 1 } };
          return strong(x) ? { value: y, symbolSize: 15, itemStyle: { borderColor: colors.text, borderWidth: 2, opacity: 1 } } : { value: y, symbolSize: xs.length <= 24 ? 8 : 0 };
        }),
      };
    }),
  };
}
