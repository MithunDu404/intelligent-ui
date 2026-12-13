import { useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { usePicking } from "../pick.ts";
import { PickList } from "../PickList.tsx";
import { Sideways } from "../Sideways.tsx";
import type { Diagram } from "../visual-spec.gen.ts";
import { CHART_COLORS, FONT, useTheme, type ChartColors } from "../theme.ts";

const look = (c: ChartColors) => ({
  fontFamily: FONT, fontSize: "16px",
  background: c.page, mainBkg: c.surface, textColor: c.text, titleColor: c.text, lineColor: c.muted,
  primaryColor: c.surface, primaryTextColor: c.text, primaryBorderColor: c.text,
  secondaryColor: c.page, secondaryTextColor: c.text, secondaryBorderColor: c.border,
  tertiaryColor: c.page, tertiaryTextColor: c.text, tertiaryBorderColor: c.border,
  nodeBorder: c.text, clusterBkg: c.page, clusterBorder: c.border, edgeLabelBackground: c.page,
  actorBkg: c.surface, actorBorder: c.text, actorLineColor: c.border, signalColor: c.text, signalTextColor: c.text,
  labelBoxBkgColor: c.page, labelBoxBorderColor: c.border, activationBkgColor: c.grid, activationBorderColor: c.border,
  noteBkgColor: c.page, noteBorderColor: c.border, noteTextColor: c.text,
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [
    [`cScale${i}`, c.grid], [`cScaleLabel${i}`, c.text], [`cScalePeer${i}`, c.border], [`cScaleInv${i}`, c.border],
  ]).flat()),
  ...Object.fromEntries([...c.palette, c.muted, c.border].map((hue, i) => [`pie${i + 1}`, hue])),
  pieStrokeColor: c.page, pieOuterStrokeColor: c.page, pieOpacity: "1", pieSectionTextColor: c.page, pieSectionTextSize: "18px", git0: c.text,
});

/** Boxes of a flowchart, branches of a mind map, people in a sequence. */
const BOX = "g.node, g.mindmap-node, g:has(> rect.actor)";
const nameOf = (box: Element) => (box.textContent ?? "").replace(/\s+/g, " ").trim();

export default function DiagramView({ spec, streaming, onFail }: { spec: Diagram; streaming: boolean; onFail?: () => void }) {
  const id = "m" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const theme = useTheme();
  const [svg, setSvg] = useState<string>("");
  const [bad, setBad] = useState("");        // the text that could not be drawn
  useEffect(() => {
    let live = true;
    (async () => {
      const mermaid = (await import("mermaid")).default;
      await document.fonts.load(`16px ${FONT}`, spec.mermaid);   // node sizes are measured with the real font
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",                     // strict: Mermaid sanitizes its SVG with DOMPurify
        theme: "base", darkMode: theme === "dark", fontFamily: FONT,
        themeVariables: look(CHART_COLORS[theme]),
        flowchart: { curve: "linear", padding: 14, nodeSpacing: 36, rankSpacing: 52 },
        sequence: { height: 44, mirrorActors: false },
      });
      try {
        await mermaid.parse(spec.mermaid);           // throws on bad syntax: keep the last good picture
        const { svg } = await mermaid.render(`${id}-${theme}`, spec.mermaid);
        if (live) { setSvg(svg); setBad(""); }
      } catch { if (live) setBad(spec.mermaid); }
    })();
    return () => { live = false; };
  }, [spec.mermaid, id, theme]);
  useEffect(() => { if (bad && bad === spec.mermaid && !streaming) onFail?.(); }, [bad, spec.mermaid, streaming, onFail]);
  const box = useRef<HTMLDivElement>(null);
  const { picked, toggle } = usePicking();
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => { setNames([...new Set([...box.current!.querySelectorAll(BOX)].map(nameOf).filter(Boolean))]); }, [svg]);
  useEffect(() => { for (const b of box.current!.querySelectorAll(BOX)) b.classList.toggle("box-on", picked.includes(nameOf(b))); }, [svg, picked]);
  function press(e: MouseEvent) {
    const hit = (e.target as Element).closest(BOX);
    if (hit && nameOf(hit)) toggle?.(nameOf(hit));
  }
  const natural = /max-width:\s*([\d.]+px)/.exec(svg)?.[1];
  return (
    <div className="diagram" role="group" aria-label={spec.title}>
      {/* Mermaid's strict mode sanitizes its own SVG output with DOMPurify. */}
      <Sideways className="diagram-box" label={spec.title}>
        <div ref={box} className={toggle ? "diagram-svg can-pick" : "diagram-svg"} onClick={press} style={{ "--natural": natural } as CSSProperties} dangerouslySetInnerHTML={{ __html: svg }} />
      </Sideways>
      {!streaming && <PickList parts={names.map((name) => ({ name }))} label={spec.title} />}
      {!svg && !bad && <div className="skeleton skeleton-diagram" aria-hidden="true"><i /></div>}
    </div>
  );
}
