import { use } from "echarts/core";
import { ScatterChart } from "echarts/charts";
import { GridComponent, LegendComponent } from "echarts/components";
import { LabelLayout } from "echarts/features";
import type { ScatterChart as Spec } from "../../visual-spec.gen.ts";
import { moreLegend, themed } from "../chart-theme.ts";
import { anyChosen, label, outline, quiet, strong, type Drawing } from "./drawing.ts";

use([ScatterChart, GridComponent, LegendComponent, LabelLayout]);

const MOST_NAMED = 24;
const REACH = 24;   // px

const scatter: Drawing<Spec> = {
  option(spec, look) {
    const { c, parts } = look;
    const t = themed(c);
    const own = [...new Set(spec.points.flatMap((p) => p.group ?? []))];
    const groups: (string | null)[] = spec.points.some((p) => p.group === null) ? [...own, null] : own;   // those in no group come last
    const many = groups.length > 1;
    const biggest = Math.max(...spec.points.map((p) => p.size ?? 0), 0);
    const size = (v: number | null) => (biggest && v !== null ? 10 + 34 * Math.sqrt(Math.max(0, v) / biggest) : 12);
    const chosen = anyChosen(look);
    const named = spec.points.length <= MOST_NAMED;
    const longest = Math.min(14, Math.max(...spec.points.map((p) => p.label?.length ?? 0), 0));   // a name at the right edge needs room
    const order = spec.points.map((_, i) => i).sort((a, b) => (spec.points[b].size ?? 0) - (spec.points[a].size ?? 0));   // small ones on top
    const name = { ...quiet(c), color: c.text };
    return {
      grid: { left: 4, right: named ? 12 + longest * 7 : 12, top: 34, bottom: many ? 62 + moreLegend(own, look.width, 12) : 30, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
      legend: { show: many, bottom: 0, left: 0, itemWidth: 12, itemHeight: 12, itemGap: 20, icon: "circle", data: own, textStyle: { ...quiet(c), fontSize: 14 } },
      xAxis: { type: "value", name: spec.x_label, nameLocation: "middle", nameGap: 30, scale: true, min: look.scale?.[0] ?? null, max: look.scale?.[1] ?? null, ...t.value, boundaryGap: ["5%", "5%"], nameTextStyle: name, axisLine: { show: true, lineStyle: { color: c.border, width: 1 } }, splitLine: { show: false } },
      yAxis: { type: "value", name: spec.y_label, nameLocation: "end", nameGap: 14, scale: true, min: look.scale?.[2] ?? null, max: look.scale?.[3] ?? null, ...t.value, boundaryGap: ["6%", "6%"], nameTextStyle: { ...name, align: "left" } },
      series: groups.map((g, k) => ({
        type: "scatter", id: g === null ? "one" : `group ${g}`, name: g ?? "", emphasis: { scale: 1.1 }, labelLayout: { hideOverlap: true }, itemStyle: { color: (g === null && many ? undefined : c.palette[k]) ?? c.muted },
        label: { ...label(c), textBorderColor: c.page, textBorderWidth: 3, show: named, position: "right", distance: 6, formatter: (p: { data: { told: string } }) => p.data.told },
        data: order.flatMap((i) => {
          const p = spec.points[i];
          if (p.group !== g) return [];
          const on = strong(look, parts[i].name);
          return [{
            name: parts[i].name, part: parts[i].name, told: p.label ?? "", value: [p.x, p.y], symbolSize: size(p.size),
            itemStyle: { opacity: chosen ? (on ? 1 : 0.28) : biggest ? 0.72 : 0.9, ...outline(look, parts[i].name) }, ...(on && { label: { show: true } }),
          }];
        }),
      })),
    };
  },
  near(spec, chart, x, y) {
    const away = spec.points.map((p) => { const [px, py] = chart.convertToPixel({ gridIndex: 0 }, [p.x, p.y]); return Math.hypot(px - x, py - y); });
    const best = away.indexOf(Math.min(...away));
    return away[best] <= REACH ? best : undefined;
  },
  height: (spec, width) => (width < 520 ? 340 : 420) + moreLegend([...new Set(spec.points.flatMap((p) => p.group ?? []))], width, 12),
};
export default scatter;
