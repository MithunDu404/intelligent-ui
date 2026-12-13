import { use } from "echarts/core";
import { GaugeChart } from "echarts/charts";
import { CannotDraw } from "../../kinds.ts";
import { formatNumber, withUnit } from "../../spec-text.ts";
import type { Gauge as Spec } from "../../visual-spec.gen.ts";
import { label, quiet, type Drawing } from "./drawing.ts";

use([GaugeChart]);

const THICK = 20;
const HEIGHT = 270;

const gauge: Drawing<Spec> = {
  option(spec, { c, width }) {
    if (spec.max <= spec.min) throw new CannotDraw("the highest value must be above the lowest");
    const beyond = spec.value < spec.min || spec.value > spec.max;
    return {
      series: [{
        type: "gauge", id: "one", startAngle: 180, endAngle: 0, min: spec.min, max: spec.max, splitNumber: 1, radius: Math.min(width / 2 - 4, HEIGHT * 0.7), center: ["50%", "84%"],
        progress: { show: true, width: THICK, itemStyle: { color: c.palette[0] } },
        axisLine: { lineStyle: { width: THICK, color: [[1, c.grid]] } }, axisTick: { show: false }, splitLine: { show: false }, pointer: { show: false }, anchor: { show: false },
        axisLabel: { ...quiet(c), distance: -THICK / 2 - 8, formatter: (v: number) => `\n\n\n${formatNumber(v)}` },
        detail: { offsetCenter: [0, "-20%"], ...label(c), fontSize: 44, fontWeight: 600, formatter: () => withUnit(spec.value, spec.unit) },
        title: { offsetCenter: [0, "0%"], ...quiet(c), fontSize: 14 },
        data: [{ value: spec.value, name: beyond ? `outside ${formatNumber(spec.min)} to ${formatNumber(spec.max)}` : `of ${withUnit(spec.max, spec.unit)}` }],
      }],
    };
  },
  height: () => HEIGHT,
};
export default gauge;
