import { useEffect, useRef } from "react";
import { CHART_COLORS, useTheme } from "../theme.ts";
import * as echarts from "echarts/core";
import { LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent, TitleComponent, LegendComponent, AriaComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import type { LineChart as Spec } from "../visual-spec.gen.ts";
import { toLineOption } from "./line-chart-option.ts";

echarts.use([LineChart, GridComponent, TooltipComponent, TitleComponent, LegendComponent, AriaComponent, SVGRenderer]);

export default function LineChartView({ spec }: { spec: Spec }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  useEffect(() => {
    chart.current = echarts.init(el.current!, undefined, { renderer: "svg" });
    const ro = new ResizeObserver(() => chart.current?.resize());
    ro.observe(el.current!);
    return () => { ro.disconnect(); chart.current?.dispose(); };
  }, []);
  const theme = useTheme();
  useEffect(() => { chart.current?.setOption(toLineOption(spec, CHART_COLORS[theme]), { notMerge: true }); }, [spec, theme]);
  return <div ref={el} className="chart" />;
}
