import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { badCell, canEdit, fromGrid, pasteInto, rowNeedsValue, toGrid, type Grid } from "./edit-spec.ts";
import { Icon } from "./icons.tsx";
import { problemOf } from "./kinds.ts";
import { Sideways } from "./Sideways.tsx";
import type { AnySpec } from "./spec-text.ts";

/** Edits nobody saved yet, so leaving the page they are on doesn't lose them. They belong to one version of one visual. */
const unsaved = new Map<string, { of: string; grid: Grid }>();

/** The numbers of a chart or table as boxes to type in. */
export function DataEditor({ id, spec, onSave, onCancel }: { id: string; spec: Extract<AnySpec, { title: string }>; onSave: (spec: AnySpec) => void; onCancel: () => void }) {
  if (!canEdit(spec)) throw new Error(`a ${spec.component} has no data to edit`);
  const [first] = useState(() => toGrid(spec));
  const [of] = useState(() => JSON.stringify(first));
  const [back] = useState(() => (unsaved.get(id)?.of === of ? unsaved.get(id)!.grid : undefined));
  const [grid, setGrid] = useState(back ?? first);
  const [tried, setTried] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const { rows, columns } = grid;
  const changed = JSON.stringify(grid) !== of;
  const setRows = (next: (rows: string[][]) => string[][]) => setGrid((g) => ({ ...g, rows: next(g.rows) }));
  useEffect(() => { if (changed) unsaved.set(id, { of, grid }); else unsaved.delete(id); }, [id, of, grid, changed]);

  const kept = rows.map((r) => r.some((c) => c.trim()));
  const wrong = (i: number, j: number) => kept[i] && (badCell(grid, rows[i][j], j) || (j > 0 && rowNeedsValue(spec, rows[i])));
  const bad = rows.some((r, i) => r.some((_, j) => wrong(i, j)));
  const problem = !bad && kept.some(Boolean) ? problemOf(fromGrid(spec, grid)) : null;
  const set = (i: number, j: number, value: string) => setRows((all) => all.map((r, k) => (k === i ? r.map((c, n) => (n === j ? value : c)) : r)));
  const addRow = () => setRows((all) => [...all, Array<string>(columns.length).fill("")]);

  function paste(e: ClipboardEvent, i: number, j: number) {
    const text = e.clipboardData.getData("text/plain");
    if (!/[\t\n]/.test(text.trim())) return;
    e.preventDefault();
    setRows((all) => pasteInto(all, columns.length, [i, j], text));
  }
  function leave() { unsaved.delete(id); onCancel(); }
  function save() {
    setTried(true);
    if (bad) return form.current!.querySelector<HTMLInputElement>("[data-bad]")?.focus();
    if (!kept.some(Boolean)) return;
    if (!changed) return leave();
    if (problem) return;
    unsaved.delete(id);
    onSave(fromGrid(spec, grid));
  }

  // Enter and the arrows go up and down, as in a sheet. Enter on the last row starts a new one.
  const goTo = useRef<string>(undefined);
  useEffect(() => {
    if (!goTo.current) return;
    form.current!.querySelector<HTMLInputElement>(`[data-at="${goTo.current}"]`)?.focus();
    goTo.current = undefined;
  }, [rows.length]);
  function onKey(e: KeyboardEvent) {
    if (e.key === "Escape") { e.stopPropagation(); if (!changed) leave(); return; }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); return save(); }
    const [i, j] = ((e.target as HTMLElement).dataset.at ?? "").split(",").map(Number);
    const by = e.key === "Enter" ? (e.shiftKey ? -1 : 1) : e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (j === undefined) { if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault(); return; }
    if (!by || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (i + by === rows.length && e.key === "Enter" && !grid.fixed) { goTo.current = `${i + by},${j}`; return addRow(); }
    form.current!.querySelector<HTMLInputElement>(`[data-at="${i + by},${j}"]`)?.focus();
  }

  return (
    <form ref={form} className="data" aria-label={`Edit the data of ${spec.title}`} onSubmit={(e) => { e.preventDefault(); save(); }} onKeyDown={onKey}>
      <div className="data-names">
        <label>Title <input value={grid.title} onChange={(e) => setGrid({ ...grid, title: e.target.value })} /></label>
        {grid.unit !== null && <label>Unit <input value={grid.unit} placeholder="None" size={8} onChange={(e) => setGrid({ ...grid, unit: e.target.value })} /></label>}
      </div>
      <Sideways className="table-wrap" label={spec.title}>
        <table>
          <thead><tr>{columns.map((c, j) => (
            <th key={j} scope="col" className={grid.numeric[j] ? "num" : undefined}>{grid.heads[j]
              ? <input value={c} aria-label={`Heading ${j + 1}`} onChange={(e) => setGrid({ ...grid, columns: columns.map((was, n) => (n === j ? e.target.value : was)) })} />
              : grid.unit !== null && !grid.fixed && c === (first.unit || "Value") ? grid.unit || "Value" : c}</th>
          ))}<th><span className="sr-only">Delete</span></th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((cell, j) => (
                  <td key={j} className={grid.numeric[j] ? "num" : undefined}>
                    <input value={cell} data-at={`${i},${j}`} autoFocus={i === 0 && j === (grid.numeric.includes(true) ? 1 : 0)} inputMode={grid.numeric[j] ? "decimal" : undefined}
                      aria-label={`${columns[j]}, ${j > 0 && r[0] ? r[0] : `row ${i + 1}`}`} aria-invalid={(tried && wrong(i, j)) || undefined} data-bad={wrong(i, j) || undefined}
                      onChange={(e) => set(i, j, e.target.value)} onPaste={(e) => paste(e, i, j)} />
                  </td>
                ))}
                <td>{!grid.fixed && <button type="button" className="icon-btn icon-danger" aria-label={`Delete ${r[0] || `row ${i + 1}`}`} title="Delete" onClick={() => setRows((all) => all.filter((_, k) => k !== i))}>
                  <Icon name="close" size={16} /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Sideways>
      {!grid.fixed && <button type="button" className="link" onClick={addRow}>Add a row</button>}
      <div className="data-foot">
        <p className={tried && (bad || problem) ? "problem small" : "quiet small"} role="status">
          {tried && bad ? "The marked boxes need a name or a number." : tried && problem ? `It can't be drawn like this: ${problem}.` : tried && !kept.some(Boolean) ? "Keep at least one row."
            : back && changed ? "Your unsaved changes are back." : "You can paste cells from a sheet. Enter goes down, Ctrl+Enter saves."}</p>
        <button type="button" className="btn" onClick={leave}>Cancel</button>
        <button type="submit" className="btn btn-primary">Save</button>
      </div>
    </form>
  );
}
