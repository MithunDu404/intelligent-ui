import { fontFiles } from "./fonts.ts";
import { CHART_COLORS, FONT, type Theme } from "./theme.ts";

const SCALE = 2;
const PAD = 40;
const COPIED = ["fill", "stroke", "stroke-width", "stroke-dasharray", "stroke-linejoin", "stroke-linecap", "stroke-opacity", "paint-order", "opacity", "fill-opacity", "color", "font-family", "font-size", "font-weight", "font-stretch",
  "text-anchor", "dominant-baseline", "text-align", "line-height", "display", "white-space", "background-color", "filter"];

const dataUrl = (type: string, bytes: ArrayBuffer) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result as string); r.onerror = () => reject(r.error);
  r.readAsDataURL(new Blob([bytes], { type }));
});

/** The drawing on its own: page styles written onto each shape, and the font inside the file. */
async function standalone(svg: SVGSVGElement, width: number, height: number): Promise<string> {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const [from, to] = [[svg, ...svg.querySelectorAll("*")], [copy, ...copy.querySelectorAll("*")]] as [Element[], (SVGElement | HTMLElement)[]];
  from.forEach((el, i) => {
    const style = getComputedStyle(el);
    for (const p of COPIED) to[i].style?.setProperty(p, style.getPropertyValue(p));
  });
  copy.setAttribute("width", String(width)); copy.setAttribute("height", String(height));
  copy.style.maxWidth = "none";
  const faces = await Promise.all((await fontFiles(svg.textContent ?? "")).map(async (f) =>
    `@font-face{font-family:"Anek Devanagari Variable";src:url(${await dataUrl("font/woff2", f.data)});font-weight:${f.descriptors.weight};unicode-range:${f.descriptors.unicodeRange}}`));
  const css = document.createElementNS("http://www.w3.org/2000/svg", "style");
  css.textContent = faces.join("");
  copy.prepend(css);
  return new XMLSerializer().serializeToString(copy);
}

/** The colours beside a drawing and what they mean, read from the page: names with a dot, or a band with numbers below it. */
interface Key { band?: string[]; items: { color?: string; text: string }[] }
function keyOf(svg: SVGSVGElement): Key | null {
  const box = svg.closest(".figure")?.querySelector(".network-key, .molecule-colors, .globe-key");
  if (!box) return null;
  const band = box.querySelector<HTMLElement>("[data-colors]")?.dataset.colors?.split(",");
  return { band, items: band ? [...box.querySelectorAll("span:not([data-colors])")].map((s) => ({ text: s.textContent! })) : [...box.querySelectorAll("li")].map((li) => ({ color: getComputedStyle(li.querySelector("i")!).backgroundColor, text: li.textContent! })) };
}
const ROW = 24;
const BAND = 320;
/** Draws it, or only says how high it is. */
function drawKey(ctx: CanvasRenderingContext2D, key: Key, width: number, top: number, color: string, draw: boolean): number {
  ctx.font = `400 14px ${FONT}`;
  if (key.band) {
    const wide = Math.min(BAND, width);
    if (draw) {
      const fill = ctx.createLinearGradient(PAD, 0, PAD + wide, 0);
      key.band.forEach((c, i) => fill.addColorStop(i / (key.band!.length - 1), c));
      ctx.fillStyle = fill; ctx.fillRect(PAD, top, wide, 8);
      ctx.fillStyle = color;
      key.items.forEach(({ text }, i) => { ctx.textAlign = (["left", "center", "right"] as const)[key.items.length > 1 ? i : 1]; ctx.fillText(text, PAD + (wide * (key.items.length > 1 ? i : 1)) / 2, top + 25); });
      ctx.textAlign = "left";
    }
    return ROW + 14;
  }
  let [x, y] = [0, 0];
  for (const { color: dot, text } of key.items) {
    const wide = 18 + ctx.measureText(text).width;
    if (x && x + wide > width) { x = 0; y += ROW; }
    if (draw) { ctx.fillStyle = dot!; ctx.beginPath(); ctx.arc(PAD + x + 6, top + y + 9, 6, 0, 2 * Math.PI); ctx.fill(); ctx.fillStyle = color; ctx.fillText(text, PAD + x + 18, top + y + 14); }
    x += wide + 22;
  }
  return y + ROW + 6;
}

