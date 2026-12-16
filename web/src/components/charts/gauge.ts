import { use } from "echarts/core";
import { GaugeChart } from "echarts/charts";
import { formatNumber, withUnit } from "../../spec-text.ts";
import type { Gauge as Spec } from "../../visual-spec.gen.ts";
import { see } from "../chart-theme.ts";
import { label, quiet, type Drawing } from "./drawing.ts";

use([GaugeChart]);

const THICK = 12;
const HEIGHT = 270;

const gauge: Drawing<Spec> = {
  option(spec, { c, width, height }) {
    const radius = Math.min(width / 2 - 4, (height || HEIGHT) * 0.7);
    const told = withUnit(spec.value, spec.unit);
    const beyond = spec.value < spec.min || spec.value > spec.max;
    return {
      series: [{
        type: "gauge", id: "one", startAngle: 180, endAngle: 0, min: spec.min, max: spec.max, splitNumber: 1, radius, center: ["50%", "84%"],
        progress: { show: true, width: THICK, itemStyle: { color: { type: "linear", x: 0, y: 0, x2: 1, y2: 0, colorStops: [{ offset: 0, color: see(c.palette[0], 0.35) }, { offset: 1, color: c.palette[0] }] } } },
        axisLine: { lineStyle: { width: THICK, color: [[1, c.grid]] } }, axisTick: { show: true, splitNumber: 40, distance: -THICK - 9, length: 4, lineStyle: { color: c.border, opacity: 0.5, width: 1.5, cap: "round" } }, splitLine: { show: false }, pointer: { show: false }, anchor: { show: false },
        axisLabel: { ...quiet(c), distance: -THICK / 2 - 8, formatter: (v: number) => `\n\n\n${formatNumber(v)}` },
        detail: { offsetCenter: [0, "-20%"], ...label(c), fontSize: Math.max(18, Math.min(44, (2 * (radius - THICK) - 24) / (told.length * 0.6))), fontWeight: 600, formatter: () => told },
        title: { offsetCenter: [0, "0%"], ...quiet(c), fontSize: 14 },
        data: [{ value: spec.value, name: beyond ? `outside ${formatNumber(spec.min)} to ${formatNumber(spec.max)}` : `of ${withUnit(spec.max, spec.unit)}` }],
      }],
    };
  },
  height: () => HEIGHT,
};
export default gauge;
