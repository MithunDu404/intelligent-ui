import { Component, Suspense, lazy, type ComponentType, type ReactNode } from "react";
import { validateSpec } from "./validate.ts";
import type { VisualSpec } from "./visual-spec.gen.ts";

type Loader = () => Promise<{ default: ComponentType<{ spec: any }> }>;

// One entry per `component` value in the schema. Each library loads only when first used.
const registry: Record<VisualSpec["component"], ReturnType<typeof lazy>> = {
  bar_chart: lazy((() => import("./components/BarChartView.tsx")) as Loader),
  line_chart: lazy((() => import("./components/LineChartView.tsx")) as Loader),
  table: lazy((() => import("./components/TableView.tsx")) as Loader),
  diagram: lazy((() => import("./components/DiagramView.tsx")) as Loader),
  map: lazy((() => import("./components/MapView.tsx")) as Loader),       // Leaflet + OpenStreetMap tiles
  math: lazy((() => import("./components/MathView.tsx")) as Loader),     // KaTeX
};

class ErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export function Visual({ spec, streaming }: { spec: unknown; streaming: boolean }) {
  const v = validateSpec(spec);
  if (!v.ok) {
    // While patches are still arriving a spec may be incomplete; show a skeleton, not an error.
    return streaming ? <div className="visual-skeleton" aria-busy="true" /> : <p role="status">This visual could not be shown.</p>;
  }
  const View = registry[v.spec.component];
  return (
    <ErrorBoundary fallback={<p role="status">This visual could not be shown.</p>}>
      <Suspense fallback={<div className="visual-skeleton" aria-busy="true" />}>
        <View spec={v.spec} />
      </Suspense>
    </ErrorBoundary>
  );
}
