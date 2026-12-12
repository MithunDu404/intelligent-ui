import { useEffect, useMemo, useRef } from "react";

import { buildSrcDoc } from "./sandbox-doc.ts";

export function SandboxFrame({ code, data, onEvent, title }: {
  code: string; data?: unknown; title: string; onEvent: (name: string, payload: unknown) => void;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const srcDoc = useMemo(() => buildSrcDoc(code), [code]);
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow) return;      // only our own frame
      if (!e.data || e.data.__widget !== true || typeof e.data.name !== "string") return;
      onEvent(e.data.name.slice(0, 64), e.data.payload);        // treat as untrusted input
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [onEvent]);
  const sendData = () => ref.current?.contentWindow?.postMessage({ __data: data }, "*");
  return (
    <iframe ref={ref} title={title} sandbox="allow-scripts" srcDoc={srcDoc} onLoad={sendData}
      referrerPolicy="no-referrer" style={{ width: "100%", height: 360, border: 0 }} />
  );
}
