import { useCallback, useEffect, useRef, useState } from "react";

const GAP = 20;
const END = "end";

/** Where something stands in the page, wherever it is being shown while it travels there. */
function topOf(el: HTMLElement): number {
  let top = 0;
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) top += e.offsetTop;
  return top;
}

/** Keeps the page on a message, or at the end, while what is above or below it changes size, until the user scrolls.
 *  `more` is true when there is something below the window. */
export function useScroll() {
  const [list, setList] = useState<HTMLElement | null>(null);
  const [end, setEnd] = useState<HTMLElement | null>(null);
  const [more, setMore] = useState(false);
  const endNow = useRef<HTMLElement | null>(null);
  const held = useRef<number | typeof END | null>(null);

  const settle = useCallback(() => {
    if (held.current === null) return;
    if (held.current === END) return window.scrollTo({ top: (endNow.current ? topOf(endNow.current) : 0) + (document.querySelector<HTMLElement>(".dock")?.offsetHeight ?? 0) + 1 - window.innerHeight });
    const el = document.getElementById(`turn-${held.current}`);
    const bar = document.querySelector(".bar")?.clientHeight ?? 0;
    if (el) window.scrollTo({ top: topOf(el) - bar - GAP });
  }, []);
  const holdAt = useCallback((to: number | typeof END | null) => { held.current = to; settle(); }, [settle]);

  useEffect(() => {
    if (!list) return;
    const ro = new ResizeObserver(settle);
    ro.observe(list);
    const free = () => { held.current = null; };
    const kinds = ["wheel", "touchmove", "keydown", "mousedown"];
    for (const k of kinds) window.addEventListener(k, free, { passive: true });
    return () => { ro.disconnect(); for (const k of kinds) window.removeEventListener(k, free); };
  }, [list, settle]);

  const atEnd = useCallback((el: HTMLElement | null) => { endNow.current = el; setEnd(el); }, []);
  useEffect(() => {
    if (!end) return setMore(false);
    const io = new IntersectionObserver(([e]) => setMore(!e.isIntersecting && e.boundingClientRect.top > 0), { rootMargin: "0px 0px 60px 0px" });
    io.observe(end);
    return () => io.disconnect();
  }, [end]);

  return { list: setList, end: atEnd, more, holdAt, settle };
}

/** The ids of the visuals in the window, the one filling most of it first. */
export function visualsInView(): string[] {
  const seen = [...document.querySelectorAll<HTMLElement>(".figure")].map((el) => {
    const { top, bottom, height } = el.getBoundingClientRect();
    const shown = Math.min(bottom, window.innerHeight) - Math.max(top, 0);
    return { id: el.querySelector("[id^='figure-']")!.id.slice(7), part: shown / Math.min(height, window.innerHeight), shown };
  });
  return seen.filter((s) => s.part > 0.4).sort((a, b) => b.shown - a.shown).map((s) => s.id);
}
