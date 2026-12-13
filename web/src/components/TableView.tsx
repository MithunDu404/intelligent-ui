import { useLayoutEffect, useRef } from "react";
import { CURVE, MS, after, keep, recall, still } from "../motion.ts";
import { Sideways } from "../Sideways.tsx";
import { cellKey } from "../check-numbers.ts";
import { usePicking } from "../pick.ts";
import { sortRows, uniqueNames } from "../spec-text.ts";
import type { Table } from "../visual-spec.gen.ts";

// Right-align columns whose cells all read as numbers or amounts, so figures line up.
const NUMERIC = /^[\s(+\-−]*(rs\.?|₹|\$|€|£)?\s*[\d.,]+\s*(%|k|m|bn|gb|mb|cr|lakh)?[\s)/a-z]*$/i;

const MOVED = 60;   // rows

/** Where each row stood and what was in it, to show what changed. */
interface Looked { tops: Map<string, number>; cells: Map<string, string>; rows: number; streaming: boolean }

export default function TableView({ spec, streaming = false }: { spec: Table; streaming?: boolean }) {
  const { id, live, picked, marked, toggle, doubt, sort, onSort } = usePicking();
  const names = uniqueNames(spec.rows.map((r) => r[0]));
  const filled = spec.rows.length > 0;
  const numeric = spec.columns.map((_, j) => filled && spec.rows.every((r) => !r[j] || NUMERIC.test(r[j])) && spec.rows.some((r) => r[j]));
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
            <th key={c.key} scope="col" className={[numeric[j] && "num", lit(j)].filter(Boolean).join(" ") || undefined} aria-sort={on ? (sort.down ? "descending" : "ascending") : undefined}>
              {sortable && c.label ? <button type="button" title="Sort" onClick={() => next(j)}>{c.label}<span aria-hidden="true">{on ? (sort.down ? " ↓" : " ↑") : ""}</span></button> : c.label}
            </th>
          );
        })}</tr></thead>
        <tbody ref={body}>
          {order.map((i) => (
            <tr key={i} className={look(names[i])} onMouseDown={(e) => { if (canPick && e.shiftKey) e.preventDefault(); }}
              onClick={canPick ? (e) => { if (!window.getSelection()?.toString()) toggle(names[i], e.shiftKey); } : undefined}>{spec.columns.map((c, j) => {
              const cell = spec.rows[i][j];
              if (j === 0) return <th key={c.key} scope="row">{canPick
                ? <button type="button" aria-pressed={picked.includes(names[i])} onClick={(e) => { e.stopPropagation(); toggle(names[i], e.shiftKey); }}>{cell}</button> : cell}</th>;
              return <td key={c.key} className={[numeric[j] && "num", lit(j)].filter(Boolean).join(" ") || undefined}>{doubt?.has(cellKey(i, j)) ? <span className="doubt">{cell}</span> : cell}</td>;
            })}</tr>
          ))}
          {!filled && !streaming && <tr><td className="quiet" colSpan={spec.columns.length}>This table has no rows.</td></tr>}
        </tbody>
      </table>
    </Sideways>
  );
}
