import type { Table } from "../visual-spec.gen.ts";
export default function TableView({ spec }: { spec: Table }) {
  return (
    <table>
      <caption>{spec.title}</caption>
      <thead><tr>{spec.columns.map((c) => <th key={c.key} scope="col">{c.label}</th>)}</tr></thead>
      <tbody>{spec.rows.map((r, i) => <tr key={i}>{r.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
    </table>
  );
}
