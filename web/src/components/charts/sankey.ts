import { use } from "echarts/core";
import { SankeyChart } from "echarts/charts";
import { placesOf, through } from "../../kinds.ts";
import { withUnit } from "../../spec-text.ts";
import type { Sankey as Spec } from "../../visual-spec.gen.ts";
import { anyChosen, label, quiet, strong, type Drawing } from "./drawing.ts";

use([SankeyChart]);

/** How many places the longest way goes through. Only for flows that don't go round. */
function steps(spec: Spec): number {
  const far = new Map<string, number>();
  const open = new Set<string>();
  const from = (place: string): number => {
    if (far.has(place)) return far.get(place)!;
    if (open.has(place)) return 0;
    open.add(place);
    const d = 1 + Math.max(0, ...spec.flows.filter((f) => f.source === place).map((f) => from(f.target)));
    open.delete(place);
    far.set(place, d);
    return d;
  };
  return Math.max(2, ...placesOf(spec).map(from));
}

const LETTER = 7.8;   // px, in a name
/** Broken by hand: ECharts loses the break before the number when it wraps the name itself. */
const inLines = (name: string, room: number) => name.split(" ").reduce((lines, word) => {
  const longer = `${lines.at(-1)} ${word}`;
  return lines.length && longer.length * LETTER <= room ? [...lines.slice(0, -1), longer] : [...lines, word];
}, [] as string[]);
/** Each column has its names to the right of it, so none ever runs into those of the next. */
const sankey: Drawing<Spec> = {
  option(spec, look) {
    const { c, parts, width } = look;
    const places = placesOf(spec);
    const column = width / steps(spec);
    const room = column - 22;
    const flows = parts.slice(places.length);
    const chosen = anyChosen(look);
    return {
      series: [{
        type: "sankey", id: "one", left: 0, right: column - 10, top: 8, bottom: 8, nodeWidth: 10, nodeGap: 18, draggable: false, emphasis: { disabled: true }, layoutIterations: 64,
        lineStyle: { color: c.muted, opacity: 0.2, curveness: 0.5 },
        label: {
          ...label(c), lineHeight: 18, position: "right", textBorderColor: c.page, textBorderWidth: 3, rich: { n: { ...label(c), fontWeight: 600 }, v: quiet(c) },
          formatter: (p: { data: { name: string; told: string } }) => `${inLines(p.data.name, room).map((line) => `{n|${line}}`).join("\n")}${(p.data.name.length + p.data.told.length + 2) * LETTER > room ? "\n" : "  "}{v|${p.data.told}}`,
        },
        data: places.map((p) => ({
          name: p, part: p, told: withUnit(through(spec, p), spec.unit),
          itemStyle: { color: strong(look, p, true) ? (chosen ? c.palette[0] : c.text) : c.border, borderWidth: 0 },
        })),
        links: spec.flows.map((f, i) => {
          const on = [flows[i].name, f.source, f.target].some((n) => strong(look, n));
          return { source: f.source, target: f.target, value: f.value, part: flows[i].name, lineStyle: !chosen ? {} : on ? { color: c.palette[0], opacity: 0.5 } : { opacity: 0.1 } };
        }),
      }],
    };
  },
  least: (spec) => steps(spec) * Math.min(160, Math.max(80, ...placesOf(spec).flatMap((p) => p.split(" ").map((word) => word.length * LETTER + 26)))),
  height: (spec) => Math.min(640, Math.max(260, placesOf(spec).length * 46)),
};
export default sankey;
