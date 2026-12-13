import { useId, useState, type KeyboardEvent } from "react";
import { partLabel, type Part } from "./edit-spec.ts";
import type { AnySpec } from "./spec-text.ts";
import { usePicking } from "./pick.ts";

/** The parts of a drawing as a list, for keyboards and screen readers. It shows only while it has the focus. */
export function PickList({ parts, label, spec }: { parts: Part[]; label: string; spec?: AnySpec }) {
  const { picked, toggle } = usePicking();
  const id = useId();
  const [at, setAt] = useState(0);
  if (!toggle || !parts.length) return null;
  const now = Math.min(at, parts.length - 1);
  function onKey(e: KeyboardEvent) {
    const to = { ArrowRight: now + 1, ArrowDown: now + 1, ArrowLeft: now - 1, ArrowUp: now - 1, Home: 0, End: parts.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); setAt((to + parts.length) % parts.length); }
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle!(parts[now].name, e.shiftKey); }
  }
  return (
    <div className="pick-list" role="listbox" aria-multiselectable="true" aria-label={`Parts of ${label}`} tabIndex={0} aria-activedescendant={`${id}-${now}`} onKeyDown={onKey}>
      {parts.map((p, i) => (
        <span key={i} id={`${id}-${i}`} role="option" aria-selected={picked.includes(p.name)} className={i === now ? undefined : "sr-only"} onClick={() => toggle(p.name)}>
          {partLabel(spec, [p.name])}</span>
      ))}
      <span className="quiet" aria-hidden="true">Arrow keys to move, Enter to {picked.includes(parts[now].name) ? "drop it" : "pick it"}</span>
    </div>
  );
}
