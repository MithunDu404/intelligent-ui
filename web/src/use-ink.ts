import { useLayoutEffect, useRef } from "react";
import { still } from "./motion.ts";

const DRY = [90, 180, 320];   // ms: how long new words stay in each shade, palest first. The shades are ::highlight(ink-…) in styles.css
const wipe = () => DRY.forEach((_, i) => CSS.highlights.delete(`ink-${i}`));

/** New words in a reply start pale and dry to ink. They are coloured where they stand, so the text itself is never held back or touched. */
export function useInk<T extends HTMLElement>(text: string, live: boolean) {
  const el = useRef<T>(null);
  const length = useRef(0);
  const came = useRef<{ from: number; to: number; at: number }[]>([]);
  const next = useRef(0);
  useLayoutEffect(() => {
    const now = el.current!.textContent!.length;
    const from = length.current;
    length.current = now;
    if (!live || now <= from || !("highlights" in CSS) || still()) return;
    came.current.push({ from, to: now, at: performance.now() });
    clearTimeout(next.current);
    const paint = () => {
      const time = performance.now();
      came.current = came.current.filter((c) => time - c.at < DRY.at(-1)!);
      wipe();
      if (!came.current.length || !el.current) return;
      const shades = DRY.map(() => new Highlight());
      const walker = document.createTreeWalker(el.current, NodeFilter.SHOW_TEXT);
      let start = 0;
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        for (const { from, to, at } of came.current) {
          const [a, b] = [Math.max(from - start, 0), Math.min(to - start, node.length)];
          if (a >= b) continue;
          const range = new Range();
          range.setStart(node, a); range.setEnd(node, b);
          shades[DRY.findIndex((d) => time - at < d)].add(range);
        }
        start += node.length;
      }
      shades.forEach((s, i) => { if (s.size) CSS.highlights.set(`ink-${i}`, s); });
      next.current = window.setTimeout(paint, Math.min(...came.current.map((c) => DRY.find((d) => time - c.at < d)! - (time - c.at))));   // when a shade is next due
    };
    paint();
  }, [text, live]);
  useLayoutEffect(() => () => { clearTimeout(next.current); if (came.current.length) wipe(); }, []);
  return el;
}
