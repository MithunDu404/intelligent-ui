import * as echarts from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import { AriaComponent, GridComponent, LegendComponent, TooltipComponent } from "echarts/components";
import { UniversalTransition } from "echarts/features";
import { SVGRenderer } from "echarts/renderers";
import { partsOf, xsOf } from "../edit-spec.ts";
import { usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import { CHART_COLORS, useTheme } from "../theme.ts";
import type { BarChart as Bars, LineChart as Lines } from "../visual-spec.gen.ts";
import { isSideways, toOption } from "./bar-chart-option.ts";
import { isBars, toLineOption } from "./line-chart-option.ts";
import { pressed } from "./line-press.ts";
import { useChart } from "./use-chart.ts";

echarts.use([BarChart, LineChart, GridComponent, TooltipComponent, LegendComponent, AriaComponent, UniversalTransition, SVGRenderer]);

const BELOW_AXIS = 30;   // px: the labels along the bottom, above the legend

/** Bars and lines are one chart, so one can turn into the other. */
export default function ChartView({ spec, streaming }: { spec: Bars | Lines; streaming: boolean }) {
  const theme = useTheme();
  const { picked, marked, scale, toggle, doubtful } = usePicking();
  const parts = partsOf(spec);
  const bars = spec.component === "bar_chart" ? spec : null;
  const { el, width } = useChart(spec,
    (w) => (spec.component === "bar_chart"
      ? toOption(spec, CHART_COLORS[theme], { sideways: isSideways(spec, w), width: w, done: !streaming, picked, marked, scale, doubtful })
      : toLineOption(spec, CHART_COLORS[theme], { width: w, picked, marked, scale, doubtful })),
    [theme, streaming, picked, marked, scale, doubtful],
    (chart, x, y, shift, hit) => {
      const at = chart.convertFromPixel({ gridIndex: 0 }, [x, y]);
      if (spec.component === "bar_chart") {
        const bar = parts[Math.round(at[isSideways(spec, chart.getWidth()) ? 1 : 0])];
        if (bar) toggle?.(bar.name, shift);
        return;
      }
      const onLegend = spec.series.length > 1 && y > chart.getHeight() - BELOW_AXIS && !chart.containPixel({ gridIndex: 0 }, [x, y]);
      if (!spec.series.length || onLegend) return;
      if (isBars(spec)) {   // a press on a bar is below; anywhere else in its column takes the column
        const column = hit ? undefined : xsOf(spec)[Math.round(at[0])];
        if (column !== undefined) toggle?.(column, shift);
        return;
      }
      const name = pressed(spec, (p) => chart.convertToPixel({ gridIndex: 0 }, p), at[0], x, y);
      if (name !== undefined) toggle?.(name, shift);
    },
    (_shape, shift, { seriesName, dataIndex }) => {
      if (spec.component === "line_chart" && isBars(spec)) toggle?.(spec.series.length > 1 ? `${seriesName}, ${xsOf(spec)[dataIndex]}` : xsOf(spec)[dataIndex], shift);
    });
  const height = bars && isSideways(bars, width) ? Math.max(200, bars.bars.length * 46 + 30) : undefined;
  return <>
    <div ref={el} className={toggle ? "chart can-pick" : "chart"} style={{ height }} />
    {!streaming && <PickList parts={parts} label={spec.title} spec={spec} />}
  </>;
}
