import { useEffect, useMemo, useRef, useState } from "react";

import { buildSrcDoc } from "./sandbox-doc.ts";

export function SandboxFrame({ code, data, onEvent, title }: {
  code: string; data?: unknown; title: string; onEvent: (name: string, payload: unknown) => void;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const srcDoc = useMemo(() => buildSrcDoc(code), [code]);
  const [height, setHeight] = useState(360);
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow) return;      // only our own frame
      const h = e.data?.__widget_height;
      if (typeof h === "number" && Number.isFinite(h)) { setHeight(Math.min(900, Math.max(120, Math.ceil(h)))); return; }
      if (!e.data || e.data.__widget !== true || typeof e.data.name !== "string") return;
      onEvent(e.data.name.slice(0, 64), e.data.payload);        // treat as untrusted input
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [onEvent]);
  const sendData = () => ref.current?.contentWindow?.postMessage({ __data: data }, "*");
  return (
    <iframe ref={ref} title={title} sandbox="allow-scripts" srcDoc={srcDoc} onLoad={sendData}
      referrerPolicy="no-referrer" className="widget-frame" style={{ height }} />
  );
}
