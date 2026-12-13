import type { SVGProps } from "react";

/** A small set of line icons (24px grid, thin stroke), drawn inline so nothing loads from a CDN. */
const paths = {
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3",
  stop: "M7 7h10v10H7z",
  send: "M12 19V5M6 11l6-6 6 6",
  check: "M5 12.5l4.5 4.5L19 7.5",
  close: "M6 6l12 12M18 6L6 18",
  alert: "M12 3l9.5 17h-19L12 3zM12 10v4M12 17.5v.01",
  clip: "M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4l7.6-7.6",
  menu: "M4 7h16M4 12h16M4 17h10",
  plus: "M12 5v14M5 12h14",
  down: "M12 5v14M6 13l6 6 6-6",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 18, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
      <path d={paths[name]} />
    </svg>
  );
}

export const COMPONENT_META: Record<string, { label: string }> = {
  bar_chart: { label: "Bar chart" },
  line_chart: { label: "Line chart" },
  pie_chart: { label: "Pie chart" },
  scatter_chart: { label: "Scatter chart" },
  heatmap: { label: "Heat map" },
  radar_chart: { label: "Radar chart" },
  gauge: { label: "Gauge" },
  funnel: { label: "Funnel" },
  sankey: { label: "Flow chart" },
  treemap: { label: "Tree map" },
  box_plot: { label: "Box plot" },
  candlestick: { label: "Price chart" },
  code: { label: "Code" },
  table: { label: "Table" },
  diagram: { label: "Diagram" },
  map: { label: "Map" },
  math: { label: "Formula" },
  timeline: { label: "Timeline" },
  plot: { label: "Graph" },
  geometry: { label: "Geometry figure" },
  drawing: { label: "Drawing" },
  animation: { label: "Animation" },
  photos: { label: "Photos" },
  video: { label: "Video" },
  sound: { label: "Sound" },
  network: { label: "Network" },
  scene3d: { label: "3D view" },
  globe: { label: "Globe" },
  molecule: { label: "Molecule" },
  score: { label: "Sheet music" },
  widget: { label: "Interactive widget" },
};
