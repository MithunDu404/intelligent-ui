import { useCallback } from "react";
import { usePicking } from "./pick.ts";
import { Visual, type OnFail } from "./registry.tsx";
import { SandboxFrame } from "./SandboxFrame.tsx";
import { Skeleton } from "./Skeleton.tsx";

interface WidgetSpec { component: "widget"; title: string; html: string }
const isWidget = (s: unknown): s is WidgetSpec =>
  !!s && typeof s === "object" && (s as WidgetSpec).component === "widget";

/** Tier 1 specs go through the schema-checked registry; Tier 2 widgets only ever run in the sandbox. */
export function VisualCard({ spec, streaming, onFail, onWidgetEvent }: {
  spec: unknown; streaming: boolean; onFail?: OnFail; onWidgetEvent?: (name: string, payload: unknown) => void;
}) {
  const { live } = usePicking();
  const onEvent = useCallback((name: string, payload: unknown) => onWidgetEvent?.(name, payload), [onWidgetEvent]);
  if (isWidget(spec)) {
    if (typeof spec.html !== "string" || streaming) return <Skeleton component="widget" label="Writing the widget" />;
    return (
      <div className={live ? "widget widget-new" : "widget"}>
        <SandboxFrame title={spec.title ?? "Widget"} code={spec.html} onEvent={onEvent} />
      </div>
    );
  }
  return <Visual spec={spec} streaming={streaming} onFail={onFail} />;
}
