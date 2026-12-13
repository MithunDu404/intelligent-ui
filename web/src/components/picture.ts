import type { ChartColors } from "../theme.ts";
import type { PicturePart } from "../visual-spec.gen.ts";
import type { XY } from "./plane-math.ts";
import type { Pose } from "./scene.ts";

// The SVG of a part was written by a model. It is shown only as an image, where a browser runs no script and fetches nothing.
// This takes out everything that isn't drawing as well, so neither has to be enough on its own.
const SVG = "http://www.w3.org/2000/svg";
const MOTION = ["animate", "animateTransform", "animateMotion", "mpath"];
const MOTION_SET = new Set(MOTION);
const SHAPES = new Set(["path", "rect", "circle", "ellipse", "line", "polyline", "polygon"]);
const ELEMENTS = new Set(["svg", "g", ...SHAPES, "defs", "linearGradient", "radialGradient", "stop", "clipPath", "mask", "marker", ...MOTION]);
const ATTRIBUTES = new Set(("id d x y x1 y1 x2 y2 cx cy r rx ry fx fy width height points transform transform-origin viewBox preserveAspectRatio pathLength offset gradientUnits gradientTransform spreadMethod "
  + "clipPathUnits maskUnits maskContentUnits refX refY markerWidth markerHeight orient markerUnits marker-start marker-mid marker-end href xlink:href "
  + "fill stroke opacity color style fill-opacity fill-rule stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray "
  + "stroke-dashoffset stop-color stop-opacity clip-path clip-rule mask visibility vector-effect paint-order "
  + "attributeName attributeType type from to by values begin dur end min max repeatCount repeatDur calcMode keyTimes keySplines keyPoints additive accumulate path rotate origin").split(" "));
