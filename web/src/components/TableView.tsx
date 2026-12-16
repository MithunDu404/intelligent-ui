import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { CURVE, MS, after, keep, recall, still } from "../motion.ts";
import { Sideways } from "../Sideways.tsx";
import { cellKey } from "../check-numbers.ts";
import { usePicking } from "../pick.ts";
import { cellNumber, isNumericColumn, readableLabels, sortRows, uniqueNames } from "../spec-text.ts";
import type { Table } from "../visual-spec.gen.ts";

const MOVED = 60;   // rows

/** Where each row stood and what was in it, to show what changed. */
interface Looked { tops: Map<string, number>; cells: Map<string, string>; rows: number; streaming: boolean }

export default function TableView({ spec, streaming = false }: { spec: Table; streaming?: boolean }) {
  const { id, live, picked, marked, toggle, doubt, sort, onSort } = usePicking();
  const names = uniqueNames(spec.rows.map((r) => r[0]));
  const shown = readableLabels(spec.rows.map((r) => r[0] ?? ""));   // dates read as the chart writes them; names stay as they are
  const filled = spec.rows.length > 0;
  const numeric = spec.columns.map((_, j) => isNumericColumn(spec.rows, j));
  // A quiet bar under each number, so a column can be compared at a glance; only for amounts that are all zero or more.
  const most = numeric.map((n, j) => {
    if (!n || j === 0 || streaming || spec.rows.length < 2) return 0;
    const values = spec.rows.map((r) => cellNumber(r[j] ?? ""));
    return values.every((v) => v !== null && v >= 0) ? Math.max(...(values as number[])) : 0;
  });
  const barOf = (cell: string, j: number) => {
    if (!most[j]) return undefined;
    const v = cellNumber(cell) ?? 0;
    return { "--share": v / most[j], ...(v === most[j] && { "--bar": "var(--ink)" }) } as CSSProperties;
  };
  const sortable = !!onSort && !streaming && spec.rows.length > 1;
  const order = sort && sortable ? sortRows(spec.rows, sort.column, numeric[sort.column], sort.down) : spec.rows.map((_, i) => i);
  // First click: numbers largest first, words from A. Second click turns it round, third goes back.
  const next = (j: number) => onSort!(sort?.column !== j ? { column: j, down: numeric[j] } : sort.down === numeric[j] ? { column: j, down: !sort.down } : null);

  const body = useRef<HTMLTableSectionElement>(null);
  const last = useRef<Looked | undefined>(undefined);
  useLayoutEffect(() => () => { if (last.current) keep(`table-${id}`, last.current); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const was = last.current ?? (live ? undefined : recall<Looked>(`table-${id}`));
    const rows = order.slice(0, MOVED).map((i, at) => ({ name: names[i], cells: spec.rows[i], el: body.current!.rows[at] }));
    const cellOf = (name: string, j: number) => `${name}\n${spec.columns[j]?.label}`;
    last.current = {
      tops: new Map(rows.map((r) => [r.name, r.el.offsetTop])), rows: order.length, streaming,
      cells: new Map(rows.flatMap((r) => r.cells.map((c, j) => [cellOf(r.name, j), c] as const))),
    };
    if (still() || (!was && live !== "data")) return;
    const arriving = !was || was.streaming;
    let fresh = 0;
    rows.forEach(({ name, cells, el }, at) => {
      const from = was?.tops.get(name);
      if (arriving ? at >= (was?.rows ?? 0) : from === undefined) {
        el.animate([{ opacity: 0, transform: "translateY(4px)" }, {}], { duration: MS.leave, delay: after(fresh++), easing: CURVE.out, fill: "backwards" });
      } else if (!arriving) {
        if (from !== el.offsetTop) el.animate([{ transform: `translateY(${from! - el.offsetTop}px)` }, { transform: "none" }], { duration: MS.move, easing: CURVE.move });
        cells.forEach((c, j) => {
          const old = was.cells.get(cellOf(name, j));
          if (old !== undefined && old !== c) el.cells[j].animate([{ backgroundColor: "color-mix(in srgb, var(--mark) 32%, transparent)" }, {}], { duration: 900, easing: CURVE.in });
        });
      }
    });
  });

  const canPick = toggle && !streaming;
  const lit = (j: number) => !picked.length && marked.includes(spec.columns[j].label) && "marked";
  const look = (name: string) => [picked.includes(name) && "picked", (picked.length ? picked : marked).includes(name) && "marked", canPick && "can-pick"].filter(Boolean).join(" ") || undefined;
  return (
    <Sideways className="table-wrap" label={spec.title}>
      <table>
        <caption className="sr-only">{spec.title}</caption>
        <thead><tr>{spec.columns.map((c, j) => {
          const on = sort?.column === j;
          return (
            <th key={j} scope="col" className={[numeric[j] && "num", lit(j)].filter(Boolean).join(" ") || undefined} aria-sort={on ? (sort.down ? "descending" : "ascending") : undefined}>
              {sortable && c.label ? <button type="button" title="Sort" onClick={() => next(j)}>{c.label}<span aria-hidden="true">{on ? (sort.down ? " ↓" : " ↑") : ""}</span></button> : c.label}
            </th>
          );
        })}</tr></thead>
        <tbody ref={body}>
          {order.map((i) => (
            <tr key={i} className={look(names[i])} onMouseDown={(e) => { if (canPick && e.shiftKey) e.preventDefault(); }}
              onClick={canPick ? (e) => { if (!window.getSelection()?.toString()) toggle(names[i], e.shiftKey); } : undefined}>{spec.columns.map((_, j) => {
              const cell = j === 0 ? shown[i] : spec.rows[i][j];
              if (j === 0) return <th key={j} scope="row">{canPick
                ? <button type="button" aria-label={!(cell ?? "").trim() ? `Row ${i + 1}` : undefined} aria-pressed={picked.includes(names[i])} onClick={(e) => { e.stopPropagation(); toggle(names[i], e.shiftKey); }}>{cell}</button> : cell}</th>;
              return <td key={j} className={[numeric[j] && "num", most[j] && "barred", lit(j)].filter(Boolean).join(" ") || undefined} style={barOf(cell ?? "", j)}>{doubt?.has(cellKey(i, j)) ? <span className="doubt">{cell}</span> : cell}</td>;
            })}</tr>
          ))}
          {!filled && !streaming && <tr><td className="quiet" colSpan={spec.columns.length}>This table has no rows.</td></tr>}
        </tbody>
      </table>
    </Sideways>
  );
}
