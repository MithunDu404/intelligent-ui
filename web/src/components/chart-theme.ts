import type { ChartColors } from "../theme.ts";

/** Shared ECharts look: palette, fonts, axes and tooltip in the app's colours. */
export function themed(c: ChartColors | undefined) {
  if (!c) return {};
  const axis = {
    axisLine: { lineStyle: { color: c.axis } },
    axisTick: { show: false },
    axisLabel: { color: c.muted, fontSize: 12 },
    splitLine: { lineStyle: { color: c.grid } },
    nameTextStyle: { color: c.muted },
  };
  return {
    color: c.palette,
    textStyle: { fontFamily: "inherit", color: c.text },
    grid: { left: 8, right: 16, top: 56, bottom: 8, containLabel: true },
    tooltip: { backgroundColor: c.tooltipBg, borderColor: c.axis, textStyle: { color: c.text } },
    axis,
  };
}