const ELSEWHERE = /url\(\s*['"]?(?!#)|[\\@]|(java|vb)script:|data:/i;
const LOCAL_ID = /^#[A-Za-z_][\w.-]*$/;
const MARKER_REF = /^(?:none|url\(\s*#[A-Za-z_][\w.-]*\s*\))$/i;
const MAX_CHARS = 60_000;
const MAX_SHAPES = 1500;

export interface Clean { moving: string; still: string }

/** The part as a picture of its own, or null when its SVG is broken. The picture reaches one canvas further on every side, so a part can come in from outside. */
export function cleanPart(source: string, width: number, height: number): Clean | null {
  if (source.length > MAX_CHARS) return null;
  const wrapped = `<svg xmlns="${SVG}" xmlns:xlink="http://www.w3.org/1999/xlink" width="${3 * width}" height="${3 * height}" viewBox="${-width} ${-height} ${3 * width} ${3 * height}">${source}</svg>`;
  const doc = new DOMParser().parseFromString(wrapped, "image/svg+xml");
  const root = doc.documentElement;
  const all = [...root.querySelectorAll("*")];
  if (root.namespaceURI !== SVG || root.localName !== "svg" || all.some((el) => el.localName === "parsererror") || all.length > MAX_SHAPES) return null;
  for (const el of all) {
    if (el.namespaceURI !== SVG || !ELEMENTS.has(el.localName)) { el.remove(); continue; }
    const motionHref = MOTION_SET.has(el.localName) && /^(?:xlink:)?href$/i.test((el.getAttribute("attributeName") ?? "").trim());
    for (const a of [...el.attributes]) {
      const badHref = (a.name === "href" || a.name === "xlink:href") && !LOCAL_ID.test(a.value.trim());
      const badMarker = (a.name === "marker-start" || a.name === "marker-mid" || a.name === "marker-end") && !MARKER_REF.test(a.value.trim());
      const badMotion = motionHref && (a.name === "attributeName" || a.name === "to" || a.name === "from" || a.name === "by" || a.name === "values");
      if (!ATTRIBUTES.has(a.name) || ELSEWHERE.test(a.value) || badHref || badMarker || badMotion) el.removeAttributeNode(a);
    }
  }
  const kept = [...root.querySelectorAll("*")];
  if (!kept.some((el) => el.namespaceURI === SVG && SHAPES.has(el.localName))) return null;
  const text = () => new XMLSerializer().serializeToString(doc);
  const moving = text();
  const moves = kept.filter((el) => el.namespaceURI === SVG && MOTION_SET.has(el.localName));
  moves.forEach((el) => el.remove());
  return { moving, still: moves.length ? text() : moving };
}

/** The picture in the colours of the theme, as something an <image> can show. */
export function inTheme(markup: string, c: ChartColors): string {
  const known: Record<string, string> = { ink: c.text, muted: c.muted, quiet: c.muted, rule: c.grid, border: c.border, surface: c.surface, page: c.page, soft: c.soft, mark: c.palette[0], ...Object.fromEntries(c.palette.map((p, i) => [`c${i + 1}`, p])) };
  let out = "";
  for (let i = 0; i < markup.length;) {
    const start = markup.indexOf("var(", i);
    if (start < 0) { out += markup.slice(i); break; }
    out += markup.slice(i, start);
    let depth = 1;
    let end = start + 4;
    while (end < markup.length && depth > 0) {
      if (markup[end] === "(") depth++;
      else if (markup[end] === ")") depth--;
      end++;
    }
    const m = depth === 0 ? /^\s*--([\w-]+)(?:\s*,[\s\S]*)?$/.exec(markup.slice(start + 4, end - 1)) : null;
    out += m ? (Object.hasOwn(known, m[1]) ? known[m[1]] : c.text) : markup.slice(start, end);
    i = end;
  }
  const baked = out.replace(/currentColor/gi, c.text);
  return `data:image/svg+xml,${encodeURIComponent(baked)}`;
}

export const stageSize = (width: number, height: number): XY =>
  ([width, height].every((n) => Number.isFinite(n) && n >= 10 && n <= 10_000) ? [width, height] : [800, 500]);

/** Where a part's own point goes when the part is posed. Everything turns and grows around that point, so only the shift matters. */
export const spotOf = (p: PicturePart, width: number, height: number): XY =>
  [p.x !== null && Number.isFinite(p.x) ? p.x : width / 2, p.y !== null && Number.isFinite(p.y) ? p.y : height / 2];
export const transformOf = ([x, y]: XY, pose: Pose) =>
  `translate(${x + pose.x} ${y + pose.y}) rotate(${pose.rotate}) scale(${pose.scale} ${pose.scale * pose.scaleY}) translate(${-x} ${-y})`;

export interface NameTag { name: string; lines: string[]; at: XY; x: number; y: number; right: boolean }
const LINE = 19;
const APART = 12;

/** Puts names in two columns beside the picture, each next to what it names and none on top of another. `at` is the spot in px. */
export function besides(tags: { name: string; lines: string[]; at: XY }[], middle: number, height: number, left: number, right: number): NameTag[] {
  const sorted = [...tags].sort((a, b) => a.at[0] - b.at[0]);
  const size = (t: { lines: string[] }) => t.lines.length * LINE + APART;
  const length = (side: typeof tags) => side.reduce((n, t) => n + size(t), 0);
  const room = Math.max(height, length(sorted) / 2 + LINE);
  let split = sorted.findIndex((t) => t.at[0] >= middle);
  if (split < 0) split = sorted.length;
  while (length(sorted.slice(0, split)) > room) split--;
  while (length(sorted.slice(split)) > room) split++;
  return [sorted.slice(0, split), sorted.slice(split)].flatMap((side, i) => {
    const placed = [...side].sort((a, b) => a.at[1] - b.at[1]).map((t) => ({ ...t, x: i ? right : left, y: t.at[1], right: !!i }));
    let floor = 0;
    for (const t of placed) { t.y = Math.max(t.y, floor + size(t) / 2); floor = t.y + size(t) / 2; }
    let roof = Math.max(height, length(side));
    for (const t of [...placed].reverse()) { t.y = Math.min(t.y, roof - size(t) / 2); roof = t.y - size(t) / 2; }
    return placed;
  });
}
export const TAG_LINE = LINE;

/** Moves numbers that are on top of each other apart. */
export function spread(points: XY[], gap: number, bounds?: { minX: number; maxX: number; minY: number; maxY?: number }): XY[] {
  const out = points.map((p) => [...p] as XY);
  const clamp = (p: XY) => {
    if (!bounds) return;
    p[0] = Math.max(bounds.minX, Math.min(bounds.maxX, p[0]));
    p[1] = Math.max(bounds.minY, bounds.maxY === undefined ? p[1] : Math.min(bounds.maxY, p[1]));
  };
  for (const p of out) clamp(p);
  for (let round = 0; round < 12; round++) {
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const [dx, dy] = [out[j][0] - out[i][0], out[j][1] - out[i][1]];
      const d = Math.hypot(dx, dy);
      if (d >= gap) continue;
      const [ux, uy] = d ? [dx / d, dy / d] : [1, 0];
      const push = (gap - d) / 2;
      out[i][0] -= ux * push; out[i][1] -= uy * push; out[j][0] += ux * push; out[j][1] += uy * push;
      clamp(out[i]); clamp(out[j]);
    }
  }
  return out;
}

const REACH = 4;
const MAX_IMAGES = 200;
const images = new Map<string, Promise<HTMLImageElement | null>>();
function loadImage(url: string): Promise<HTMLImageElement | null> {
  let pending = images.get(url);
  if (!pending) {
    if (images.size >= MAX_IMAGES) images.delete(images.keys().next().value!);
    const img = new Image();
    img.src = url;
    pending = img.decode().then(() => img, () => null);
    images.set(url, pending);
  }
  return pending;
}

/** Which part is under a press: the nearest to the eye that has anything drawn there. Pictures are rectangles to the browser, so this looks at the paint itself. */
export async function partAt([x, y]: XY, parts: { url: string; spot: XY; pose: Pose }[], width: number, height: number): Promise<number> {
  const canvas = document.createElement("canvas");
  const side = REACH * 2 + 1;
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return -1;
  for (let i = parts.length - 1; i >= 0; i--) {
    const { url, spot, pose } = parts[i];
    if (!url || pose.opacity < 0.1) continue;
    const picture = await loadImage(url);
    if (!picture) continue;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, side, side);
    ctx.translate(REACH - x + spot[0] + pose.x, REACH - y + spot[1] + pose.y);
    ctx.rotate((pose.rotate * Math.PI) / 180);
    ctx.scale(pose.scale, pose.scale * pose.scaleY);
    ctx.drawImage(picture, -spot[0] - width, -spot[1] - height, 3 * width, 3 * height);
    if (ctx.getImageData(0, 0, side, side).data.some((v, n) => n % 4 === 3 && v > 60)) return i;
  }
  return -1;
}
