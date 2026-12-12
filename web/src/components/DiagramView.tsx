import { useEffect, useId, useState } from "react";
import type { Diagram } from "../visual-spec.gen.ts";
import { useTheme } from "../theme.ts";

export default function DiagramView({ spec }: { spec: Diagram }) {
  const id = "m" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const theme = useTheme();
  const [svg, setSvg] = useState<string>("");
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const mermaid = (await import("mermaid")).default;
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",                     // strict: Mermaid sanitizes its SVG with DOMPurify
        theme: theme === "dark" ? "dark" : "neutral",
        fontFamily: "inherit",
        themeVariables: { fontSize: "14px" },
      });
      try {
        await mermaid.parse(spec.mermaid);           // throws on bad syntax: keep the last good picture
        const { svg } = await mermaid.render(`${id}-${theme}`, spec.mermaid);
        if (live) { setSvg(svg); setErr(null); }
      } catch (e) { if (live) setErr(String(e)); }
    })();
    return () => { live = false; };
  }, [spec.mermaid, id, theme]);
  return (
    <figure className="diagram" aria-label={spec.title}>
      <figcaption className="visual-title">{spec.title}</figcaption>
      {/* Mermaid's strict mode sanitizes its own SVG output with DOMPurify. */}
      <div className="diagram-svg" dangerouslySetInnerHTML={{ __html: svg }} />
      {!svg && !err && <div className="skeleton skeleton-diagram" aria-hidden="true"><i /><i /><i /></div>}
      {err && !svg && <p role="status" className="visual-error">This diagram could not be drawn.</p>}
    </figure>
  );
}
