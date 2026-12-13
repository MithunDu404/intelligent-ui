import { useCallback, useEffect, useRef, useState } from "react";

const GAP = 20;
const END = "end";

/** Keeps the page on a message, or at the end, while what is above or below it changes size, until the user scrolls.
 *  `more` is true when there is something below the window. */
export function useScroll() {
  const [list, setList] = useState<HTMLElement | null>(null);
  const [end, setEnd] = useState<HTMLElement | null>(null);
  const [more, setMore] = useState(false);
  const held = useRef<number | typeof END | null>(null);

  const settle = useCallback(() => {
    if (held.current === null) return;
    if (held.current === END) return window.scrollTo({ top: document.documentElement.scrollHeight });
    const el = document.getElementById(`turn-${held.current}`);
    const bar = document.querySelector(".bar")?.clientHeight ?? 0;
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - bar - GAP });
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

  useEffect(() => {
    if (!end) return setMore(false);
    const io = new IntersectionObserver(([e]) => setMore(!e.isIntersecting && e.boundingClientRect.top > 0), { rootMargin: "0px 0px 60px 0px" });
    io.observe(end);
    return () => io.disconnect();
  }, [end]);

  return { list: setList, end: setEnd, more, holdAt };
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
