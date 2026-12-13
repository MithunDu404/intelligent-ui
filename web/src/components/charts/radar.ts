import { use } from "echarts/core";
import { RadarChart } from "echarts/charts";
import { LegendComponent, RadarComponent } from "echarts/components";
import { CannotDraw } from "../../kinds.ts";
import { formatNumber, uniqueNames } from "../../spec-text.ts";
import type { RadarChart as Spec } from "../../visual-spec.gen.ts";
import { label, quiet, strong, type Drawing } from "./drawing.ts";

use([RadarChart, RadarComponent, LegendComponent]);

const radar: Drawing<Spec> = {
  option(spec, look) {
    const { c, width, picked, marked } = look;
    if (spec.axes.length < 3 && look.done) throw new CannotDraw("a radar chart needs three or more qualities");
    const names = uniqueNames(spec.rows.map((r) => r.label));
    const one = spec.rows.length === 1 ? spec.rows[0] : undefined;
    const chosen = names.some((n) => picked.includes(n) || marked.includes(n));
    const scored = (j: number) => { const v = one?.values[j]; return v === null || v === undefined ? "" : `\n${formatNumber(v)} of ${formatNumber(spec.axes[j].max)}`; };
    return {
      legend: { show: !one, bottom: 0, left: "center", itemWidth: 26, itemGap: 20, data: names, textStyle: { ...quiet(c), fontSize: 14 } },
      radar: {
        radius: width < 520 ? "56%" : "72%", center: ["50%", one ? "52%" : "47%"], splitNumber: 4, splitArea: { show: false },
        indicator: spec.axes.map((a, j) => ({ name: `${a.label}${scored(j)}`, max: a.max, min: 0 })),
        axisName: { ...label(c), lineHeight: 18 }, axisLine: { lineStyle: { color: c.grid } }, splitLine: { lineStyle: { color: c.grid } },
      },
      series: [{
        type: "radar", id: "one", symbolSize: 7, emphasis: { disabled: true },
        data: spec.axes.length < 3 ? [] : spec.rows.map((r, i) => {
          const color = c.palette[i] ?? c.muted;
          const opacity = chosen && !strong(look, names[i]) ? 0.25 : 1;
          return { name: names[i], part: names[i], value: spec.axes.map((_, j) => r.values[j] ?? 0), itemStyle: { color, opacity }, lineStyle: { color, width: 2.5, opacity }, areaStyle: { color, opacity: 0.14 * opacity } };
        }),
      }],
    };
  },
  height: (_spec, width) => (width < 520 ? 340 : 420),
};
export default radar;
