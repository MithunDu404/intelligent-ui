import type { EChartsCoreOption } from "echarts/core";
import type { BarChart as Spec } from "../visual-spec.gen.ts";
import type { ChartColors } from "../theme.ts";
import { themed } from "./chart-theme.ts";

export function toOption(spec: Spec, colors?: ChartColors): EChartsCoreOption {
  const t = themed(colors);
  return {
    ...(colors && { color: t.color, textStyle: t.textStyle, grid: t.grid }),
    aria: { enabled: true },                       // ECharts writes a text description for screen readers
    title: { text: spec.title, textStyle: { fontSize: 15, fontWeight: 600, color: colors?.text } },
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, ...t.tooltip },
    xAxis: { type: "category", data: spec.bars.map((b) => b.label), ...t.axis, splitLine: { show: false } },
    yAxis: { type: "value", name: spec.unit ?? undefined, ...t.axis },
    series: [{ type: "bar", data: spec.bars.map((b) => b.value), barMaxWidth: 48,
               itemStyle: { borderRadius: [6, 6, 0, 0] } }],
    animationDurationUpdate: 200,                  // smooth growth while patches stream in
  };
}
