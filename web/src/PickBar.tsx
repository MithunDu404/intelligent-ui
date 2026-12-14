import { canNarrow, factsOf, partLabel, type Change } from "./edit-spec.ts";
import { langOf } from "./entries.ts";
import { Icon } from "./icons.tsx";
import type { AnySpec } from "./spec-text.ts";

/** What the user picked in a visual, above the text box: the next question is about it. */
export function PickBar({ spec, names, marked, onChange, onClear }: { spec: AnySpec; names: string[]; marked?: string[]; onChange: (kind: Change) => void; onClear: () => void }) {
  const label = partLabel(spec, names);
  const facts = factsOf(spec, names);
  const many = names.length > 1;
  const lit = !!marked?.length && names.every((n) => marked.includes(n));
  return (
    <div className="pick-bar">
      <p role="status"><span className="quiet">About </span><b lang={langOf(label)}>{label}</b>{facts && <span className="pick-facts">{facts}</span>}</p>
      <button type="button" className="icon-btn" aria-label={`Drop ${label}`} title="Drop (Esc)" onClick={onClear}><Icon name="close" size={16} /></button>
      {canNarrow(spec, names) && (
        <span className="pick-acts">
          {canNarrow(spec, names, "only") && <button type="button" className="link" onClick={() => onChange("only")}>{many ? "Only these" : "Only this"}</button>}
          {canNarrow(spec, names, "leave_out") && <button type="button" className="link" onClick={() => onChange("leave_out")}>Leave out</button>}
          <button type="button" className="link" onClick={() => onChange(lit ? "no_highlight" : "highlight")}>{lit ? "Highlight off" : "Highlight"}</button>
        </span>
      )}
    </div>
  );
}
