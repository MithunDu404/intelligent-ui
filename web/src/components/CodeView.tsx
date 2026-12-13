import { inColour, useColours } from "../CodeBlock.tsx";
import { usePicking } from "../pick.ts";
import { Sideways } from "../Sideways.tsx";
import type { Code } from "../visual-spec.gen.ts";

/** Code with numbered lines, some of them explained. A line can be picked, to ask about it. */
export default function CodeView({ spec, streaming }: { spec: Code; streaming: boolean }) {
  const { picked, marked, toggle } = usePicking();
  const lines = useColours(spec.lines.join("\n"), spec.language);
  const notes = (spec.notes ?? []).filter((n) => n.line >= 1 && n.line <= spec.lines.length).sort((a, b) => a.line - b.line);
  const on = picked.length ? picked : marked;
  return (
    <div className="code" role="group" aria-label={spec.title}>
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
      {notes.length > 0 && <dl className="code-notes">{notes.map((n, i) => <div key={i}><dt>Line {n.line}</dt><dd>{n.text}</dd></div>)}</dl>}
    </div>
  );
}
