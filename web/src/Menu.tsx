import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

const EDGE = 8;

/** A "More" button and the few buttons behind it. Closes on a choice, a click elsewhere or Esc. */
export function Menu({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // It opens upwards and to the left. Where there is no room for that, it turns round.
  useLayoutEffect(() => {
    const el = open && box.current!.querySelector<HTMLElement>(".menu");
    if (!el) return;
    const { left, top } = el.getBoundingClientRect();
    if (left < EDGE) Object.assign(el.style, { right: "auto", left: "0" });
    if (top < (document.querySelector(".bar")?.getBoundingClientRect().bottom ?? 0) + EDGE) Object.assign(el.style, { bottom: "auto", top: "calc(100% + 6px)" });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    box.current!.querySelector<HTMLButtonElement>(".menu button")?.focus();
    const away = (e: PointerEvent) => { if (!box.current!.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  return (
    <span ref={box} className="menu-box" onKeyDown={(e) => {
      if (!open) return;
      if (e.key === "Escape") { e.stopPropagation(); setOpen(false); button.current!.focus(); }
      const to = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!to) return;
      e.preventDefault();
      const all = [...box.current!.querySelectorAll<HTMLButtonElement>(".menu button")];
      all[(all.indexOf(document.activeElement as HTMLButtonElement) + to + all.length) % all.length].focus();
    }}
      onBlur={(e) => { if (open && e.relatedTarget && !box.current!.contains(e.relatedTarget)) setOpen(false); }}>
      <button ref={button} type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{label}</button>
      {open && <span className="menu" onClick={() => { setOpen(false); button.current!.focus(); }}>{children}</span>}
    </span>
  );
}
