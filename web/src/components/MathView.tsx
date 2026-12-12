import katex from "katex";
import type { Math as Spec } from "../visual-spec.gen.ts";

export default function MathView({ spec }: { spec: Spec }) {
  // trust: false (the default) blocks \href, \includegraphics and other commands that load or link things.
  const html = katex.renderToString(spec.latex, { displayMode: true, throwOnError: false, trust: false });
  return <div className="math" role="math" aria-label={spec.latex} dangerouslySetInnerHTML={{ __html: html }} />;
}
