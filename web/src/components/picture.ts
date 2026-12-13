import type { ChartColors } from "../theme.ts";
import type { PicturePart } from "../visual-spec.gen.ts";
import type { XY } from "./plane-math.ts";
import type { Pose } from "./scene.ts";

// The SVG of a part was written by a model. It is shown only as an image, where a browser runs no script and fetches nothing.
// This takes out everything that isn't drawing as well, so neither has to be enough on its own.
const SVG = "http://www.w3.org/2000/svg";
const MOTION = ["animate", "animateTransform", "animateMotion"];
const ELEMENTS = new Set(["svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "defs", "linearGradient", "radialGradient", "stop", "clipPath", "mask", ...MOTION]);
const ATTRIBUTES = new Set(("id d x y x1 y1 x2 y2 cx cy r rx ry fx fy width height points transform viewBox preserveAspectRatio pathLength offset gradientUnits gradientTransform spreadMethod "
  + "clipPathUnits maskUnits maskContentUnits fill stroke opacity color style fill-opacity fill-rule stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray "
  + "stroke-dashoffset stop-color stop-opacity clip-path clip-rule mask visibility vector-effect paint-order "
  + "attributeName attributeType type from to by values begin dur end min max repeatCount repeatDur calcMode keyTimes keySplines keyPoints additive accumulate path rotate origin").split(" "));
const ELSEWHERE = /url\(\s*['"]?(?!#)|[\\@]|(java|vb)script:|data:/i;
const MAX_CHARS = 60_000;
const MAX_SHAPES = 1500;

export interface Clean { moving: string; still: string }

/** The part as a picture of its own, or null when its SVG is broken. The picture reaches one canvas further on every side, so a part can come in from outside. */
export function cleanPart(source: string, width: number, height: number): Clean | null {
  if (source.length > MAX_CHARS) return null;
  const wrapped = `<svg xmlns="${SVG}" xmlns:xlink="http://www.w3.org/1999/xlink" width="${3 * width}" height="${3 * height}" viewBox="${-width} ${-height} ${3 * width} ${3 * height}">${source}</svg>`;
  const doc = new DOMParser().parseFromString(wrapped, "image/svg+xml");
  const all = [...doc.documentElement.querySelectorAll("*")];
  if (all.some((el) => el.localName === "parsererror") || all.length > MAX_SHAPES) return null;
  for (const el of all) {
    if (el.namespaceURI !== SVG || !ELEMENTS.has(el.tagName)) { el.remove(); continue; }
    for (const a of [...el.attributes]) if (!ATTRIBUTES.has(a.name) || ELSEWHERE.test(a.value)) el.removeAttributeNode(a);
  }
  const shapes = "path,rect,circle,ellipse,line,polyline,polygon";
  if (!doc.documentElement.querySelector(shapes)) return null;
  const text = () => new XMLSerializer().serializeToString(doc);
  const moving = text();
  const moves = doc.documentElement.querySelectorAll(MOTION.join(","));
  moves.forEach((el) => el.remove());
  return { moving, still: moves.length ? text() : moving };
}

/** The picture in the colours of the theme, as something an <image> can show. */
export function inTheme(markup: string, c: ChartColors): string {
  const known: Record<string, string> = { ink: c.text, muted: c.muted, rule: c.grid, border: c.border, surface: c.surface, page: c.page, soft: c.soft, mark: c.palette[0], ...Object.fromEntries(c.palette.map((p, i) => [`c${i + 1}`, p])) };
  const baked = markup.replace(/var\(\s*--([\w-]+)[^)]*\)/g, (_, name: string) => (Object.hasOwn(known, name) ? known[name] : c.text)).replace(/currentColor/gi, c.text);
  return `data:image/svg+xml,${encodeURIComponent(baked)}`;
}

/** Where a part's own point goes when the part is posed. Everything turns and grows around that point, so only the shift matters. */
export const spotOf = (p: PicturePart, width: number, height: number): XY => [p.x ?? width / 2, p.y ?? height / 2];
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
export function spread(points: XY[], gap: number): XY[] {
  const out = points.map((p) => [...p] as XY);
  for (let round = 0; round < 12; round++) {
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const [dx, dy] = [out[j][0] - out[i][0], out[j][1] - out[i][1]];
      const d = Math.hypot(dx, dy);
      if (d >= gap) continue;
      const [ux, uy] = d ? [dx / d, dy / d] : [1, 0];
      const push = (gap - d) / 2;
      out[i][0] -= ux * push; out[i][1] -= uy * push; out[j][0] += ux * push; out[j][1] += uy * push;
    }
  }
  return out;
}

const REACH = 4;
/** Which part is under a press: the nearest to the eye that has anything drawn there. Pictures are rectangles to the browser, so this looks at the paint itself. */
export async function partAt([x, y]: XY, parts: { url: string; spot: XY; pose: Pose }[], width: number, height: number): Promise<number> {
  const canvas = document.createElement("canvas");
  const side = REACH * 2 + 1;
  canvas.width = canvas.height = side;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  for (let i = parts.length - 1; i >= 0; i--) {
    const { url, spot, pose } = parts[i];
    if (!url || pose.opacity < 0.1) continue;
    const picture = new Image();
    picture.src = url;
    await picture.decode();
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
