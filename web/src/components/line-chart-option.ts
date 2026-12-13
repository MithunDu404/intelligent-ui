import type { EChartsCoreOption } from "echarts/core";
import type { LineChart as Spec } from "../visual-spec.gen.ts";
import type { ChartColors } from "../theme.ts";
import { readableLabels, shortNumber, uniqueNames } from "../spec-text.ts";
import type { Layout } from "./bar-chart-option.ts";
import { fitsValues, themed } from "./chart-theme.ts";

const DASHES = ["solid", "dashed", "dotted"];

export const fitsData = (spec: Spec) => fitsValues(spec.series.flatMap((s) => s.points.map((p) => p.y)));
export const isBars = (spec: Spec) => spec.look === "bars" || spec.look === "stacked_bars";

/** Lines are named at their ends when there is room and the ends sit apart; otherwise a legend names them. */
export function namedAtEnds(spec: Spec, width: number): boolean {
  if (spec.series.length < 2 || spec.series.length > 4 || width < 560) return false;
  const values = spec.series.flatMap((s) => s.points.map((p) => p.y));
  const range = Math.max(...values) - Math.min(...values) || 1;
  const ends = spec.series.map((s) => s.points.at(-1)?.y ?? 0).sort((a, b) => a - b);
  return ends.every((e, i) => i === 0 || (e - ends[i - 1]) / range > 0.07);
}

export function toLineOption(spec: Spec, colors?: ChartColors, { width = 0, picked = [], marked = [], doubtful = [], scale }: Omit<Layout, "sideways" | "done"> = {}): EChartsCoreOption {
  const t = themed(colors, spec.unit);
  // One shared x axis: every x value that appears in any series, in first-seen order.
  const xs: string[] = [];
  for (const s of spec.series) for (const p of s.points) if (!xs.includes(p.x)) xs.push(p.x);
  const look = spec.look ?? "lines";
  const bars = isBars(spec);
  const stacked = look.startsWith("stacked");
  const atEnds = look === "lines" && namedAtEnds(spec, width);
  const legend = spec.series.length > 1 && !atEnds;
  const valued = spec.series.length === 1 && xs.length <= 12;
  const roomy = bars && !stacked && width / Math.max(1, xs.length * spec.series.length) > 40;   // for a number on each bar
  const ids = uniqueNames(spec.series.map((s) => s.name));
  const longest = Math.max(0, ...spec.series.map((s) => s.name.length));
  const on = picked.length ? picked : marked;
  const someLines = spec.series.length > 1 && spec.series.some((s) => on.includes(s.name));
  return {
    ...(colors && {
      color: t.color, textStyle: t.textStyle,
      grid: { left: 0, right: atEnds ? Math.min(180, longest * 8 + 16) : valued ? 0 : 14, top: 26, bottom: legend ? 40 : 0, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
    }),
    aria: { enabled: true },
    tooltip: { trigger: "axis", axisPointer: { lineStyle: { color: colors?.border, type: "solid" } }, ...t.tooltip },
    legend: { show: legend, bottom: 0, left: 0, itemWidth: 26, itemGap: 20, data: spec.series.map((s) => s.name), textStyle: { ...t.label, fontSize: 14 } },
    xAxis: { type: "category", boundaryGap: valued || bars, data: readableLabels(xs), ...t.category,
      ...(t.label && !valued && !bars && { axisLabel: { ...t.label, showMinLabel: true, showMaxLabel: true, alignMinLabel: "left", alignMaxLabel: "right", hideOverlap: true } }) },
    yAxis: { type: "value", ...t.value, min: scale?.[0] ?? null, max: scale?.[1] ?? null, ...(!scale && look === "lines" && fitsData(spec) && { scale: true, boundaryGap: ["12%", "12%"] }) },
    series: spec.series.map((s, i) => {
      const byX = new Map(s.points.map((p) => [p.x, p.y]));
      const extra = i - (colors?.palette.length ?? Infinity);
      const quiet = someLines && !on.includes(s.name);
      const doubted = (x: string) => doubtful.includes(spec.series.length > 1 ? `${s.name}, ${x}` : x);
      const strong = (x: string) => on.includes(x) || (spec.series.length > 1 && on.includes(`${s.name}, ${x}`));
      const color = extra >= 0 ? colors?.muted : colors?.palette[i];
      if (bars) return {
        type: "bar", id: ids[i], name: s.name, barMaxWidth: 56, barGap: "8%", barCategoryGap: stacked ? "40%" : "28%", ...(stacked && { stack: "all" }),
        itemStyle: { color, ...(stacked ? { borderColor: colors?.page, borderWidth: 1 } : { borderRadius: [3, 3, 0, 0] }) },
        label: { show: roomy, position: "top", ...t.label, ...(colors && { color: colors.text }), formatter: (p: { value: number }) => shortNumber(p.value) },
        data: xs.map((x) => {
          const y = byX.get(x) ?? null;
          if (y === null) return null;
          const lit = !on.length || strong(x) || on.includes(s.name);
          const lined = doubted(x) || picked.includes(`${s.name}, ${x}`);
          return { value: y, itemStyle: { opacity: lit ? 1 : 0.25, ...(lined && { borderColor: colors?.text, borderWidth: 2, borderType: doubted(x) ? "dashed" : "solid" }) } };
        }),
      };
      return {
        ...(look !== "lines" && { areaStyle: { opacity: quiet ? 0.06 : stacked ? 0.4 : 0.18, color } }), ...(stacked && { stack: "all" }),
        type: "line", id: spec.series.length > 1 ? ids[i] : "one", name: s.name, symbol: "circle", symbolSize: 8, showSymbol: xs.length <= 24 || on.length > 0 || doubtful.length > 0,
        lineStyle: { width: 2.5, opacity: quiet ? 0.25 : 1, ...(colors && { color: extra >= 0 ? colors.muted : colors.palette[i], type: extra >= 0 ? DASHES[extra % DASHES.length] : "solid" }) },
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
