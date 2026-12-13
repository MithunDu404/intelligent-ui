import { useRef } from "react";
import { inColour, useColours } from "../CodeBlock.tsx";
import { CannotDraw } from "../kinds.ts";
import { usePicking } from "../pick.ts";
import { Sideways } from "../Sideways.tsx";
import type { Code } from "../visual-spec.gen.ts";

/** Code with numbered lines, some of them explained. A line can be picked, to ask about it. */
export default function CodeView({ spec, streaming }: { spec: Code; streaming: boolean }) {
  const { picked, marked, toggle } = usePicking();
  const lines = useColours(spec.lines.join("\n"), spec.language);
  const box = useRef<HTMLDivElement>(null);
  if (!streaming && !spec.lines.length) throw new CannotDraw("there is no code in it");
  const fits = (n: number) => n >= 1 && n <= spec.lines.length;
  const notes = [...new Set((spec.notes ?? []).map((n) => n.line).filter(fits))].sort((a, b) => a - b).map((line) => ({ line, texts: spec.notes!.filter((n) => n.line === line).map((n) => n.text) }));
  const loose = (spec.notes ?? []).filter((n) => !fits(n.line)).map((n) => n.text);   // about no line that is here, so about all of it
  const on = picked.length ? picked : marked;
  return (
    <div ref={box} className="code" role="group" aria-label={spec.title}>
      <Sideways className="code-lines" label={spec.title}>
        <ol>
          {lines.map((line, i) => {
            const name = `Line ${i + 1}`;
            const noted = notes.some((n) => n.line === i + 1);
            const look = [on.includes(name) && "code-on", noted && "code-noted"].filter(Boolean).join(" ");
            return (
              <li key={i} className={look || undefined}>
                {toggle && !streaming
                  ? <button type="button" className="code-no" aria-pressed={picked.includes(name)} aria-label={`Pick line ${i + 1}`} onClick={(e) => toggle(name, e.shiftKey)}>{i + 1}</button>
                  : <span className="code-no" aria-hidden="true">{i + 1}</span>}
                <code>{inColour(line)}</code>
              </li>
            );
          })}
        </ol>
      </Sideways>
      {notes.length > 0 && <dl className="code-notes">{notes.map(({ line, texts }) => (
        <div key={line} className={on.includes(`Line ${line}`) ? "code-note-on" : undefined}>
          <dt>{toggle && !streaming ? <button type="button" className="link" onClick={(e) => { toggle(`Line ${line}`, e.shiftKey); box.current!.querySelectorAll("li")[line - 1].scrollIntoView({ block: "nearest" }); }}>Line {line}</button> : <>Line {line}</>}</dt>
          {texts.map((t, i) => <dd key={i}>{t}</dd>)}
        </div>))}</dl>}
      {!streaming && loose.map((t, i) => <p key={i} className="quiet">{t}</p>)}
    </div>
  );
}
