import { useState, useSyncExternalStore, type ReactNode } from "react";
import { DropdownMenu } from "radix-ui";
import { Check, ChevronLeft, ChevronRight, Link2, Settings } from "lucide-react";

// Rows per page, shared by every list and remembered in this browser.
export const PAGE_SIZES = [10, 20, 25, 50, 100];
const DEFAULT_PAGE_SIZE = 20;
const PAGE_SIZE_KEY = "teknolikha.pageSize";
const pageSizeListeners = new Set<() => void>();
function readPageSize() {
  const saved = Number(window.localStorage.getItem(PAGE_SIZE_KEY));
  return PAGE_SIZES.includes(saved) ? saved : DEFAULT_PAGE_SIZE;
}
export function usePageSize() {
  const size = useSyncExternalStore(listener => {
    pageSizeListeners.add(listener);
    return () => { pageSizeListeners.delete(listener); };
  }, readPageSize, () => DEFAULT_PAGE_SIZE);
  const setSize = (next: number) => {
    window.localStorage.setItem(PAGE_SIZE_KEY, String(next));
    pageSizeListeners.forEach(listener => listener());
  };
  return [size, setSize] as const;
}

export function Pager({ label, start, count, size, onSize, hasPrev, hasNext, onPrev, onNext }: {
  label: string;
  start: number;
  count: number;
  size: number;
  onSize: (size: number) => void;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
}) {
  const arrow = "inline-flex h-7 w-7 items-center justify-center rounded-md text-brand-strong hover:bg-brand-tint disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent";
  return <nav aria-label={`${label} pages`} className="flex justify-end">
    <div className="inline-flex items-stretch overflow-hidden rounded-lg border border-slate-200 bg-white text-sm text-slate-700 shadow-sm">
      <label className="flex cursor-pointer items-center gap-1.5 bg-slate-50 py-1.5 pl-3 pr-1 hover:bg-slate-100">
        <Settings size={15} className="text-slate-400" aria-hidden="true" />
        <span className="sr-only">Rows per page</span>
        <select value={size} onChange={e => onSize(Number(e.target.value))} className="cursor-pointer appearance-none bg-transparent pr-2 outline-none focus-visible:underline">
          {PAGE_SIZES.map(option => <option key={option} value={option}>{option} per page</option>)}
        </select>
      </label>
      <div className="flex items-center gap-1 border-l border-slate-200 px-1.5">
        <button type="button" className={arrow} disabled={!hasPrev} onClick={onPrev} aria-label="Previous page"><ChevronLeft size={16} /></button>
        <span className="min-w-16 text-center tabular-nums" aria-live="polite">{count ? `${start + 1} - ${start + count}` : "0"}</span>
        <button type="button" className={arrow} disabled={!hasNext} onClick={onNext} aria-label="Next page"><ChevronRight size={16} /></button>
      </div>
    </div>
  </nav>;
}

// Splits an already filtered and sorted list into pages and returns the pager for it.
export function usePaging<T>(rows: T[], label: string) {
  const [size, setSize] = usePageSize();
  const [requested, setPage] = useState(0);
  const last = Math.max(0, Math.ceil(rows.length / size) - 1);
  const page = Math.min(requested, last);
  const start = page * size;
  const pageRows = rows.slice(start, start + size);
  const pager = <Pager label={label} start={start} count={pageRows.length} size={size}
    onSize={next => { setSize(next); setPage(0); }}
    hasPrev={page > 0} hasNext={page < last}
    onPrev={() => setPage(page - 1)} onNext={() => setPage(page + 1)} />;
  return { pageRows, pager };
}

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
  const { pageRows, pager } = usePaging(sorted, label);
  return <div className="space-y-3"><div role={swipeable ? "region" : undefined} aria-label={swipeable ? `Scrollable ${label} list` : undefined}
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
      <tbody className="row-stagger divide-y divide-slate-100">{pageRows.map(row => <tr key={row.id} className="hover:bg-slate-50">
        {columns.map(col => <td data-label={col.label} key={col.label} className={`px-3 py-3 ${col.numeric ? "whitespace-nowrap text-right tabular-nums" : ""}`}>
          {col.render ? col.render(row) : col.value(row)}
        </td>)}
        <td className="whitespace-nowrap px-2 text-right">{actions(row)}</td>
      </tr>)}</tbody>
    </table>
  </div>{pager}</div>;
}

// Row icon that copies the customer link; shows a green tick for 2 seconds once copied.
// onCopy resolves true when the link is on the clipboard.
export function CopyLinkButton({ label, onCopy, disabled }: { label: string; onCopy: () => Promise<boolean>; disabled?: boolean }) {
  const [state, setState] = useState<"idle" | "working" | "copied">("idle");
  return <button type="button" aria-label={label} title={state === "copied" ? "Link copied" : "Copy customer link"}
    disabled={disabled || state === "working"}
    className={`inline-flex h-8 w-8 items-center justify-center rounded-md align-middle hover:bg-slate-100 disabled:opacity-50 ${state === "copied" ? "text-green-700" : "text-slate-500 hover:text-brand"}`}
    onClick={async () => {
      setState("working");
      const copied = await onCopy().catch(() => false);
      setState(copied ? "copied" : "idle");
      if (copied) window.setTimeout(() => setState("idle"), 2000);
    }}>
    {state === "copied" ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}
  </button>;
}

export function ListActions({ label, options, onCopyLink }: {
  label: string;
  options: { label: string; run: () => void; danger?: boolean }[];
  // Adds the copy-link icon before the menu.
  onCopyLink?: () => Promise<boolean>;
}) {
  return <span className="inline-flex items-center whitespace-nowrap">
  {onCopyLink && <CopyLinkButton label={label.replace(/^Actions for/, "Copy customer link for")} onCopy={onCopyLink} />}
  <DropdownMenu.Root modal={false}>
    <DropdownMenu.Trigger aria-label={label} className="h-8 w-8 rounded-md text-lg text-slate-500 hover:bg-slate-100">⋯</DropdownMenu.Trigger>
    <DropdownMenu.Portal><DropdownMenu.Content align="end" sideOffset={4} collisionPadding={8}
      className="z-50 min-w-40 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
      {options.map(option => <DropdownMenu.Item key={option.label} onSelect={option.run}
        className={`cursor-pointer rounded-md px-3 py-2 text-sm outline-none data-[highlighted]:bg-slate-100 ${option.danger ? "text-rose-700" : "text-slate-800"}`}>
        {option.label}
      </DropdownMenu.Item>)}
    </DropdownMenu.Content></DropdownMenu.Portal>
  </DropdownMenu.Root>
  </span>;
}
