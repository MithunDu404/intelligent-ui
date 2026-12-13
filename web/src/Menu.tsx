import { useEffect, useRef, useState, type ReactNode } from "react";

/** A "More" button and the few buttons behind it. Closes on a choice, a click elsewhere or Esc. */
export function Menu({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current!.querySelector<HTMLButtonElement>(".menu button")?.focus();
    const away = (e: PointerEvent) => { if (!box.current!.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  return (
    <span ref={box} className="menu-box" onKeyDown={(e) => { if (open && e.key === "Escape") { e.stopPropagation(); setOpen(false); button.current!.focus(); } }}
      onBlur={(e) => { if (open && e.relatedTarget && !box.current!.contains(e.relatedTarget)) setOpen(false); }}>
      <button ref={button} type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{label}</button>
      {open && <span className="menu" onClick={() => { setOpen(false); button.current!.focus(); }}>{children}</span>}
    </span>
  );
}
