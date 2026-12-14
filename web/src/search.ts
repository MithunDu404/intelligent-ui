import type { Entry, Item } from "./entries.ts";
import { COMPONENT_META } from "./icons.tsx";
import { copyText, type AnySpec } from "./spec-text.ts";

/** Finds answers by every word typed: in the question, the reply, a file's name, or inside a visual. */
export function searcher(query: string, items: Item[], owner: (item: Item) => Entry | undefined): (entry: Entry) => boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const inside = new Map<number, string>();
  for (const it of items) {
    const e = owner(it);
    const label = COMPONENT_META[it.component ?? ""]?.label;
    if (!e || !label || it.removed) continue;
    const data = it.spec && it.component !== "widget" && !it.failed ? copyText(it.spec as AnySpec) : "";
    inside.set(e.order, `${inside.get(e.order) ?? ""} ${label} ${(it.spec as { title?: string } | undefined)?.title ?? ""} ${data}`);
  }
  return (e) => {
    const all = `${e.name ?? ""} ${e.question} ${e.text} ${e.file?.name ?? ""} ${inside.get(e.order) ?? ""}`.toLowerCase();
    return words.every((w) => all.includes(w));
  };
}
