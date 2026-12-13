import { FONT, type ChartColors } from "../theme.ts";
import { formatNumber, withUnit } from "../spec-text.ts";

const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
export const tick = (n: number) => (Math.abs(n) >= 10000 ? compact.format(n) : formatNumber(n));

/** Small changes far from zero, such as a temperature, need an axis that fits them. */
export function fitsValues(values: number[]): boolean {
  const [least, most] = [Math.min(...values), Math.max(...values)];
  return values.length > 1 && most > least && least > 0 && (most - least) / most < 0.4;
}

/** Shared ECharts look: font, axes and tooltip in the app's colours. */
export function themed(c: ChartColors | undefined, unit: string | null = null) {
  if (!c) return {};
  const label = { color: c.muted, fontSize: 13, fontWeight: 500, fontFamily: FONT };
  return {
    color: c.palette,
    textStyle: { fontFamily: FONT, color: c.text },
    tooltip: {
      backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: 6, padding: [8, 12],
      extraCssText: "box-shadow:none", textStyle: { color: c.text, fontSize: 14, fontFamily: FONT }, valueFormatter: (v: unknown) => (typeof v === "number" ? withUnit(v, unit) : ""),
    },
    label,
    /** The line the visual stands on. */
    category: { axisLine: { show: true, lineStyle: { color: c.text, width: 1.5 } }, axisTick: { show: false }, axisLabel: label, splitLine: { show: false } },
    value: { axisLine: { show: false }, axisTick: { show: false }, axisLabel: { ...label, formatter: tick }, splitLine: { lineStyle: { color: c.grid, width: 1 } } },
  };
}
