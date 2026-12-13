import { Component, Suspense, lazy, useRef, type ComponentType, type ReactNode } from "react";
import { CannotDraw } from "./kinds.ts";
import { finishedSoFar, validateSpec } from "./validate.ts";
import { Skeleton } from "./Skeleton.tsx";
import type { VisualSpec } from "./visual-spec.gen.ts";

export type OnFail = (why?: string) => void;
type Loader = () => Promise<{ default: ComponentType<{ spec: any; streaming: boolean; onFail?: () => void }> }>;

/** A chart with its own drawing. */
const drawn = (load: () => Promise<{ default: unknown }>) => lazy(async () => {
  const [{ chartOf }, drawing] = await Promise.all([import("./components/MoreChart.tsx"), load()]);
  return { default: chartOf(drawing.default as never) as ComponentType<any> };
});
const chart = lazy((() => import("./components/ChartView.tsx")) as Loader);
type View = (typeof registry)[VisualSpec["component"]] | Awaited<ReturnType<Loader>>["default"];
const ready: Partial<Record<VisualSpec["component"], View>> = {};
/** Fetches the code of the most common visuals while the answer is being thought about. React holds back a lazy one for a
 *  third of a second even when its code is already here, so these are used directly once they are. */
export async function getReady() {
  const [charts, tables, timelines] = await Promise.all([import("./components/ChartView.tsx"), import("./components/TableView.tsx"), import("./components/TimelineView.tsx")]);
  ready.bar_chart = ready.line_chart = charts.default as View;
  ready.table = tables.default as View;
  ready.timeline = timelines.default as View;
}
// One entry per `component` value in the schema. Each library loads only when first used.
const registry: Record<VisualSpec["component"], ReturnType<typeof lazy>> = {
  bar_chart: chart,
  line_chart: chart,
  pie_chart: drawn(() => import("./components/charts/pie.ts")),
  scatter_chart: drawn(() => import("./components/charts/scatter.ts")),
  heatmap: drawn(() => import("./components/charts/heatmap.ts")),
  radar_chart: drawn(() => import("./components/charts/radar.ts")),
  gauge: drawn(() => import("./components/charts/gauge.ts")),
  funnel: drawn(() => import("./components/charts/funnel.ts")),
  sankey: drawn(() => import("./components/charts/sankey.ts")),
  treemap: drawn(() => import("./components/charts/treemap.ts")),
  box_plot: drawn(() => import("./components/charts/box.ts")),
  candlestick: drawn(() => import("./components/charts/candles.ts")),
  code: lazy((() => import("./components/CodeView.tsx")) as Loader),     // Shiki
  table: lazy((() => import("./components/TableView.tsx")) as Loader),
  diagram: lazy((() => import("./components/DiagramView.tsx")) as Loader),
  map: lazy((() => import("./components/MapView.tsx")) as Loader),       // Leaflet + OpenStreetMap tiles
  timeline: lazy((() => import("./components/TimelineView.tsx")) as Loader),
  plot: lazy((() => import("./components/PlotView.tsx")) as Loader),
  geometry: lazy((() => import("./components/GeometryView.tsx")) as Loader),
  drawing: lazy((() => import("./components/DrawingView.tsx")) as Loader),
  animation: lazy((() => import("./components/AnimationView.tsx")) as Loader),
  photos: lazy((() => import("./components/PhotosView.tsx")) as Loader),
  video: lazy((() => import("./components/VideoView.tsx")) as Loader),
  sound: lazy((() => import("./components/SoundView.tsx")) as Loader),
  network: lazy((() => import("./components/NetworkView.tsx")) as Loader),
  scene3d: lazy((() => import("./components/Scene3DView.tsx")) as Loader),   // three.js
  globe: lazy((() => import("./components/GlobeView.tsx")) as Loader),
  molecule: lazy((() => import("./components/MoleculeView.tsx")) as Loader),   // three.js, for the 3D one
  score: lazy((() => import("./components/ScoreView.tsx")) as Loader),         // abcjs
  math: lazy((() => import("./components/MathView.tsx")) as Loader),     // KaTeX
};

class ErrorBoundary extends Component<{ spec: unknown; streaming: boolean; onFail?: OnFail; fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: Error) { if (!this.props.streaming) this.props.onFail?.(e instanceof CannotDraw ? e.message : undefined); }
  componentDidUpdate(before: { spec: unknown; streaming: boolean }) {
    // More of the visual arrived, so it may work now.
    if (this.state.failed && (before.spec !== this.props.spec || before.streaming !== this.props.streaming)) this.setState({ failed: false });
  }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

const component = (s: unknown) => (s && typeof s === "object" ? (s as { component?: string }).component : undefined);
const Failed = () => <p role="status" className="visual-error">This visual could not be shown.</p>;

/** `component` is what was chosen, which is known before its first words arrive. */
export function Visual({ spec, component: chosenKind, streaming, onFail }: { spec: unknown; component?: string; streaming: boolean; onFail?: OnFail }) {
  const all = validateSpec(spec);
  const v = all.ok || !streaming ? all : validateSpec(finishedSoFar(spec));
  const chosen = useRef(new Map<unknown, View>());   // one that is on the page is never swapped for its other form
  if (!v.ok) {
    // While patches are still arriving a spec may be incomplete; show a skeleton, not an error.
    return streaming ? <Skeleton component={component(spec) ?? chosenKind} /> : <Failed />;
  }
  const lazily = registry[v.spec.component];
  if (!chosen.current.has(lazily)) chosen.current.set(lazily, ready[v.spec.component] ?? lazily);
  const View = chosen.current.get(lazily)!;
  return (
    <ErrorBoundary spec={spec} streaming={streaming} onFail={onFail} fallback={streaming || onFail ? null : <Failed />}>
      <Suspense fallback={<Skeleton component={v.spec.component} />}>
        <View spec={v.spec} streaming={streaming} onFail={onFail} />
      </Suspense>
    </ErrorBoundary>
  );
}
