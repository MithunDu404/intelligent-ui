import { Component, Suspense, lazy, type ComponentType, type ReactNode } from "react";
import { validateSpec } from "./validate.ts";
import { Skeleton } from "./Skeleton.tsx";
import type { VisualSpec } from "./visual-spec.gen.ts";

type Loader = () => Promise<{ default: ComponentType<{ spec: any; streaming: boolean; onFail?: () => void }> }>;

// One entry per `component` value in the schema. Each library loads only when first used.
const registry: Record<VisualSpec["component"], ReturnType<typeof lazy>> = {
  bar_chart: lazy((() => import("./components/BarChartView.tsx")) as Loader),
  line_chart: lazy((() => import("./components/LineChartView.tsx")) as Loader),
  table: lazy((() => import("./components/TableView.tsx")) as Loader),
  diagram: lazy((() => import("./components/DiagramView.tsx")) as Loader),
  map: lazy((() => import("./components/MapView.tsx")) as Loader),       // Leaflet + OpenStreetMap tiles
  math: lazy((() => import("./components/MathView.tsx")) as Loader),     // KaTeX
};

class ErrorBoundary extends Component<{ spec: unknown; streaming: boolean; onFail?: () => void; fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { if (!this.props.streaming) this.props.onFail?.(); }
  componentDidUpdate(before: { spec: unknown; streaming: boolean }) {
    // More of the visual arrived, so it may work now.
    if (this.state.failed && (before.spec !== this.props.spec || before.streaming !== this.props.streaming)) this.setState({ failed: false });
  }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

const component = (s: unknown) => (s && typeof s === "object" ? (s as { component?: string }).component : undefined);
const Failed = () => <p role="status" className="visual-error">This visual could not be shown.</p>;

export function Visual({ spec, streaming, onFail }: { spec: unknown; streaming: boolean; onFail?: () => void }) {
  const v = validateSpec(spec);
  if (!v.ok) {
    // While patches are still arriving a spec may be incomplete; show a skeleton, not an error.
    return streaming ? <Skeleton component={component(spec)} /> : <Failed />;
  }
  const View = registry[v.spec.component];
  return (
    <ErrorBoundary spec={spec} streaming={streaming} onFail={onFail} fallback={streaming || onFail ? null : <Failed />}>
      <Suspense fallback={<Skeleton component={v.spec.component} />}>
        <View spec={v.spec} streaming={streaming} onFail={onFail} />
      </Suspense>
    </ErrorBoundary>
  );
}
