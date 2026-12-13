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
    `@font-face{font-family:"Anek Devanagari Variable";src:url(${await dataUrl("font/woff2", f.data)});font-weight:${f.descriptors.weight};font-stretch:${f.descriptors.stretch};unicode-range:${f.descriptors.unicodeRange}}`));
  const css = document.createElementNS("http://www.w3.org/2000/svg", "style");
  css.textContent = faces.join("");
  copy.prepend(css);
  return new XMLSerializer().serializeToString(copy);
}

interface Caption { title: string; unit?: string | null; source: string; theme: Theme }

/** A drawn visual as a PNG, with its title above and where it came from below. */
async function png(svg: SVGSVGElement, { title, unit, source, theme }: Caption): Promise<Blob> {
  const { width, height } = svg.getBoundingClientRect();
  const picture = new Image();
  picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(await standalone(svg, width, height))}`;
  await picture.decode();

  const canvas = document.createElement("canvas");
  canvas.width = (width + 2 * PAD) * SCALE; canvas.height = (height + 2 * PAD + 76) * SCALE;
  const ctx = canvas.getContext("2d")!;
  const c = CHART_COLORS[theme];
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = c.page; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = c.text; ctx.font = `600 22px ${FONT}`; ctx.fillText(title, PAD, PAD + 16, width);
  if (unit) { const x = PAD + ctx.measureText(title).width + 10; ctx.fillStyle = c.muted; ctx.font = `400 16px ${FONT}`; ctx.fillText(unit, x, PAD + 16); }
  const under = svg.parentElement!.querySelector<HTMLCanvasElement>(":scope > canvas");   // a 3D view is drawn there
  if (under) ctx.drawImage(under, PAD, PAD + 36, width, height);
  ctx.drawImage(picture, PAD, PAD + 36, width, height);
  ctx.fillStyle = c.muted; ctx.font = `400 14px ${FONT}`; ctx.fillText(source, PAD, PAD + 36 + height + 30, width);

  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("the browser could not make the picture");
  return blob;
}

export const saveImage = async (svg: SVGSVGElement, caption: Caption) => download(await png(svg, caption), caption.title, "png");
/** The clipboard takes a promise, so the copy still counts as part of the click that asked for it. */
export const copyImage = (svg: SVGSVGElement, caption: Caption) => navigator.clipboard.write([new ClipboardItem({ "image/png": png(svg, caption) })]);

export function download(blob: Blob, title: string, kind: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "visual"}.${kind}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
