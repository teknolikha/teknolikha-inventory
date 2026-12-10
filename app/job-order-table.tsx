import { sizeSummary } from "../lib/job-orders";

// The pasted order list and its size totals, used by the job order view and the customer page.
export function OrderTable({ columns, rows, limit }: { columns: string[]; rows: string[][]; limit?: number }) {
  const shown = limit ? rows.slice(0, limit) : rows;
  return <div className="overflow-x-auto rounded-lg border border-slate-200">
    <table className="w-full border-collapse text-left text-xs">
      <thead className="bg-brand text-white"><tr><th className="px-2 py-1.5 font-semibold">#</th>{columns.map((c, i) => <th key={i} className="px-2 py-1.5 font-semibold">{c}</th>)}</tr></thead>
      <tbody className="divide-y divide-slate-100">{shown.map((row, r) => <tr key={r}>
        <td className="px-2 py-1.5 text-slate-500">{r + 1}</td>{row.map((cell, i) => <td key={i} className="px-2 py-1.5">{cell}</td>)}
      </tr>)}</tbody>
    </table>
    {limit && rows.length > limit && <p className="border-t border-slate-200 px-2 py-1.5 text-xs text-slate-500">…and {rows.length - limit} more rows</p>}
  </div>;
}

export function SizeSummary({ columns, rows }: { columns: string[]; rows: string[][] }) {
  const { total, sizes } = sizeSummary(columns, rows);
  return <p className="text-xs text-slate-600">
    {sizes.map(([size, count]) => <span key={size} className="mr-3 inline-block"><strong>{size}</strong> {count}</span>)}
    <span className="inline-block font-semibold text-slate-800">Total {total} pcs</span>
  </p>;
}
