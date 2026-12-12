import { useEffect, useRef } from "react";
import { CHART_COLORS, useTheme } from "../theme.ts";
import * as echarts from "echarts/core";
import { BarChart } from "echarts/charts";
import { GridComponent, TooltipComponent, TitleComponent, AriaComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import type { BarChart as Spec } from "../visual-spec.gen.ts";
import { toOption } from "./bar-chart-option.ts";

echarts.use([BarChart, GridComponent, TooltipComponent, TitleComponent, AriaComponent, SVGRenderer]);

export default function BarChartView({ spec }: { spec: Spec }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  useEffect(() => {
    chart.current = echarts.init(el.current!, undefined, { renderer: "svg" });
    const ro = new ResizeObserver(() => chart.current?.resize());
    ro.observe(el.current!);
    return () => { ro.disconnect(); chart.current?.dispose(); };
  }, []);
  const theme = useTheme();
  useEffect(() => { chart.current?.setOption(toOption(spec, CHART_COLORS[theme]), { notMerge: false }); }, [spec, theme]);
  return <div ref={el} className="chart" />;
}
