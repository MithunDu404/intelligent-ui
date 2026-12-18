import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FONT } from "./theme.ts";

/** A box and how wide it is, for drawings that the app lays out itself. */
export function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current!;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

export function useWindowHeight(): number {
  const [height, setHeight] = useState(() => window.innerHeight);
  useEffect(() => {
    const onResize = () => setHeight(window.innerHeight);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return height;
}

/** Asks for one drawing on the next frame, however often it is called before that. */
export function useNextFrame(draw: { current: () => void }): () => void {
  const asked = useRef(0);
  useEffect(() => () => cancelAnimationFrame(asked.current), []);
  return useRef(() => { cancelAnimationFrame(asked.current); asked.current = requestAnimationFrame(() => draw.current()); }).current;
}

/** Two fingers: the middle between them and how far they are apart. */
export const pinched = ([a, b]: { x: number; y: number }[]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dist: Math.hypot(b.x - a.x, b.y - a.y) || 1 });

let pen: CanvasRenderingContext2D | undefined;
/** How wide a line of text is, in px. */
export function measure(text: string, weight = 500, size = 14): number {
  pen ??= document.createElement("canvas").getContext("2d")!;
  pen.font = `${weight} ${size}px ${FONT}`;
  return pen.measureText(text).width;
}
