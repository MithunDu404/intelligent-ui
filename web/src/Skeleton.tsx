import { Ripple } from "./Ripple.tsx";

/** Holds the visual's space until it arrives, with the line it will stand on. */
export function Skeleton({ component, label = "Loading the visual" }: { component?: string; label?: string }) {
  const shape = component === "bar_chart" ? "bars"
    : component === "line_chart" ? "line"
    : component === "table" || component === "code" || component === "score" ? "rows"
    : component === "diagram" ? "diagram"
    : component === "math" || component === "sound" ? "math"
    : "block";
  return (
    <div className={`visual-skeleton skeleton skeleton-${shape}`} aria-busy="true" role="progressbar" aria-label={label}><Ripple /></div>
  );
}
