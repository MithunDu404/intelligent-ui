import * as echarts from "echarts";
import type { BarChart } from "./visual-spec.gen.ts";
import { toOption } from "./components/bar-chart-option.ts";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Server-side SVG for link previews, email and PDF. ECharts' aria option labels the
 *  browser container, not the SSR string, so we add role and label ourselves. */
export function barChartSVG(spec: BarChart, width = 600, height = 320): string {
  const chart = echarts.init(null, null, { renderer: "svg", ssr: true, width, height });
  try {
    chart.setOption({ ...toOption(spec), title: { text: spec.title }, animation: false });
    const label = `${spec.title}: ` + spec.bars.map((b) => `${b.label} ${b.value}${spec.unit ? " " + spec.unit : ""}`).join(", ");
    return chart.renderToSVGString().replace("<svg ", `<svg role="img" aria-label="${esc(label)}" `);
  } finally {
    chart.dispose();   // without this the process keeps a timer alive
  }
}
