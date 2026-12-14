"use client";

import { useMemo, useState } from "react";
import { isSizeColumn, sizeRank, sizeSummary } from "../lib/job-orders";

type Sort = { column: number; direction: "asc" | "desc" } | null;

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

// Compares two cells of a column: sizes by size order, numbers as numbers, everything else A→Z. Empty cells go last.
function compareCells(a: string, b: string, sizes: boolean) {
  const x = a.trim(), y = b.trim();
  if (!x || !y) return x ? -1 : y ? 1 : 0;
  if (sizes) return sizeRank(x) - sizeRank(y) || collator.compare(x, y);
  const nx = Number(x), ny = Number(y);
  if (Number.isFinite(nx) && Number.isFinite(ny)) return nx - ny;
  return collator.compare(x, y);
}

// The pasted order list and its size totals, used by the job order view and the customer page.
// With sortable, tapping a header sorts by it (A→Z, or smallest→largest for sizes), again for the reverse, and
// a third time for the original order. "#" keeps each row's original number.
export function OrderTable({ columns, rows, limit, sortable = false }: { columns: string[]; rows: string[][]; limit?: number; sortable?: boolean }) {
  const [sort, setSort] = useState<Sort>(null);
  const ordered = useMemo(() => {
    const numbered = rows.map((row, index) => ({ row, number: index + 1 }));
    if (!sort) return numbered;
    const sizes = isSizeColumn(columns[sort.column] ?? "");
    const sign = sort.direction === "asc" ? 1 : -1;
    return [...numbered].sort((a, b) => {
      const x = a.row[sort.column] ?? "", y = b.row[sort.column] ?? "";
      // Empty cells stay at the bottom either way.
      if (!x.trim() || !y.trim()) return compareCells(x, y, sizes);
      return sign * compareCells(x, y, sizes) || a.number - b.number;
    });
  }, [rows, columns, sort]);
  const shown = limit ? ordered.slice(0, limit) : ordered;

  function toggle(column: number) {
    setSort(current => !current || current.column !== column ? { column, direction: "asc" }
      : current.direction === "asc" ? { column, direction: "desc" } : null);
  }

  return <div className="overflow-x-auto rounded-lg border border-slate-200">
    <table className="w-full border-collapse text-left text-xs">
      <thead className="bg-brand text-white"><tr>
        <th className="px-2 py-1.5 font-semibold">#</th>
        {columns.map((c, i) => {
          const active = sort?.column === i;
          return <th key={i} className="px-2 py-1.5 font-semibold" aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : undefined}>
            {sortable
              ? <button type="button" onClick={() => toggle(i)} title={`Sort by ${c}`}
                className="inline-flex items-center gap-1 rounded px-0.5 hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
                {c}<span aria-hidden className={active ? "text-white" : "text-white/45"}>{active ? (sort.direction === "asc" ? "▲" : "▼") : "↕"}</span>
              </button>
              : c}
          </th>;
        })}
      </tr></thead>
      <tbody className="divide-y divide-slate-100">{shown.map(({ row, number }) => <tr key={number}>
        <td className="px-2 py-1.5 text-slate-500">{number}</td>{row.map((cell, i) => <td key={i} className="px-2 py-1.5">{cell}</td>)}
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
