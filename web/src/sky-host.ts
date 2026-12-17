import { handle, type Ink, type Note, type Paper } from "./sky-paint.ts";

// A browser that can't hand a canvas to a worker draws on the main thread, with the same code.
const SPLIT = typeof OffscreenCanvas !== "undefined" && "transferControlToOffscreen" in HTMLCanvasElement.prototype;
let worker: Worker | undefined;
const handed = new WeakSet<HTMLCanvasElement>();

/** Sends a note to whatever draws the sky. */
export function tell(n: Note, transfer: Transferable[] = []) {
  if (!SPLIT) return handle(n);
  if (!worker) {
    worker = new Worker(new URL("./sky.worker.ts", import.meta.url), { type: "module" });
    worker.onerror = (e) => { throw new Error(`The sky can't be drawn: ${e.message}`); };
  }
  worker.postMessage(n, transfer);
}

/** The canvas to send in a note, the first time only: a canvas is handed over once, and the worker keeps it. */
export function paper(canvas: HTMLCanvasElement): [Paper | undefined, Transferable[]] {
  if (!SPLIT) return [canvas, []];
  if (handed.has(canvas)) return [undefined, []];
  handed.add(canvas);
  const off = canvas.transferControlToOffscreen();
  return [off, [off]];
}

let watching = false;
/** The colours of the dust, read again whenever the theme changes. */
export function watchInk() {
  if (watching) return;
  watching = true;
  const send = () => {
    const css = getComputedStyle(document.documentElement), v = (name: string) => css.getPropertyValue(name).trim();
    const ink: Ink = { dust: v("--dust"), mote: v("--mote"), edge: v("--mote-edge"), glow: v("--mote-glow"), speck: v("--speck"), speckGlow: Number(v("--speck-glow")) || 0, speckBokeh: Number(v("--speck-bokeh")) || 0,
      haze: [v("--haze-1"), v("--haze-2")], hazeA: Number(v("--haze-a")) || 0, beam: document.documentElement.dataset.theme === "dark" ? 0 : Number(v("--beam")) || 0 };
    tell({ kind: "ink", ink });
  };
  send();
  new MutationObserver(send).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
}
