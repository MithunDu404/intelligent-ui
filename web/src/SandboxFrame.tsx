import { useEffect, useMemo, useRef, useState } from "react";

import { fontFiles } from "./fonts.ts";
import { buildSrcDoc } from "./sandbox-doc.ts";
import { useTheme } from "./theme.ts";

const MAX_HEIGHT = 4000;

export function SandboxFrame({ code, data, onEvent, title }: {
  code: string; data?: unknown; title: string; onEvent: (name: string, payload: unknown) => void;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const theme = useTheme();
  const firstTheme = useRef(theme);
  const srcDoc = useMemo(() => buildSrcDoc(code, firstTheme.current), [code]);
  const [height, setHeight] = useState(360);
  const growth = useRef({ last: 0, at: 0, steps: 0 });
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow) return;      // only our own frame
      const h = e.data?.__widget_height;
      if (typeof h === "number" && Number.isFinite(h)) {
        // A widget sized by its own frame would grow for ever: stop after a burst of quick steps.
        const g = growth.current;
        const now = performance.now();
        g.steps = h > g.last && now - g.at < 100 ? g.steps + 1 : 0;
        g.last = h; g.at = now;
        if (g.steps < 12) setHeight(Math.min(MAX_HEIGHT, Math.max(120, Math.ceil(h))));
        return;
      }
      if (!e.data || e.data.__widget !== true || typeof e.data.name !== "string") return;
      onEvent(e.data.name.slice(0, 64), e.data.payload);        // treat as untrusted input
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [onEvent]);
  useEffect(() => { ref.current?.contentWindow?.postMessage({ __theme: theme }, "*"); }, [theme]);
  const onLoad = () => {
    const frame = ref.current?.contentWindow;
    frame?.postMessage({ __data: data, __theme: theme }, "*");
    void fontFiles(code).then((__fonts) => frame?.postMessage({ __fonts }, "*"));
  };
  return (
    <iframe ref={ref} title={title} sandbox="allow-scripts" srcDoc={srcDoc} onLoad={onLoad}
      referrerPolicy="no-referrer" className="widget-frame" style={{ height }} />
  );
}
