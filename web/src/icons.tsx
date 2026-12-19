import type { ButtonHTMLAttributes, SVGProps } from "react";

/** A small set of line icons (24px grid, thin stroke), drawn inline so nothing loads from a CDN. */
const paths = {
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3",
  stop: "M7 8.5A1.5 1.5 0 0 1 8.5 7h7A1.5 1.5 0 0 1 17 8.5v7a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 15.5z",
  send: "M12 19V5M6 11l6-6 6 6",
  check: "M5 12.5l4.5 4.5L19 7.5",
  close: "M6 6l12 12M18 6L6 18",
  alert: "M12 3l9.5 17h-19L12 3zM12 10v4M12 17.5v.01",
  clip: "M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4l7.6-7.6",
  menu: "M4 7h16M4 12h16M4 17h10",
  plus: "M12 5v14M5 12h14",
  down: "M12 5v14M6 13l6 6 6-6",
  talk: "M3 10v4M7.5 6v12M12 3v18M16.5 7v10M21 10v4",
  channel: "M5 9h14M5 15h14M10 4L8 20M16 4l-2 16",
  pen: "M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19 4 20zM13.5 7L17 10.5",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  micOff: "M9 6a3 3 0 0 1 6 0v5M14.6 14A3 3 0 0 1 9 12V9M5 11a7 7 0 0 0 11 5.7M19 11a7 7 0 0 1-.5 2.6M12 18v3M4 4l16 16",
  compose: "M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6M9.5 14.5l.6-3L18 3.6a1.7 1.7 0 0 1 2.4 2.4l-7.9 7.9z",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  copy: "M9 8h10a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM5 16H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1",
  retry: "M20 4.5V10h-5.5M19.6 10A8 8 0 1 0 20 13.5",
  expand: "M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7",
  share: "M12 15V3.5M8 7.5l4-4 4 4M7 11H5v9h14v-9h-2",
  download: "M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14",
  image: "M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM4 16.5l4.5-4.5 4 4 2.5-2.5 5 5M15.5 8.5v.01",
  table: "M4 5h16v14H4zM4 10h16M4 14.5h16M10 10v9",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  compare: "M4 5h6v14H4zM14 5h6v14h-6z",
  undo: "M8 4L4 8l4 4M4 8h10.5a5.5 5.5 0 0 1 0 11H10",
  redo: "M16 4l4 4-4 4M20 8H9.5a5.5 5.5 0 0 0 0 11H14",
  sort: "M4 6h10M4 12h7M4 18h4M18 5v14M15 16l3 3 3-3",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8v.01",
  settings: "M4 8h8M18 8h2M4 16h2M12 16h8M15 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM9 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  memory: "M7 4h10v16l-5-4-5 4z",
  key: "M8 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h9v3M17 12v2.5",
  theme: "M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 4v16M12 9l6-2.5M12 14l7.5-3M12 19l6.5-2.7",
  plug: "M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4",
  chat: "M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12z",
  keyboard: "M3 7h18v10H3zM7 10.5v.01M11 10.5v.01M15 10.5v.01M8 14h8",
  model: "M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  play: "M8 5l11 7-11 7z",
  pause: "M8 5v14M16 5v14",
  minus: "M5 12h14",
  reset: "M4 4.5V10h5.5M4.4 10A8 8 0 1 1 4 13.5",
  spin: "M4 12c0-2.2 3.6-4 8-4s8 1.8 8 4-3.6 4-8 4M12 13l-3 3 3 3",
  snap: "M5 4h4v8a3 3 0 0 0 6 0V4h4v8a7 7 0 0 1-14 0zM5 8h4M15 8h4",
  hide: "M4 4l16 16M9.9 5.4A10 10 0 0 1 21.5 12a14 14 0 0 1-2.6 3.4M6.3 7.2A14 14 0 0 0 2.5 12 10 10 0 0 0 16 17.6M10 10a3 3 0 0 0 4 4",
  only: "M4 5h16l-6 8v6l-4-2v-4z",
  mark: "M9 14l7-10 4 3-8 10zM9 14l-4 4v2h4l3-3M14 20h6",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 18, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} data-icon={name}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...(name === "more" && { strokeWidth: 3 })} {...rest}>
      <path d={paths[name]} />
    </svg>
  );
}

/** The symbol before a row in Settings: an icon, or a kind of visual. */
export function Tile({ icon, kind }: { icon?: IconName; kind?: string }) {
  return <i className="tile">{icon ? <Icon name={icon} /> : <Kind of={kind} size={17} />}</i>;
}

