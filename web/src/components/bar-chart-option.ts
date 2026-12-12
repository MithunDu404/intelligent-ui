import type { EChartsCoreOption } from "echarts/core";
import type { BarChart as Spec } from "../visual-spec.gen.ts";

export function toOption(spec: Spec): EChartsCoreOption {
  return {
    aria: { enabled: true },                       // ECharts writes a text description for screen readers
    title: { text: spec.title },
    tooltip: { trigger: "axis" },
    xAxis: { type: "category", data: spec.bars.map((b) => b.label) },
    yAxis: { type: "value", name: spec.unit ?? undefined },
    series: [{ type: "bar", data: spec.bars.map((b) => b.value) }],
    animationDurationUpdate: 200,                  // smooth growth while patches stream in
  };
}
