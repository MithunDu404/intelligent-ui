/* Generated from schemas/visual_spec.schema.json. Do not edit. */

export type VisualSpec =
  | BarChart
  | LineChart
  | PieChart
  | ScatterChart
  | Heatmap
  | RadarChart
  | Gauge
  | Funnel
  | Sankey
  | Treemap
  | BoxPlot
  | Candlestick
  | Table
  | Diagram
  | MapView
  | Math
  | Code;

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
  look?: "lines" | "area" | "stacked_area" | "bars" | "stacked_bars";
}
export interface Series {
  name: string;
  points: Point[];
}
export interface Point {
  x: string;
  y: number;
}
export interface PieChart {
  component: "pie_chart";
  title: string;
  unit: string | null;
  slices: Bar[];
}
export interface ScatterChart {
  component: "scatter_chart";
  title: string;
  x_label: string;
  y_label: string;
  size_label: string | null;
  points: ScatterPoint[];
}
export interface ScatterPoint {
  label: string | null;
  group: string | null;
  x: number;
  y: number;
  size: number | null;
}
export interface Heatmap {
  component: "heatmap";
  title: string;
  unit: string | null;
  columns: string[];
  rows: GridRow[];
}
export interface GridRow {
  label: string;
  values: (number | null)[];
}
export interface RadarChart {
  component: "radar_chart";
  title: string;
  unit: string | null;
  axes: RadarAxis[];
  rows: GridRow[];
}
export interface RadarAxis {
  label: string;
  max: number;
}
export interface Gauge {
  component: "gauge";
  title: string;
  unit: string | null;
  value: number;
  min: number;
  max: number;
}
export interface Funnel {
  component: "funnel";
  title: string;
  unit: string | null;
  stages: Bar[];
}
export interface Sankey {
  component: "sankey";
  title: string;
  unit: string | null;
  flows: Flow[];
}
export interface Flow {
  source: string;
  target: string;
  value: number;
}
export interface Treemap {
  component: "treemap";
  title: string;
  unit: string | null;
  items: TreeItem[];
}
export interface TreeItem {
  label: string;
  parent: string | null;
  value: number | null;
}
export interface BoxPlot {
  component: "box_plot";
  title: string;
  unit: string | null;
  groups: BoxGroup[];
}
export interface BoxGroup {
  label: string;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
}
export interface Candlestick {
  component: "candlestick";
  title: string;
  unit: string | null;
  candles: Candle[];
}
export interface Candle {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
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
  lines?: MapLine[] | null;
  areas?: MapArea[] | null;
  route?: RouteRequest | null;
  found?: FoundRoute | null;
}
export interface Marker {
  name: string;
  lat: number;
  lon: number;
  note?: string | null;
}
export interface MapLine {
  name: string;
  points: LatLon[];
  look: "solid" | "dashed" | "flight";
}
export interface LatLon {
  lat: number;
  lon: number;
}
export interface MapArea {
  name: string;
  center: LatLon | null;
  radius_km: number | null;
  points: LatLon[] | null;
}
export interface RouteRequest {
  stops: string[];
  mode: "driving" | "walking" | "cycling";
}
/**
 * The road between the stops, from a routing service.
 */
export interface FoundRoute {
  km: number | null;
  minutes: number | null;
  stops: Marker[];
  line: number[][];
  problem: string | null;
}
export interface Math {
  component: "math";
  latex: string;
}
export interface Code {
  component: "code";
  title: string;
  language:
    | "python"
    | "javascript"
    | "typescript"
    | "tsx"
    | "jsx"
    | "java"
    | "c"
    | "cpp"
    | "csharp"
    | "go"
    | "rust"
    | "kotlin"
    | "swift"
    | "php"
    | "ruby"
    | "sql"
    | "bash"
    | "powershell"
    | "json"
    | "yaml"
    | "toml"
    | "html"
    | "css"
    | "markdown"
    | "dockerfile"
    | "r"
    | "dart"
    | "scala"
    | "lua"
    | "text";
  lines: string[];
  notes: CodeNote[] | null;
}
export interface CodeNote {
  line: number;
  text: string;
}
