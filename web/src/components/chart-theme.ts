import { FONT, type ChartColors } from "../theme.ts";
import { formatNumber, withUnit } from "../spec-text.ts";

const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
export const tick = (n: number) => (Math.abs(n) >= 10000 ? compact.format(n) : formatNumber(n));

/** Small changes far from zero, such as a temperature, need an axis that fits them. */
export function fitsValues(values: number[]): boolean {
  const [least, most] = [Math.min(...values), Math.max(...values)];
  return values.length > 1 && most > least && least > 0 && (most - least) / most < 0.4;
}

const LEGEND_ROW = 34;   // px
/** How much further up the chart ends when its legend takes more than one row. */
export function moreLegend(names: string[], width: number, mark: number): number {
  let [rows, filled] = [0, 0];
  for (const name of names) {
    const room = mark + 5 + name.length * 7.2;
    if (filled && filled + room > width) { rows++; filled = 0; }
    filled += room + 20;
  }
  return width ? rows * LEGEND_ROW : 0;
}

/** A colour with the sheet showing through it. ECharts takes rgba; `mix` needs the hex. */
export const see = (hex: string, alpha: number) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")},${alpha})`;

/** A mark lit at its far end, where its value is, and fading into the sheet towards zero (docs/look.md, Stardust). */
export function lit(color: string, toward: "up" | "down" | "left" | "right", fade = 0.6) {
  const [x, y, x2, y2] = { up: [0, 0, 0, 1], down: [0, 1, 0, 0], right: [1, 0, 0, 0], left: [0, 0, 1, 0] }[toward];
  return { type: "linear", x, y, x2, y2, colorStops: [{ offset: 0, color }, { offset: 1, color: see(color, fade) }] };
}

/** When a chart is first drawn, the later marks rise a little after the first. How long, and when at all, `use-chart.ts` says. */
export const inTurn = (i: number) => i * 45;

/** Shared ECharts look: font, axes and tooltip in the app's colours. Grids are dust: dots, not lines. */
export function themed(c: ChartColors | undefined, unit: string | null = null) {
  if (!c) return {};
  const label = { color: c.muted, fontSize: 13, fontWeight: 500, fontFamily: FONT };
  return {
    color: c.palette,
    textStyle: { fontFamily: FONT, color: c.text },
    tooltip: {
      backgroundColor: see(c.surface, 0.86), borderColor: see(c.border, 0.35), borderWidth: 1, borderRadius: 12, padding: [8, 12],
      extraCssText: "backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:0 12px 32px -14px rgba(0,0,0,.45)",
      textStyle: { color: c.text, fontSize: 14, fontFamily: FONT }, valueFormatter: (v: unknown) => (typeof v === "number" ? withUnit(v, unit) : ""),
    },
    label,
    /** The line the visual stands on. */
    category: { axisLine: { show: true, lineStyle: { color: c.border, width: 1 } }, axisTick: { show: false }, axisLabel: label, splitLine: { show: false } },
    value: { axisLine: { show: false }, axisTick: { show: false }, axisLabel: { ...label, formatter: tick }, splitLine: { lineStyle: { color: c.border, opacity: 0.45, width: 1.5, type: [1.5, 7], cap: "round" } } },
  };
}