/** A button that is only an icon. Its `label` is read out, and shown on hover. */
export function IconButton({ icon, label, size = 18, danger = false, className = "", ...rest }: { icon: IconName; label: string; size?: number; danger?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={label} title={label} {...rest} className={`icon-btn ${danger ? "icon-danger " : ""}${className}`.trim()}><Icon name={icon} size={size} /></button>;
}

/** One symbol for each kind of visual, as solid shapes on a 20px grid. */
const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
export const COMPONENT_META: Record<string, { label: string; shape: string; line?: string }> = {
  bar_chart: { label: "Bar chart", shape: "M2 11h4v7H2zM8 7h4v11H8zM14 2h4v16h-4z" },
  line_chart: { label: "Line chart", shape: "", line: "M2 15l5-6 4 3 7-9" },
  pie_chart: { label: "Pie chart", shape: "M9 3a8 8 0 1 0 8 8H9zM11 1v8h8a8 8 0 0 0-8-8z" },
  scatter_chart: { label: "Scatter chart", shape: dot(5, 14, 2.5) + dot(9, 7, 2) + dot(15, 5, 3) + dot(14, 14, 1.8) },
  heatmap: { label: "Heat map", shape: "M2 2h7v7H2zM11 11h7v7h-7zM11 2h3v7h-3zM2 11h3v7H2z" },
  radar_chart: { label: "Radar chart", shape: "M10 6l5 3-2 6H8L4 8z", line: "M10 2l8 6-3 10H5L2 8z" },
  gauge: { label: "Gauge", shape: dot(10, 15, 2.4), line: "M2 15a8 8 0 0 1 16 0M10 15l4-6" },
  funnel: { label: "Funnel", shape: "M1 2h18l-2.5 4h-13zM4.5 8h11L13 12H7zM7.5 14h5v4h-5z" },
  sankey: { label: "Flow chart", shape: "M1 2h2v16H1zM17 2h2v6h-2zM17 11h2v7h-2zM4 3c6 0 6 0 12 0v4C10 7 10 8 4 8zM4 10c6 0 6 2 12 2v5C10 17 10 15 4 15z" },
  treemap: { label: "Tree map", shape: "M2 2h9v16H2zM13 2h5v9h-5zM13 13h5v5h-5z" },
  box_plot: { label: "Box plot", shape: "M5 6h10v8H5z", line: "M10 2v16M6 2h8M6 18h8" },
  candlestick: { label: "Price chart", shape: "M3 6h4v8H3zM13 4h4v7h-4z", line: "M5 2v16M15 2v12" },
  code: { label: "Code", shape: "", line: "M7 4l-5 6 5 6M13 4l5 6-5 6" },
  table: { label: "Table", shape: "M2 3h16v4H2z", line: "M2 3h16v14H2zM2 12h16M8 7v10" },
  diagram: { label: "Diagram", shape: "M6 1h8v5H6zM1 14h7v5H1zM12 14h7v5h-7z", line: "M10 6v4M4.5 14v-4h11v4" },
  map: { label: "Map", shape: "M10 1a6.5 6.5 0 0 0-6.5 6.5C3.5 12 10 19 10 19s6.5-7 6.5-11.5A6.5 6.5 0 0 0 10 1zm0 9a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z" },
  math: { label: "Formula", shape: "", line: "M16 4V2H4l7 8-7 8h12v-2" },
  timeline: { label: "Timeline", shape: "M3 3h8v4H3zM9 13h8v4H9z", line: "M1 10h18" },
  plot: { label: "Graph", shape: "", line: "M2 1v17h17M4 5c3 14 8 14 13-3" },
  geometry: { label: "Geometry figure", shape: dot(3, 17, 2) + dot(17, 17, 2) + dot(8, 3, 2), line: "M3 17h14L8 3z" },
  drawing: { label: "Drawing", shape: "M2 18l1-5L14 2l4 4L7 17z" },
  animation: { label: "Animation", shape: dot(15, 10, 4), line: "M8 6H1M7 10H3M8 14H1" },
  photos: { label: "Photos", shape: "M1 3h18v14H1zm3 11h12l-4-6-3 4-2-2zM6 8a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z" },
  video: { label: "Video", shape: "M1 3h18v14H1zm7 3v8l6-4z" },
  sound: { label: "Sound", shape: "", line: "M2 8v4M6 5v10M10 2v16M14 6v8M18 8v4" },
  network: { label: "Network", shape: dot(4, 5, 2.8) + dot(16, 4, 2.2) + dot(10, 10, 2.2) + dot(5, 16, 2.2) + dot(16, 15, 2.8), line: "M4 5l6 5 6-6M5 16l5-6 6 5" },
  scene3d: { label: "3D view", shape: "M10 1l8 4-8 4-8-4zM1 7l8 4v8l-8-4zM19 7l-8 4v8l8-4z" },
  globe: { label: "Globe", shape: "", line: "M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM2 10h16M10 2c-5 5-5 11 0 16M10 2c5 5 5 11 0 16" },
  molecule: { label: "Molecule", shape: dot(10, 3, 2.4) + dot(3, 15, 2.4) + dot(17, 15, 2.4), line: "M10 3v7l-7 5M10 10l7 5" },
  score: { label: "Sheet music", shape: dot(5, 15.5, 3) + dot(15, 13.5, 3), line: "M7.2 15V4l10-2v11" },
  widget: { label: "Interactive widget", shape: dot(13, 5.5, 3) + dot(6, 14.5, 3), line: "M1 5.5h18M1 14.5h18" },
};

const WORDS = { shape: "", line: "M3 3h14v10H9l-4 4v-4H3z" };

/** The symbol of a kind of visual, or of plain words. */
export function Kind({ of, size = 16 }: { of?: string; size?: number }) {
  const { shape, line } = COMPONENT_META[of ?? ""] ?? WORDS;
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" aria-hidden="true" focusable="false">
      {shape && <path d={shape} fill="currentColor" stroke="none" fillRule="evenodd" />}{line && <path d={line} />}
    </svg>
  );
}
