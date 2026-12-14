import { useEffect, useState, type PointerEvent } from "react";
import { partsOf } from "./edit-spec.ts";
import type { AnySpec } from "./spec-text.ts";

/** A part of a visual that the words next to it name, or whose number they give. */
export interface Said { item: string; part: string }
interface Place extends Said { from: number; to: number }

const inWord = (ch: string | undefined) => !!ch && /[\p{L}\p{M}\p{N}]/u.test(ch);

/** Where `text` speaks of a part. A number two parts share says nothing about either. */
export function placesIn(text: string, visuals: { id: string; spec: AnySpec }[]): Place[] {
  const names = new Map<string, Said>();
  const values = new Map<string, Said | null>();
  for (const { id, spec } of visuals) {
    const percent = "unit" in spec && !!spec.unit?.includes("%");
    for (const { name, value } of partsOf(spec)) {
      const said = { item: id, part: name };
      if (name.length > 1 && !names.has(name)) names.set(name, said);
      if (value !== undefined) { const key = `${Math.abs(value)}${percent ? "%" : ""}`; values.set(key, values.has(key) ? null : said); }
    }
  }
  const out: Place[] = [];
  const free = (from: number, to: number) => out.every((p) => to <= p.from || from >= p.to);
  for (const [name, said] of [...names].sort(([a], [b]) => b.length - a.length)) {
    for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
      const to = at + name.length;
      if (!inWord(text[at - 1]) && !inWord(text[to]) && free(at, to)) out.push({ ...said, from: at, to });
    }
  }
  for (const m of text.matchAll(/(?<![\p{L}\p{N}.,])\d[\d,]*(?:\.\d+)?(?![\p{L}\p{N}])(\s?%)?/gu)) {
    const said = values.get(`${Number(m[0].replace(/[,%\s]/g, ""))}${m[1] ? "%" : ""}`);
    const digits = m[0].slice(0, m[0].length - (m[1]?.length ?? 0)).replace(/,$/, "");
    if (said && free(m.index, m.index + digits.length)) out.push({ ...said, from: m.index, to: m.index + digits.length });
  }
  return out;
}

interface Found extends Said { range: Range }

function look(el: HTMLElement, visuals: { id: string; spec: AnySpec }[]): Found[] {
  const found: Found[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    for (const { item, part, from, to } of placesIn(node.data, visuals)) {
      const range = new Range();
      range.setStart(node, from); range.setEnd(node, to);
      found.push({ item, part, range });
    }
  }
  return found;
}

const unmark = () => { if ("highlights" in CSS) CSS.highlights.delete("said"); };

/** Pointing at a number or a name in a reply marks its part in the visual. */
export function useSaid(visuals: { id: string; spec: AnySpec }[]) {
  const [said, setSaid] = useState<Said | null>(null);
  const [found, setFound] = useState<Found[] | null>(null);
  useEffect(() => () => unmark(), []);
  const leave = () => { setFound(null); setSaid(null); unmark(); };
  const on = !visuals.length ? {} : {
    onPointerLeave: leave,
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (e.pointerType === "touch") return;
      const all = found ?? look(e.currentTarget, visuals);
      if (!found) { setFound(all); if ("highlights" in CSS) CSS.highlights.set("said", new Highlight(...all.map((f) => f.range))); }
      const here = all.find(({ range }) => [...range.getClientRects()].some((r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom));
      if (here?.part !== said?.part || here?.item !== said?.item) setSaid(here ?? null);
    },
  };
  return { said, on };
}
