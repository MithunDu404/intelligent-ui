/* Generated from schemas/visual_spec.schema.json. Do not edit. */

export type VisualSpec = BarChart | LineChart | Table | Diagram | MapView | Math;

export interface BarChart {
  component: "bar_chart";
  title: string;
  unit: string | null;
  bars: Bar[];
}
export interface Bar {
  label: string;
  value: number;
}
export interface LineChart {
  component: "line_chart";
  title: string;
  unit: string | null;
  series: Series[];
}
export interface Series {
  name: string;
  points: Point[];
}
export interface Point {
  x: string;
  y: number;
}
export interface Table {
  component: "table";
  title: string;
  columns: Column[];
  rows: string[][];
}
export interface Column {
  key: string;
  label: string;
}
export interface Diagram {
  component: "diagram";
  title: string;
  mermaid: string;
}
export interface MapView {
  component: "map";
  title: string;
  markers: Marker[];
}
export interface Marker {
  name: string;
  lat: number;
  lon: number;
}
export interface Math {
  component: "math";
  latex: string;
}
