import { useEffect, useRef, useState, type ReactNode } from "react";

/** A box that scrolls sideways when its content is too wide. It fades at the edge that has more, and takes keyboard focus only then. */
export function Sideways({ className, label, children }: { className: string; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  useEffect(() => {
    const el = ref.current!;
    let gone = false;
    const check = () => {
      if (gone) return;
      // Parts on their way to their place can stick out for a moment.
      const moving = el.getAnimations({ subtree: true }).filter((a) => a.playState === "running" && Number.isFinite(a.effect?.getComputedTiming().endTime));
      if (moving.length) return void Promise.allSettled(moving.map((a) => a.finished)).then(check);
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setMore((was) => (was.left === left && was.right === right ? was : { left, right }));
    };
    const ro = new ResizeObserver(check);
    ro.observe(el);
    for (const child of el.children) ro.observe(child);
    el.addEventListener("scroll", check, { passive: true });
    return () => { gone = true; ro.disconnect(); el.removeEventListener("scroll", check); };
  }, []);
  const scrolls = more.left || more.right;
  return (
    <div ref={ref} className={`sideways ${className}${more.left ? " more-left" : ""}${more.right ? " more-right" : ""}`}
      {...(scrolls && { tabIndex: 0, role: "region", "aria-label": `${label}, scrolls sideways` })}>{children}</div>
  );
}
