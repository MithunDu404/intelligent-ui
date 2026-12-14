import { canNarrow, factsOf, partLabel, type Change } from "./edit-spec.ts";
import { langOf } from "./entries.ts";
import { IconButton } from "./icons.tsx";
import type { AnySpec } from "./spec-text.ts";

/** What the user picked in a visual, above the text box: the next question is about it. */
export function PickBar({ spec, names, marked, onChange, onClear }: { spec: AnySpec; names: string[]; marked?: string[]; onChange: (kind: Change) => void; onClear: () => void }) {
  const label = partLabel(spec, names);
  const facts = factsOf(spec, names);
  const many = names.length > 1;
  const lit = !!marked?.length && names.every((n) => marked.includes(n));
  return (
    <div className="pick-bar">
      <p role="status"><b lang={langOf(label)}>{label}</b>{facts && <span className="pick-facts">{facts}</span>}</p>
      <span className="pick-acts">
        {canNarrow(spec, names) && <>
          {canNarrow(spec, names, "only") && <IconButton icon="only" label={many ? "Only these" : "Only this"} onClick={() => onChange("only")} />}
          {canNarrow(spec, names, "leave_out") && <IconButton icon="hide" label="Leave out" onClick={() => onChange("leave_out")} />}
          <IconButton icon="mark" label={lit ? "Highlight off" : "Highlight"} aria-pressed={lit} onClick={() => onChange(lit ? "no_highlight" : "highlight")} />
        </>}
        <IconButton icon="close" label={`Drop ${label}`} title="Drop (Esc)" onClick={onClear} />
      </span>
    </div>
  );
}
