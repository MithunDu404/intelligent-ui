import { CHART_COLORS, useTheme } from "../theme.ts";
import * as echarts from "echarts/core";
import { BarChart } from "echarts/charts";
import { GridComponent, TooltipComponent, AriaComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import { partsOf } from "../edit-spec.ts";
import { usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import type { BarChart as Spec } from "../visual-spec.gen.ts";
import { isSideways, toOption } from "./bar-chart-option.ts";
import { useChart } from "./use-chart.ts";

echarts.use([BarChart, GridComponent, TooltipComponent, AriaComponent, SVGRenderer]);

export default function BarChartView({ spec, streaming }: { spec: Spec; streaming: boolean }) {
  const theme = useTheme();
  const { picked, marked, scale, toggle, doubtful } = usePicking();
  const parts = partsOf(spec);
  const { el, width } = useChart(
    (w) => toOption(spec, CHART_COLORS[theme], { sideways: isSideways(spec, w), width: w, done: !streaming, picked, marked, scale, doubtful }),
    [spec, theme, streaming, picked, marked, scale, doubtful],
    (chart, x, y, shift) => {
      const at = chart.convertFromPixel({ gridIndex: 0 }, [x, y]);
      const bar = parts[Math.round(at[isSideways(spec, chart.getWidth()) ? 1 : 0])];
      if (bar) toggle?.(bar.name, shift);
    });
  const height = isSideways(spec, width) ? Math.max(200, spec.bars.length * 46 + 30) : undefined;
  return <>
    <div ref={el} className={toggle ? "chart can-pick" : "chart"} style={{ height }} />
    {!streaming && <PickList parts={parts} label={spec.title} spec={spec} />}
  </>;
}
