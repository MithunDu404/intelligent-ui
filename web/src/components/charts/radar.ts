import { use } from "echarts/core";
import { RadarChart } from "echarts/charts";
import { LegendComponent, RadarComponent } from "echarts/components";
import { moreLegend } from "../chart-theme.ts";
import { sidesOf } from "../../kinds.ts";
import { formatNumber } from "../../spec-text.ts";
import type { RadarChart as Spec } from "../../visual-spec.gen.ts";
import { folded, label, quiet, strong, type Drawing } from "./drawing.ts";

use([RadarChart, RadarComponent, LegendComponent]);

const radar: Drawing<Spec> = {
  option(spec, look) {
    const { c, width, picked, marked } = look;
    const [names] = sidesOf(spec);
    const one = spec.rows.length === 1 ? spec.rows[0] : undefined;
    const chosen = names.some((n) => picked.includes(n) || marked.includes(n));
    const scored = (j: number) => { const v = one?.values[j]; return v === null || v === undefined ? "" : `\n${formatNumber(v)} of ${formatNumber(spec.axes[j].max)}`; };
    return {
      legend: { show: !one, bottom: 0, left: "center", icon: "circle", itemWidth: 10, itemHeight: 10, itemGap: 20, data: names, textStyle: { ...quiet(c), fontSize: 14 } },
      radar: {
        radius: width < 520 ? (one || !look.height ? "56%" : Math.min(width, look.height - moreLegend(names, width, 26)) * 0.28) : "72%", center: ["50%", one ? "52%" : look.height ? (look.height - moreLegend(names, width, 26)) * 0.47 : "47%"], splitNumber: 4, splitArea: { show: false },
        indicator: spec.axes.map((a, j) => ({ name: `${width < 520 ? folded(a.label) : a.label}${scored(j)}`, max: a.max, min: 0 })),
        axisName: { ...label(c), lineHeight: 18 }, axisLine: { lineStyle: { color: c.border, opacity: 0.35 } }, splitLine: { lineStyle: { color: c.border, opacity: 0.45, width: 1.5, type: [1.5, 6], cap: "round" } },
      },
      series: [{
        type: "radar", id: "one", symbolSize: 7, emphasis: { disabled: true },
        data: spec.axes.length < 3 ? [] : spec.rows.map((r, i) => {
          const color = c.palette[i] ?? c.muted;
          const opacity = chosen && !strong(look, names[i]) ? 0.25 : 1;
          return { name: names[i], part: names[i], about: [names[i], ...spec.axes.flatMap((a, j) => (r.values[j] === null || r.values[j] === undefined ? [] : [`${a.label}: ${formatNumber(r.values[j]!)} of ${formatNumber(a.max)}`]))], value: spec.axes.map((_, j) => r.values[j] ?? 0), itemStyle: { color, opacity }, lineStyle: { color, width: 2.5, opacity }, areaStyle: { color, opacity: 0.14 * opacity } };
        }),
      }],
    };
  },
  height: (spec, width) => (width < 520 ? 340 : 420) + (spec.rows.length > 1 ? moreLegend(spec.rows.map((r) => r.label), width, 26) : 0),
};
export default radar;
