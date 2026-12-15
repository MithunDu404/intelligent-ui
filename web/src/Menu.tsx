import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Icon, IconButton, type IconName } from "./icons.tsx";
import { swipeAway } from "./swipe.ts";

const EDGE = 8;
const GAP = 4;
const FAR = 40;   // the page has scrolled away from under it

/** One line of a menu. */
export function Choice({ icon, danger = false, className = "", children, ...rest }: { icon: IconName; danger?: boolean; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...rest} className={`${danger ? "choice-danger " : ""}${className}`.trim()}><Icon name={icon} /><span>{children}</span></button>;
}

/** The three dots and what is behind them: next to the button, or on a phone a sheet from the bottom. `about` names there what it is for. */
export function Menu({ label, about, children }: { label: string; about?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const wasOpen = useRef(false);   // pressing the button of an open menu closes it, which the browser does by itself
  const button = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const close = () => list.current?.hidePopover();

  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !el) return;
    el.showPopover();
    if (getComputedStyle(el).bottom !== "0px") {
      const at = button.current!.getBoundingClientRect();
      const { width, height } = el.getBoundingClientRect();
      el.style.left = `${Math.max(EDGE, Math.min(at.right - width, document.documentElement.clientWidth - width - EDGE))}px`;
      el.style.top = `${at.bottom + GAP + height > window.innerHeight - EDGE ? Math.max(EDGE, at.top - GAP - height) : at.bottom + GAP}px`;
    }
    el.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    const el = list.current;
    if (!open || !el) return;
    const closed = (e: Event) => { if ((e as ToggleEvent).newState === "closed") setOpen(false); };
    const still = swipeAway(el, "down", close);
    const { top } = button.current!.getBoundingClientRect();
    const scrolled = () => { if (Math.abs(button.current!.getBoundingClientRect().top - top) > FAR) close(); };
    el.addEventListener("toggle", closed);
    window.addEventListener("scroll", scrolled, { capture: true, passive: true });
    return () => { still(); el.removeEventListener("toggle", closed); window.removeEventListener("scroll", scrolled, { capture: true }); };
  }, [open]);

  return (
    <span ref={button} className="menu-box">
      <IconButton icon="more" label={label} aria-expanded={open} onPointerDown={() => { wasOpen.current = open; }}
        onClick={() => { if (!wasOpen.current) setOpen(true); wasOpen.current = false; }} />
      {open && (
        <div ref={list} popover="auto" className="menu" onClick={(e) => { if ((e.target as HTMLElement).closest("button")) close(); }}
          onKeyDown={(e) => {
            const to = { ArrowDown: 1, ArrowUp: -1 }[e.key];
            if (!to) return;
            e.preventDefault();
            const all = [...list.current!.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
            if (!all.length) return;
            all[(all.indexOf(document.activeElement as HTMLButtonElement) + to + all.length) % all.length].focus();
          }}>
          {about && <p className="menu-about">{about}</p>}
          {children}
        </div>
      )}
    </span>
  );
}
