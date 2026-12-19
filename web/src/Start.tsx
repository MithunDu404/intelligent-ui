import { useEffect, useRef, useSyncExternalStore } from "react";
import { useReducedMotion } from "voice-agent/react";
import { COUNT, handle, HIGH, WIDE, type Ink, type Note } from "./figures.ts";
import { Kind } from "./icons.tsx";
import { langOf } from "./entries.ts";
import type { KindHint } from "./text-client.ts";

const STAYS = 7000;
const INKS: Record<"light" | "dark", Ink> = {
  light: { sea: "#cbe5df", land: "#0d7773", soft: "#a8d8d0", sun: "#ff5a24", ink: "#06282e", page: "#fff3df" },
  dark: { sea: "#262320", land: "#86b8b1", soft: "#4d6663", sun: "#ff6a35", ink: "#f4efe6", page: "#171614" },
};

// A browser that can't hand a canvas to a worker draws on the main thread, with the same code.
const SPLIT = typeof OffscreenCanvas !== "undefined" && typeof HTMLCanvasElement !== "undefined" && "transferControlToOffscreen" in HTMLCanvasElement.prototype;
let worker: Worker | undefined;
const handed = new WeakSet<HTMLCanvasElement>();
function tell(note: Note, transfer: Transferable[] = []) {
  if (!SPLIT) return handle(note);
  if (!worker) {
    worker = new Worker(new URL("./figures.worker.ts", import.meta.url), { type: "module" });
    worker.onerror = (e) => { throw new Error(`The start page's picture can't be drawn: ${e.message}`); };
  }
  worker.postMessage(note, transfer);
}
function hand(canvas: HTMLCanvasElement) {
  if (handed.has(canvas)) return;
  handed.add(canvas);
  const paper = SPLIT ? canvas.transferControlToOffscreen() : canvas;
  tell({ kind: "paper", paper }, SPLIT ? [paper as OffscreenCanvas] : []);
}

let [at, held] = [0, false];
const watching = new Set<() => void>();
function show(figure: number) { at = figure; watching.forEach((f) => f()); }
const watch = (f: () => void) => { watching.add(f); return () => { watching.delete(f); }; };
const useShown = () => useSyncExternalStore(watch, () => at);

/** What the app can draw, one thing after another, growing out of the text box. */
export function Living() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [still, figure] = [useReducedMotion(), useShown()];

  useEffect(() => {
    const el = canvas.current!;
    hand(el);
    const size = new ResizeObserver(() => tell({ kind: "size", width: el.clientWidth, ratio: Math.min(2, window.devicePixelRatio || 1) }));
    size.observe(el);
    return () => size.disconnect();
  }, []);
  useEffect(() => {
    const ink = () => tell({ kind: "ink", ink: INKS[document.documentElement.dataset.theme === "dark" ? "dark" : "light"] });
    ink();
    const theme = new MutationObserver(ink);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => theme.disconnect();
  }, []);
  useEffect(() => tell({ kind: "show", figure }), [figure]);
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => tell({ kind: "run", on: e!.isIntersecting, still }));
    seen.observe(canvas.current!);
    const next = setInterval(() => { if (!held && !still && !document.hidden) show((at + 1) % COUNT); }, STAYS);
    return () => { seen.disconnect(); clearInterval(next); tell({ kind: "run", on: false, still }); };
  }, [still]);

  return <canvas ref={canvas} className="living" style={{ aspectRatio: `${WIDE} / ${HIGH + 24}` }} aria-hidden="true" />;
}

/** The example questions, in the order of the figures. Pointing at one shows its figure. */
export function Examples({ examples, onAsk }: { examples: { text: string; kind: KindHint }[]; onAsk: (text: string, kind: KindHint) => void }) {
  const figure = useShown();
  const hold = (i: number) => { held = true; show(i); };
  const free = () => { held = false; };
  useEffect(() => free, []);
  return (
    <ul aria-label="Examples" className="chips">
      {examples.map(({ text, kind }, i) => (
        <li key={text}><button type="button" lang={langOf(text)} data-on={i === figure || undefined} onPointerEnter={() => hold(i)} onPointerLeave={free} onFocus={() => hold(i)} onBlur={free}
          onClick={() => onAsk(text, kind)}><Kind of={kind} /><span>{text}</span></button></li>
      ))}
    </ul>
  );
}
