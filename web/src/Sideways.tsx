import { useEffect, useRef, useState, type ReactNode } from "react";

/** A box that scrolls sideways when its content is too wide. It fades at the edge that has more, and takes keyboard focus only then. */
export function Sideways({ className, label, children }: { className: string; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  useEffect(() => {
    const el = ref.current!;
    const check = () => {
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setMore((was) => (was.left === left && was.right === right ? was : { left, right }));
    };
    const ro = new ResizeObserver(check);
    ro.observe(el);
    for (const child of el.children) ro.observe(child);
    el.addEventListener("scroll", check, { passive: true });
    return () => { ro.disconnect(); el.removeEventListener("scroll", check); };
  }, []);
  const scrolls = more.left || more.right;
  return (
    <div ref={ref} className={`sideways ${className}${more.left ? " more-left" : ""}${more.right ? " more-right" : ""}`}
      {...(scrolls && { tabIndex: 0, role: "region", "aria-label": `${label}, scrolls sideways` })}>{children}</div>
  );
}
