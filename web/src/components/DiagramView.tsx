import { useEffect, useId, useState } from "react";
import type { Diagram } from "../visual-spec.gen.ts";

export default function DiagramView({ spec }: { spec: Diagram }) {
  const id = "m" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const [svg, setSvg] = useState<string>("");
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const mermaid = (await import("mermaid")).default;
      mermaid.initialize({ startOnLoad: false, securityLevel: "strict" }); // strict: Mermaid sanitizes its SVG with DOMPurify
      try {
        await mermaid.parse(spec.mermaid);           // throws on bad syntax: keep the last good picture
        const { svg } = await mermaid.render(id, spec.mermaid);
        if (live) { setSvg(svg); setErr(null); }
      } catch (e) { if (live) setErr(String(e)); }
    })();
    return () => { live = false; };
  }, [spec.mermaid, id]);
  return (
    <figure aria-label={spec.title}>
      {/* Mermaid's strict mode sanitizes its own SVG output with DOMPurify. */}
      <div dangerouslySetInnerHTML={{ __html: svg }} />
      {err && !svg && <figcaption role="status">This diagram could not be drawn.</figcaption>}
    </figure>
  );
}
