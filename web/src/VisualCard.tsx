import { useCallback } from "react";
import { Visual } from "./registry.tsx";
import { SandboxFrame } from "./SandboxFrame.tsx";
import { Skeleton } from "./Skeleton.tsx";

interface WidgetSpec { component: "widget"; title: string; html: string }
const isWidget = (s: unknown): s is WidgetSpec =>
  !!s && typeof s === "object" && (s as WidgetSpec).component === "widget";

/** Tier 1 specs go through the schema-checked registry; Tier 2 widgets only ever run in the sandbox. */
export function VisualCard({ spec, streaming, onWidgetEvent }: {
  spec: unknown; streaming: boolean; onWidgetEvent?: (name: string, payload: unknown) => void;
}) {
  const onEvent = useCallback((name: string, payload: unknown) => onWidgetEvent?.(name, payload), [onWidgetEvent]);
  if (isWidget(spec)) {
    if (typeof spec.html !== "string" || streaming) return <Skeleton component="widget" label="Writing the widget" />;
    return (
      <figure className="widget">
        <figcaption className="visual-title">{spec.title ?? "Widget"}</figcaption>
        <SandboxFrame title={spec.title ?? "Widget"} code={spec.html} onEvent={onEvent} />
      </figure>
    );
  }
  return <Visual spec={spec} streaming={streaming} />;
}
