/** A placeholder shaped like the visual that is on its way, so the card doesn't jump when it lands. */
export function Skeleton({ component, label = "Loading the visual" }: { component?: string; label?: string }) {
  const shape = component === "bar_chart" ? "bars"
    : component === "line_chart" ? "line"
    : component === "table" ? "rows"
    : component === "diagram" ? "diagram"
    : component === "math" ? "math"
    : "block";
  return (
    <div className={`visual-skeleton skeleton skeleton-${shape}`} aria-busy="true" role="progressbar" aria-label={label}>
      {shape === "bars" && [40, 65, 52, 85, 70].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}
      {shape === "rows" && [0, 1, 2, 3].map((i) => <i key={i} />)}
      {shape === "diagram" && [0, 1, 2].map((i) => <i key={i} />)}
      {shape === "line" && <svg viewBox="0 0 100 40" preserveAspectRatio="none"><polyline points="0,32 20,26 40,28 60,16 80,18 100,6" /></svg>}
      {shape === "math" && <i />}
    </div>
  );
}
