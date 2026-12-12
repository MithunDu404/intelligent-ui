import type { Table } from "../visual-spec.gen.ts";

// Right-align columns whose cells all read as numbers or amounts, so figures line up.
const NUMERIC = /^[\s(+\-−]*(rs\.?|₹|\$|€|£)?\s*[\d.,]+\s*(%|k|m|bn|gb|mb|cr|lakh)?[\s)/a-z]*$/i;

export default function TableView({ spec }: { spec: Table }) {
  const numeric = spec.columns.map((_, j) =>
    spec.rows.length > 0 && spec.rows.every((r) => r[j] === undefined || r[j] === "" || NUMERIC.test(r[j])));
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label={spec.title}>
      <table>
        <caption className="visual-title">{spec.title}</caption>
        <thead><tr>{spec.columns.map((c, j) => <th key={c.key} scope="col" className={numeric[j] ? "num" : undefined}>{c.label}</th>)}</tr></thead>
        <tbody>{spec.rows.map((r, i) => (
          <tr key={i}>{r.map((cell, j) => j === 0
            ? <th key={j} scope="row">{cell}</th>
            : <td key={j} className={numeric[j] ? "num" : undefined}>{cell}</td>)}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}
