import { useState, type ReactNode } from "react";
import { DropdownMenu } from "radix-ui";

type Column<T> = {
  label: string;
  value: (row: T) => string | number;
  render?: (row: T) => ReactNode;
  numeric?: boolean;
};

const collator = new Intl.Collator("en-PH", { sensitivity: "base", numeric: true });

export function ListTable<T extends { id: string }>({ label, rows, columns, newestFirst = false, swipeable = false, actions }: {
  label: string;
  rows: T[];
  columns: Column<T>[];
  newestFirst?: boolean;
  swipeable?: boolean;
  actions: (row: T) => ReactNode;
}) {
  const [sort, setSort] = useState({ index: 0, ascending: !newestFirst });
  const selected = columns[sort.index];
  const sorted = [...rows].sort((left, right) => {
    const a = selected.value(left), b = selected.value(right);
    const order = typeof a === "number" && typeof b === "number" ? a - b : collator.compare(String(a), String(b));
    return sort.ascending ? order : -order;
  });
  return <div role={swipeable ? "region" : undefined} aria-label={swipeable ? `Scrollable ${label} list` : undefined}
    tabIndex={swipeable ? 0 : undefined}
    className={`min-w-0 overflow-x-auto rounded-xl border border-slate-200 bg-white ${swipeable ? "list-table-scroll relative w-full max-w-full overscroll-x-contain" : ""}`}>
    <table aria-label={label} className={`${swipeable ? "min-w-[720px] " : ""}w-full border-collapse text-left text-xs text-slate-700`}>
      <thead className="border-b border-slate-200 bg-slate-50 text-[10px] text-slate-600">
        <tr>{columns.map((col, index) => <th key={col.label} scope="col"
          aria-sort={index === sort.index ? (sort.ascending ? "ascending" : "descending") : undefined}
          className={`px-3 py-1 ${col.numeric ? "text-right" : ""}`}>
          <button className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap font-semibold uppercase hover:text-blue-700"
            onClick={() => setSort({ index, ascending: index === sort.index ? !sort.ascending : true })}>
            {col.label}<span aria-hidden="true" className="text-slate-400">{index === sort.index ? (sort.ascending ? "↑" : "↓") : "↕"}</span>
          </button>
        </th>)}<th scope="col"><span className="sr-only">Actions</span></th></tr>
      </thead>
      <tbody className="row-stagger divide-y divide-slate-100">{sorted.map(row => <tr key={row.id} className="hover:bg-slate-50">
        {columns.map(col => <td data-label={col.label} key={col.label} className={`px-3 py-3 ${col.numeric ? "whitespace-nowrap text-right tabular-nums" : ""}`}>
          {col.render ? col.render(row) : col.value(row)}
        </td>)}
        <td className="whitespace-nowrap px-2 text-right">{actions(row)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

export function ListActions({ label, options }: {
  label: string;
  options: { label: string; run: () => void; danger?: boolean }[];
}) {
  return <DropdownMenu.Root modal={false}>
    <DropdownMenu.Trigger aria-label={label} className="h-8 w-8 rounded-md text-lg text-slate-500 hover:bg-slate-100">⋯</DropdownMenu.Trigger>
    <DropdownMenu.Portal><DropdownMenu.Content align="end" sideOffset={4} collisionPadding={8}
      className="z-50 min-w-40 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
      {options.map(option => <DropdownMenu.Item key={option.label} onSelect={option.run}
        className={`cursor-pointer rounded-md px-3 py-2 text-sm outline-none data-[highlighted]:bg-slate-100 ${option.danger ? "text-rose-700" : "text-slate-800"}`}>
        {option.label}
      </DropdownMenu.Item>)}
    </DropdownMenu.Content></DropdownMenu.Portal>
  </DropdownMenu.Root>;
}
