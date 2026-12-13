import { useLayoutEffect, useRef } from "react";
import katex from "katex";
import { CURVE, MS, still } from "../motion.ts";
import { usePicking } from "../pick.ts";
import { Sideways } from "../Sideways.tsx";
import type { Math as Spec } from "../visual-spec.gen.ts";

export default function MathView({ spec, streaming = false }: { spec: Spec; streaming?: boolean }) {
  const last = useRef("");
  // trust: false (the default) blocks \href, \includegraphics and other commands that load or link things.
  try { last.current = katex.renderToString(spec.latex, { displayMode: true, throwOnError: true, trust: false }); }
  catch (e) { if (!streaming) throw e; }   // half a formula is normal while it is being written: keep the last whole one
  const { live } = usePicking();
  const el = useRef<HTMLDivElement>(null);
  const written = useRef(0);
  const html = last.current;
  useLayoutEffect(() => {
    const width = el.current!.querySelector(".katex-html")?.getBoundingClientRect().width ?? 0;
    const from = written.current;
    written.current = width;
    if (live && width > from + 1 && !still()) {
      el.current!.animate([{ clipPath: `inset(-20px calc(100% - ${from}px) -20px 0)` }, { clipPath: `inset(-20px calc(100% - ${width}px) -20px 0)` }], { duration: MS.move, easing: CURVE.move });
    }
  }, [html]);   // eslint-disable-line react-hooks/exhaustive-deps
  return <Sideways className="math" label="Formula"><div ref={el} dangerouslySetInnerHTML={{ __html: html }} /></Sideways>;
}
