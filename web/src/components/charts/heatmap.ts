import { use } from "echarts/core";
import { HeatmapChart } from "echarts/charts";
import { GridComponent, VisualMapComponent } from "echarts/components";
import { cellName } from "../../kinds.ts";
import { readableLabels, shortNumber, uniqueNames } from "../../spec-text.ts";
import type { Heatmap as Spec } from "../../visual-spec.gen.ts";
import { themed, tick } from "../chart-theme.ts";
import { anyChosen, label, mix, outline, quiet, readableOn, strong, type Drawing } from "./drawing.ts";

use([HeatmapChart, GridComponent, VisualMapComponent]);

const ROOM = 44;   // px a square needs to hold its number

const heatmap: Drawing<Spec> = {
  option(spec, look) {
    const { c, width } = look;
    const t = themed(c, spec.unit);
    const rows = uniqueNames(spec.rows.map((r) => r.label));
    const values = spec.rows.flatMap((r) => r.values.filter((v): v is number => v !== null));
    const [low, high] = values.length ? [Math.min(...values), Math.max(...values)] : [0, 1];
    const around = low < 0 && high > 0;   // zero is the middle, and below it has its own colour
    const reach = Math.max(Math.abs(low), Math.abs(high));
    const middle = mix(c.page, c.muted, 0.12);
    const ends = around ? [c.palette[1], middle, c.palette[0]] : [mix(c.page, c.palette[0], 0.1), c.palette[0]];
    const shade = (v: number) => (around ? mix(middle, c.palette[v < 0 ? 1 : 0], Math.abs(v) / reach) : mix(ends[0], ends[1], high > low ? (v - low) / (high - low) : 0.5));
    const longest = Math.max(...spec.rows.map((r) => r.label.length), 0);
    const numbers = (width - longest * 8) / Math.max(1, spec.columns.length) >= ROOM;
    const chosen = anyChosen(look);
    return {
      grid: { left: 0, right: 0, top: 4, bottom: numbers ? 0 : 46, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
      xAxis: { type: "category", data: readableLabels(spec.columns), ...t.category, axisLine: { show: false } },
      yAxis: { type: "category", data: spec.rows.map((r) => r.label), inverse: true, ...t.category, axisLine: { show: false }, axisLabel: { ...t.label, color: c.text, width: Math.min(160, width * 0.3), overflow: "truncate" } },
      visualMap: {
        show: !numbers, type: "continuous", seriesIndex: [], min: around ? -reach : low, max: around ? reach : high, orient: "horizontal", left: 0, bottom: 0, itemWidth: 10, itemHeight: 140,
        text: [tick(around ? reach : high), tick(around ? -reach : low)], textStyle: quiet(c), inRange: { color: ends },
      },
      series: [{
        type: "heatmap", id: "one", emphasis: { disabled: true },
        data: spec.rows.flatMap((r, i) => spec.columns.flatMap((col, j) => {
          const v = r.values[j];
          if (v === null || v === undefined) return [];
          const part = cellName(rows[i], col);
          const back = shade(v);
          const on = !chosen || strong(look, part) || strong(look, rows[i]) || strong(look, col);
          return [{
            value: [j, i, v], part, itemStyle: { color: back, opacity: on ? 1 : 0.3, borderColor: c.page, borderWidth: 2, borderRadius: 3, ...outline(look, part) },
            label: { ...label(c), show: numbers, fontWeight: 600, color: readableOn(back, c.text, c.page), opacity: on ? 1 : 0.5, formatter: () => shortNumber(v) },
          }];
        })),
      }],
    };
  },
  height: (spec, width) => Math.min(760, Math.max(140, spec.rows.length * (width < 520 ? 36 : 44) + 36)),
};
export default heatmap;
