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
  | Code
  | Timeline
  | Plot
  | Geometry
  | Picture
  | Scene
  | Photos
  | Video
  | Sound
  | Network
  | Scene3D
  | Globe
  | Molecule
  | Score;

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
export interface Timeline {
  component: "timeline";
  title: string;
  events: TimeEvent[];
}
export interface TimeEvent {
  label: string;
  start: string;
  end: string | null;
  lane: string | null;
  note: string | null;
}
export interface Plot {
  component: "plot";
  title: string;
  x_label: string | null;
  y_label: string | null;
  x_min: number;
  x_max: number;
  y_min: number | null;
  y_max: number | null;
  curves: Curve[];
  marks: PlotMark[] | null;
  sliders: Slider[] | null;
}
export interface Curve {
  label: string | null;
  kind: "y" | "parametric" | "polar";
  formula: string;
  formula_y: string | null;
  start: number | null;
  end: number | null;
  dashed: boolean;
}
export interface PlotMark {
  kind: "point" | "tangent" | "area" | "vertical" | "horizontal";
  curve: number | null;
  x: string | null;
  to: string | null;
  y: string | null;
  label: string | null;
}
export interface Slider {
  name: string;
  label: string | null;
  min: number;
  max: number;
  step: number;
  value: number;
}
export interface Geometry {
  component: "geometry";
  title: string;
  axes: boolean;
  points: GeoPoint[];
  shapes: GeoShape[];
  note: string | null;
}
export interface GeoPoint {
  name: string;
  x: number;
  y: number;
  rule:
    | "free"
    | "fixed"
    | "on_circle"
    | "midpoint"
    | "foot"
    | "meet"
    | "centroid"
    | "circumcenter"
    | "incenter"
    | "orthocenter"
    | "square_corner"
    | "parallelogram";
  of: string[];
}
export interface GeoShape {
  kind: "segment" | "line" | "ray" | "arrow" | "circle" | "polygon" | "angle";
  points: string[];
  label: string | null;
  measure: boolean;
  dashed: boolean;
}
export interface Picture {
  component: "drawing";
  title: string;
  alt: string;
  width: number;
  height: number;
  parts: PicturePart[];
}
/**
 * One thing in a picture. Its SVG is only ever shown as an image, where nothing in it can run.
 */
export interface PicturePart {
  name: string | null;
  svg: string;
  x: number | null;
  y: number | null;
  note: string | null;
}
export interface Scene {
  component: "animation";
  title: string;
  alt: string;
  width: number;
  height: number;
  parts: PicturePart[];
  steps: SceneStep[];
  loop: boolean;
}
export interface SceneStep {
  caption: string;
  moves: Move[];
}
export interface Move {
  part: string;
  x: number | null;
  y: number | null;
  rotate: number | null;
  scale: number | null;
  scale_y: number | null;
  opacity: number | null;
  along: string | null;
  start: number;
  seconds: number;
}
export interface Photos {
  component: "photos";
  title: string;
  photos: Photo[];
  found?: Found | null;
}
export interface Photo {
  query: string;
  caption: string;
}
export interface Found {
  files: (FoundFile | null)[];
  problem: string | null;
}
/**
 * A photo, video or sound that may be shown freely, found by server/app/media.py.
 */
export interface FoundFile {
  src: string | null;
  poster: string | null;
  youtube: string | null;
  title: string | null;
  author: string | null;
  licence: string | null;
  licence_url: string | null;
  page: string;
  width: number | null;
  height: number | null;
  seconds: number | null;
}
export interface Video {
  component: "video";
  title: string;
  query: string;
  caption: string | null;
  start: number | null;
  found?: Found | null;
}
export interface Sound {
  component: "sound";
  title: string;
  query: string | null;
  tones: Tone[] | null;
  caption: string | null;
  found?: Found | null;
}
export interface Tone {
  note: string | null;
  hz: number | null;
  wave: "sine" | "triangle" | "square" | "sawtooth" | "noise";
  start: number;
  seconds: number;
  volume: number;
}
export interface Network {
  component: "network";
  title: string;
  directed: boolean;
  nodes: Node[];
  links: Link[];
}
export interface Node {
  name: string;
  group: string | null;
  size: number | null;
  note: string | null;
}
export interface Link {
  source: string;
  target: string;
  label: string | null;
  weight: number | null;
}
export interface Scene3D {
  component: "scene3d";
  title: string;
  alt: string;
  axes: boolean;
  solids: Solid[];
  view: Point3 | null;
}
export interface Solid {
  name: string | null;
  note: string | null;
  kind:
    | "sphere"
    | "box"
    | "cylinder"
    | "cone"
    | "pyramid"
    | "ring"
    | "disc"
    | "arrow"
    | "line"
    | "points"
    | "hull"
    | "surface";
  at: Point3;
  to: Point3 | null;
  size: Point3 | null;
  radius: number | null;
  turn: Point3 | null;
  points: Point3[] | null;
  formula: string | null;
  color: string;
  opacity: number | null;
  around: string | null;
  around_seconds: number | null;
  spin_seconds: number | null;
}
export interface Point3 {
  x: number;
  y: number;
  z: number;
}
export interface Globe {
  component: "globe";
  title: string;
  unit: string | null;
  places: GlobePlace[];
  arcs: GlobeArc[];
  countries: GlobeCountry[];
  view: LatLon | null;
}
export interface GlobePlace {
  name: string;
  lat: number;
  lon: number;
  value: number | null;
  note: string | null;
}
export interface GlobeArc {
  source: string;
  target: string;
  label: string | null;
  look?: "flight" | "ground";
}
export interface GlobeCountry {
  code: string;
  name: string;
  value: number | null;
  note: string | null;
}
export interface Molecule {
  component: "molecule";
  title: string;
  name: string;
  large: boolean;
  pdb_id: string | null;
  look: "flat" | "3d";
  caption: string | null;
  found?: FoundMolecule | null;
}
/**
 * A molecule from PubChem, or a large structure from the protein bank, found by server/app/chem.py.
 */
export interface FoundMolecule {
  name: string | null;
  formula: string | null;
  weight: number | null;
  systematic: string | null;
  page: string | null;
  flat: Atoms | null;
  solid: Atoms | null;
  structure: string | null;
  parts: FoundPart[];
  problem: string | null;
}
export interface Atoms {
  symbols: string[];
  x: number[];
  y: number[];
  z: number[];
  charges: number[];
  bonds: number[][];
}
export interface FoundPart {
  key: string;
  name: string;
  note: string;
}
export interface Score {
  component: "score";
  title: string;
  abc: string;
  tempo: number | null;
  caption: string | null;
}
