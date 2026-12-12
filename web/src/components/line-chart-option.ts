import type { EChartsCoreOption } from "echarts/core";
import type { LineChart as Spec } from "../visual-spec.gen.ts";
import type { ChartColors } from "../theme.ts";
import { themed } from "./chart-theme.ts";

export function toLineOption(spec: Spec, colors?: ChartColors): EChartsCoreOption {
  const t = themed(colors);
  // One shared x axis: every x value that appears in any series, in first-seen order.
  const xs: string[] = [];
  for (const s of spec.series) for (const p of s.points) if (!xs.includes(p.x)) xs.push(p.x);
  return {
    ...(colors && { color: t.color, textStyle: t.textStyle, grid: { ...t.grid, bottom: 36 } }),
    aria: { enabled: true },
    title: { text: spec.title, textStyle: { fontSize: 15, fontWeight: 600, color: colors?.text } },
    tooltip: { trigger: "axis", ...t.tooltip },
    legend: { bottom: 0, icon: "roundRect", data: spec.series.map((s) => s.name), textStyle: { color: colors?.muted } },
    xAxis: { type: "category", boundaryGap: false, data: xs, ...t.axis, splitLine: { show: false } },
    yAxis: { type: "value", name: spec.unit ?? undefined, ...t.axis },
    series: spec.series.map((s) => {
      const byX = new Map(s.points.map((p) => [p.x, p.y]));
      return { type: "line", name: s.name, smooth: true, symbolSize: 7, lineStyle: { width: 2.5 },
               areaStyle: spec.series.length === 1 ? { opacity: 0.12 } : undefined,
               data: xs.map((x) => byX.get(x) ?? null) };
    }),
    animationDurationUpdate: 200,
  };
}
