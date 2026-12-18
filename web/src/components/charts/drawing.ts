import type { ECharts, EChartsCoreOption } from "echarts/core";
import type { Part } from "../../edit-spec.ts";
import { FONT, type ChartColors } from "../../theme.ts";

interface Look { c: ChartColors; width: number; parts: Part[]; height: number; done: boolean; picked: string[]; marked: string[]; doubtful: string[]; scale?: number[] | null }
/** How one kind of chart is drawn. Each is in its own file, so only its own code is loaded. A shape that can be picked has the name of its part in `part`. */
export interface Drawing<S> {
  option: (spec: S, look: Look) => EChartsCoreOption;
  height?: (spec: S, width: number) => number;
  /** The least width its names can be read at, in px. On a narrower screen it scrolls sideways. */
  least?: (spec: S) => number;
  /** Which part a press beside the shapes is for, by its place in the list. Small shapes are hard to hit with a finger. */
  near?: (spec: S, chart: ECharts, x: number, y: number) => number | undefined;
  /** It zooms with ctrl and the wheel, so scrolling over it must wait for the page to say whether it took the wheel. */
  wheel?: boolean;
}

/** Which place along the sideways (0) or the upright (1) axis is under a press. */
export const along = (axis: 0 | 1) => (_spec: unknown, chart: ECharts, x: number, y: number) =>
  (chart.containPixel({ gridIndex: 0 }, [x, y]) ? chart.convertFromPixel({ gridIndex: 0 }, [x, y])[axis] : undefined);

/** `about` is what its bubble says when it isn't one part: its name, then a line for each thing. */
export interface Shape { part?: string; about?: string[] }

const LINE = 11;   // letters in a line on a phone
/** A long name on two lines at most. */
export function folded(name: string, most = LINE): string {
  if (name.length <= most) return name;
  const cut = name.lastIndexOf(" ", most);
  const [first, rest] = cut > 0 ? [name.slice(0, cut), name.slice(cut + 1)] : [name.slice(0, most), name.slice(most)];
  return `${first}\n${rest.length > most ? `${rest.slice(0, most - 1)}…` : rest}`;
}
export const label = (c: ChartColors) => ({ color: c.text, fontFamily: FONT, fontSize: 14, fontWeight: 500, textBorderWidth: 0 });
export const quiet = (c: ChartColors) => ({ color: c.muted, fontFamily: FONT, fontSize: 13, fontWeight: 500 });

/** Whether a part stands out: it was picked or highlighted. With nothing chosen, `otherwise` says. */
export function strong({ picked, marked }: Look, name: string, otherwise = false): boolean {
  const on = picked.length ? picked : marked;
  return on.length ? on.includes(name) : otherwise;
}
export const anyChosen = ({ picked, marked }: Look) => picked.length > 0 || marked.length > 0;
/** The outline of a picked part, or of one whose number the user never gave. */
export function outline({ c, picked, doubtful }: Look, name: string): { borderColor?: string; borderWidth?: number; borderType?: "dashed" | "solid" } {
  const doubted = doubtful.includes(name);
  return picked.includes(name) || doubted ? { borderColor: c.text, borderWidth: 2, borderType: doubted ? "dashed" : "solid" } : {};
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** A colour part of the way from one to another. */
export const mix = (from: string, to: string, share: number) =>
  `#${channels(from).map((v, i) => Math.round(v + (channels(to)[i] - v) * share).toString(16).padStart(2, "0")).join("")}`;
const light = (hex: string) => channels(hex)
  .map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; })
  .reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
/** Whichever of the two reads best on a colour. */
export function readableOn(back: string, a: string, b: string): string {
  const ratio = (x: string) => { const [p, q] = [light(x), light(back)]; return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); };
  return ratio(a) >= ratio(b) ? a : b;
}
