import { CHART_COLORS, useTheme } from "../theme.ts";
import * as echarts from "echarts/core";
import { LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent, LegendComponent, AriaComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import { partsOf } from "../edit-spec.ts";
import { usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import type { LineChart as Spec } from "../visual-spec.gen.ts";
import { toLineOption } from "./line-chart-option.ts";
import { pressed } from "./line-press.ts";
import { useChart } from "./use-chart.ts";

echarts.use([LineChart, GridComponent, TooltipComponent, LegendComponent, AriaComponent, SVGRenderer]);

const BELOW_AXIS = 30;   // px: the labels along the bottom, above the legend

export default function LineChartView({ spec, streaming }: { spec: Spec; streaming: boolean }) {
  const theme = useTheme();
  const { picked, marked, scale, toggle, doubtful } = usePicking();
  const { el } = useChart((width) => toLineOption(spec, CHART_COLORS[theme], { width, picked, marked, scale, doubtful }), [spec, theme, picked, marked, scale, doubtful],
    (chart, x, y, shift) => {
      const onLegend = spec.series.length > 1 && y > chart.getHeight() - BELOW_AXIS && !chart.containPixel({ gridIndex: 0 }, [x, y]);
      if (!spec.series.length || onLegend) return;
      const name = pressed(spec, (p) => chart.convertToPixel({ gridIndex: 0 }, p), chart.convertFromPixel({ gridIndex: 0 }, [x, y])[0], x, y);
      if (name !== undefined) toggle?.(name, shift);
    });
  return <>
    <div ref={el} className={toggle ? "chart can-pick" : "chart"} />
    {!streaming && <PickList parts={partsOf(spec)} label={spec.title} spec={spec} />}
  </>;
}
