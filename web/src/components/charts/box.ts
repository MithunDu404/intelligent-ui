import { use } from "echarts/core";
import { BoxplotChart } from "echarts/charts";
import { GridComponent } from "echarts/components";
import type { BoxPlot as Spec } from "../../visual-spec.gen.ts";
import { fitsValues, themed } from "../chart-theme.ts";
import { outline, strong, type Drawing } from "./drawing.ts";

use([BoxplotChart, GridComponent]);

/** The boxes lie on their side, so long names fit. */
const box: Drawing<Spec> = {
  option(spec, look) {
    const { c, parts, width } = look;
    const t = themed(c, spec.unit);
    return {
      grid: { left: 0, right: 12, top: 4, bottom: 0, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
      xAxis: { type: "value", ...t.value, scale: fitsValues(spec.groups.flatMap((g) => [g.min, g.max])), min: look.scale?.[0] ?? null, max: look.scale?.[1] ?? null },
      yAxis: { type: "category", inverse: true, data: spec.groups.map((g) => g.label), ...t.category, axisLabel: { ...t.label, color: c.text, width: Math.max(80, width * 0.3), overflow: "break" } },
      series: [{
        type: "boxplot", id: "one", layout: "vertical", boxWidth: [12, 26], emphasis: { disabled: true },
        data: spec.groups.map((g, i) => ({
          value: [g.min, g.q1, g.median, g.q3, g.max], part: parts[i].name,
          itemStyle: { color: strong(look, parts[i].name, true) ? c.soft : c.page, borderColor: c.text, borderWidth: 1.5, ...outline(look, parts[i].name) },
        })),
      }],
    };
  },
  near: (_spec, chart, x, y) => (chart.containPixel({ gridIndex: 0 }, [x, y]) ? chart.convertFromPixel({ gridIndex: 0 }, [x, y])[1] : undefined),
  height: (spec) => Math.max(180, spec.groups.length * 56 + 30),
};
export default box;