interface Caption { title: string; unit?: string | null; source: string; theme: Theme }

export function titleFit(width: number, titleW: number, unitW: number) {
  if (!unitW) return { titleMax: Math.min(titleW, width), unitMax: 0, unitX: 0 };
  const avail = Math.max(0, width - 10);
  const unitMax = titleW + unitW <= avail ? unitW : Math.min(unitW, Math.max(avail * 0.35, avail - titleW));
  const titleMax = Math.min(titleW, avail - unitMax);
  return { titleMax, unitMax, unitX: titleMax + 10 };
}

async function imageOf(svg: SVGSVGElement, width: number, height: number): Promise<HTMLImageElement> {
  const picture = new Image();
  picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(await standalone(svg, width, height))}`;
  await picture.decode();
  return picture;
}

/** A drawn visual as a PNG, with its title above and where it came from below. */
async function png(svg: SVGSVGElement, { title, unit, source, theme }: Caption): Promise<Blob> {
  const { width, height } = svg.getBoundingClientRect();
  const picture = await imageOf(svg, width, height);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const c = CHART_COLORS[theme];
  const key = keyOf(svg);
  const keyHigh = key ? drawKey(ctx, key, width, 0, c.text, false) : 0;
  canvas.width = (width + 2 * PAD) * SCALE; canvas.height = (height + keyHigh + 2 * PAD + 76) * SCALE;
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = c.page; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = `600 22px ${FONT}`;
  const titleW = ctx.measureText(title).width;
  ctx.font = `400 16px ${FONT}`;
  const unitW = unit ? ctx.measureText(unit).width : 0;
  const { titleMax, unitMax, unitX } = titleFit(width, titleW, unitW);
  ctx.fillStyle = c.text; ctx.font = `600 22px ${FONT}`; ctx.fillText(title, PAD, PAD + 16, titleMax);
  if (unit) { ctx.fillStyle = c.muted; ctx.font = `400 16px ${FONT}`; ctx.fillText(unit, PAD + unitX, PAD + 16, unitMax); }
  const under = svg.parentElement!.querySelector<HTMLCanvasElement>(":scope > canvas");   // a 3D view is drawn there
  if (under) ctx.drawImage(under, PAD, PAD + 36, width, height);
  ctx.drawImage(picture, PAD, PAD + 36, width, height);
  if (key) drawKey(ctx, key, width, PAD + 36 + height + 14, c.text, true);
  ctx.fillStyle = c.muted; ctx.font = `400 14px ${FONT}`; ctx.fillText(source, PAD, PAD + 36 + height + keyHigh + 30, width);

  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("the browser could not make the picture");
  return blob;
}

/** Only the picture, as base64 PNG at its size on the page, for Gemini Decision to look at. */
export async function pictureOf(svg: SVGSVGElement, theme: Theme): Promise<string> {
  const { width, height } = svg.getBoundingClientRect();
  const picture = await imageOf(svg, width, height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width); canvas.height = Math.ceil(height);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = CHART_COLORS[theme].page; ctx.fillRect(0, 0, width, height);
  ctx.drawImage(picture, 0, 0, width, height);
  return canvas.toDataURL("image/png").split(",")[1];
}

export const saveImage = async (svg: SVGSVGElement, caption: Caption) => download(await png(svg, caption), caption.title, "png");
/** The clipboard takes a promise, so the copy still counts as part of the click that asked for it. */
export const copyImage = (svg: SVGSVGElement, caption: Caption) => navigator.clipboard.write([new ClipboardItem({ "image/png": png(svg, caption) })]);

/** Phones hand a picture to other apps. */
export const canShare = () => matchMedia("(pointer: coarse)").matches && !!navigator.canShare?.({ files: [new File([""], "a.png", { type: "image/png" })] });
export async function shareImage(svg: SVGSVGElement, caption: Caption) {
  await navigator.share({ files: [new File([await png(svg, caption)], `${fileName(caption.title)}.png`, { type: "image/png" })] });
}

const fileName = (title: string) => title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "visual";
export function download(blob: Blob, title: string, kind: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${fileName(title)}.${kind}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
