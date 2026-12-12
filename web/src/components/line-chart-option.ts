import type { EChartsCoreOption } from "echarts/core";
import type { LineChart as Spec } from "../visual-spec.gen.ts";

export function toLineOption(spec: Spec): EChartsCoreOption {
  // One shared x axis: every x value that appears in any series, in first-seen order.
  const xs: string[] = [];
  for (const s of spec.series) for (const p of s.points) if (!xs.includes(p.x)) xs.push(p.x);
  return {
    aria: { enabled: true },
    title: { text: spec.title },
    tooltip: { trigger: "axis" },
    legend: { bottom: 0, data: spec.series.map((s) => s.name) },
    xAxis: { type: "category", data: xs },
    yAxis: { type: "value", name: spec.unit ?? undefined },
    series: spec.series.map((s) => {
      const byX = new Map(s.points.map((p) => [p.x, p.y]));
      return { type: "line", name: s.name, smooth: true, data: xs.map((x) => byX.get(x) ?? null) };
    }),
    animationDurationUpdate: 200,
  };
}
