import { useRef } from "react";
import katex from "katex";
import { Sideways } from "../Sideways.tsx";
import type { Math as Spec } from "../visual-spec.gen.ts";

export default function MathView({ spec, streaming = false }: { spec: Spec; streaming?: boolean }) {
  const last = useRef("");
  // trust: false (the default) blocks \href, \includegraphics and other commands that load or link things.
  try { last.current = katex.renderToString(spec.latex, { displayMode: true, throwOnError: true, trust: false }); }
  catch (e) { if (!streaming) throw e; }   // half a formula is normal while it is being written: keep the last whole one
  return <Sideways className="math" label="Formula"><div dangerouslySetInnerHTML={{ __html: last.current }} /></Sideways>;
}
