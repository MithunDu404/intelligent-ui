import { use } from "echarts/core";
import { SankeyChart } from "echarts/charts";
import { CannotDraw, placesOf, through } from "../../kinds.ts";
import { withUnit } from "../../spec-text.ts";
import type { Sankey as Spec } from "../../visual-spec.gen.ts";
import { anyChosen, label, quiet, strong, type Drawing } from "./drawing.ts";

use([SankeyChart]);

/** The drawing only works when nothing flows back to where it came from. */
export function goesRound(spec: Spec): boolean {
  const state = new Map<string, "open" | "done">();
  const visit = (place: string): boolean => {
    if (state.has(place)) return state.get(place) === "open";
    state.set(place, "open");
    const round = spec.flows.some((f) => f.source === place && visit(f.target));
    state.set(place, "done");
    return round;
  };
  return placesOf(spec).some(visit);
}

const sankey: Drawing<Spec> = {
  option(spec, look) {
    const { c, parts, width } = look;
    if (goesRound(spec)) throw new CannotDraw("the flows go round in a circle");
    const places = placesOf(spec);
    const flows = parts.slice(places.length);
    const chosen = anyChosen(look);
    const ends = (p: string) => !spec.flows.some((f) => f.source === p);
    return {
      series: [{
        type: "sankey", id: "one", left: 0, right: 2, top: 8, bottom: 8, nodeWidth: 10, nodeGap: 18, draggable: false, emphasis: { disabled: true }, layoutIterations: 64,
        lineStyle: { color: c.soft, opacity: 0.45, curveness: 0.5 },
        label: {
          ...label(c), lineHeight: 18, textBorderColor: c.page, textBorderWidth: 3, rich: { n: { ...label(c), fontWeight: 600 }, v: quiet(c) },
          formatter: (p: { data: { name: string; told: string } }) => `{n|${p.data.name}}${width < 520 ? "\n" : "  "}{v|${p.data.told}}`,
        },
        data: places.map((p) => ({
          name: p, part: p, told: withUnit(through(spec, p), spec.unit), label: { position: ends(p) ? "left" : "right" },
          itemStyle: { color: strong(look, p, true) ? (chosen ? c.palette[0] : c.text) : c.border, borderWidth: 0 },
        })),
        links: spec.flows.map((f, i) => {
          const on = [flows[i].name, f.source, f.target].some((n) => strong(look, n));
          return { source: f.source, target: f.target, value: f.value, part: flows[i].name, lineStyle: !chosen ? {} : on ? { color: c.palette[0], opacity: 0.6 } : { opacity: 0.2 } };
        }),
      }],
    };
  },
  height: (spec) => Math.min(640, Math.max(260, placesOf(spec).length * 46)),
};
export default sankey;
