import { Component, memo, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { CannotDraw } from "./kinds.ts";
import { finishedSoFar, validateSpec } from "./validate.ts";
import { Notice } from "./Notice.tsx";
import { heightOf, useNear } from "./near.ts";
import { usePicking } from "./pick.ts";
import { Skeleton } from "./Skeleton.tsx";
import type { VisualSpec } from "./visual-spec.gen.ts";

export type OnFail = (why?: string) => void;
type Loader = () => Promise<{ default: ComponentType<{ spec: any; streaming: boolean; onFail?: () => void }> }>;

/** A chart with its own drawing. */
const drawn = (load: () => Promise<{ default: unknown }>): Loader => async () => {
  const [{ chartOf }, drawing] = await Promise.all([import("./components/MoreChart.tsx"), load()]);
  return { default: chartOf(drawing.default as never) as ComponentType<any> };
};
const chart = (() => import("./components/ChartView.tsx")) as Loader;
type Kind = VisualSpec["component"];
const ready = new Map<Loader, ComponentType<any>>();   // by loader, so bars that turn into a line stay the same chart
const coming = new Map<Loader, Promise<void>>();
function fetched(kind: Kind): Promise<void> {
  const load = registry[kind];
  if (!coming.has(load)) coming.set(load, load().then((m) => { ready.set(load, m.default); }, (e) => { coming.delete(load); throw e; }));   // asked for again when it is next needed
  return coming.get(load)!;
}
/** Fetches the code of some visuals ahead of time, such as while the answer is being thought about. */
export const getReady = (kinds: string[] = ["bar_chart", "table", "timeline"]) => Promise.all(kinds.filter((k): k is Kind => Object.hasOwn(registry, k)).map(fetched));

// One entry per `component` value in the schema. Each library loads only when first used.
const registry: Record<Kind, Loader> = {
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
  code: (() => import("./components/CodeView.tsx")) as Loader,     // Shiki
  table: (() => import("./components/TableView.tsx")) as Loader,
  diagram: (() => import("./components/DiagramView.tsx")) as Loader,
  map: (() => import("./components/MapView.tsx")) as Loader,       // Leaflet + OpenStreetMap tiles
  timeline: (() => import("./components/TimelineView.tsx")) as Loader,
  plot: (() => import("./components/PlotView.tsx")) as Loader,
  geometry: (() => import("./components/GeometryView.tsx")) as Loader,
  drawing: (() => import("./components/DrawingView.tsx")) as Loader,
  animation: (() => import("./components/AnimationView.tsx")) as Loader,
  photos: (() => import("./components/PhotosView.tsx")) as Loader,
  video: (() => import("./components/VideoView.tsx")) as Loader,
  sound: (() => import("./components/SoundView.tsx")) as Loader,
  network: (() => import("./components/NetworkView.tsx")) as Loader,
  scene3d: (() => import("./components/Scene3DView.tsx")) as Loader,   // three.js
  globe: (() => import("./components/GlobeView.tsx")) as Loader,
  molecule: (() => import("./components/MoleculeView.tsx")) as Loader,   // three.js, for the 3D one
  score: (() => import("./components/ScoreView.tsx")) as Loader,         // abcjs
  math: (() => import("./components/MathView.tsx")) as Loader,     // KaTeX
};

/** Kinds that take long to draw. The charts wait for their turn by themselves (`use-chart.ts`). */
const SLOW = new Set<Kind>(["diagram", "map", "plot", "network", "scene3d", "globe", "molecule", "score"]);

class ErrorBoundary extends Component<{ spec: unknown; streaming: boolean; onFail?: OnFail; fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: Error) {
    if (!this.props.streaming) this.props.onFail?.(e instanceof CannotDraw ? e.message : undefined);
  }
  componentDidUpdate(before: { spec: unknown; streaming: boolean }) {
    // More of the visual arrived, so it may work now.
    if (this.state.failed && (before.spec !== this.props.spec || before.streaming !== this.props.streaming)) this.setState({ failed: false });
  }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

const component = (s: unknown) => (s && typeof s === "object" ? (s as { component?: string }).component : undefined);
const Failed = () => <Notice compact>This visual can't be shown.</Notice>;

/** A visual, once its code is here. React's own way of waiting (Suspense) holds it back for a third of a second longer than it takes. */
function Drawn({ kind, spec, streaming, onFail }: { kind: Kind; spec: unknown; streaming: boolean; onFail?: OnFail }) {
  const [, arrived] = useState<Kind>();
  const [missed, setMissed] = useState<Error>();
  const { id, live } = usePicking();
  const box = useRef<HTMLDivElement>(null);
  const near = useNear(box, id, streaming || !!live || !SLOW.has(kind));
  useEffect(() => { if (!ready.has(registry[kind])) fetched(kind).then(() => arrived(kind), setMissed); }, [kind]);
  if (missed) throw missed;
  const height = heightOf(id);
  if (!near) return <div ref={box} style={{ minHeight: height }}>{!height && <Skeleton component={kind} />}</div>;
  const View = ready.get(registry[kind]);
  return View ? <View spec={spec} streaming={streaming} onFail={onFail} /> : <Skeleton component={kind} />;
}

/** `component` is what was chosen, which is known before its first words arrive. */
export const Visual = memo(function Visual({ spec, component: chosenKind, streaming, onFail }: { spec: unknown; component?: string; streaming: boolean; onFail?: OnFail }) {
  const all = validateSpec(spec);
  const v = all.ok || !streaming ? all : validateSpec(finishedSoFar(spec));
  if (!v.ok) {
    // While patches are still arriving a spec may be incomplete; show a skeleton, not an error.
    return streaming ? <Skeleton component={component(spec) ?? chosenKind} /> : <Failed />;
  }
  return (
    <ErrorBoundary spec={spec} streaming={streaming} onFail={onFail} fallback={streaming || onFail ? null : <Failed />}>
      <Drawn kind={v.spec.component} spec={v.spec} streaming={streaming} onFail={onFail} />
    </ErrorBoundary>
  );
});
