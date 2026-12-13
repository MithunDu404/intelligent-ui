import { useLayoutEffect, useRef, useState } from "react";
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

let pen: CanvasRenderingContext2D | undefined;
/** How wide a line of text is, in px. */
export function measure(text: string, weight = 500, size = 14): number {
  pen ??= document.createElement("canvas").getContext("2d")!;
  pen.font = `${weight} ${size}px ${FONT}`;
  return pen.measureText(text).width;
}
