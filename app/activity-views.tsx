"use client";

import { useEffect, useMemo, useState } from "react";
import { PageOutline } from "./loading-screens";
import type { AppSnapshot } from "../lib/invoice-data";
import { purchaseReport } from "../lib/purchase-report";
import { Pager, usePageSize } from "./list-table";

const money = (c: number) => (c / 100).toLocaleString("en-PH", { style: "currency", currency: "PHP" });
const dateTime = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });
const field = "mt-1 block w-full min-w-0 rounded-lg border border-slate-300 bg-white p-2";
const panel = "min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white";
const table = "w-full text-left text-sm [&_td]:px-3 [&_td]:py-3 [&_th]:bg-slate-50 [&_th]:px-3 [&_th]:py-2 [&_th]:text-xs [&_tbody_tr]:border-t [&_tbody_tr]:border-slate-100";
const button = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-40";

function Dates({ from, to, change }: { from: string; to: string; change: (field: "from" | "to", value: string) => void }) {
  return <><label>From<input type="date" className={field} value={from} max={to || undefined} onChange={e => change("from", e.target.value)} /></label>
    <label>To<input type="date" className={field} value={to} min={from || undefined} onChange={e => change("to", e.target.value)} /></label></>;
}

type LogPage = {
  rows: { id: string; actorName: string; action: string; createdAt: string; amount: number | null; reference: string }[];
  types: { action: string }[];
  actors: { id: string; name: string }[];
  more: boolean;
};
export function LogsView({ liveKey }: { liveKey: number }) {
  const [filters, setFilters] = useState({ from: "", to: "", actor: "", action: "", q: "" });
  const [page, setPage] = useState(0);
  const [size, setSize] = usePageSize();
  const [version, refresh] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: LogPage; error?: string }>();
  const [options, setOptions] = useState<Pick<LogPage, "types" | "actors">>({ types: [], actors: [] });
  const key = new URLSearchParams({ ...filters, view: "logs", page: String(page), size: String(size) }).toString();
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      const res = await fetch("/api/app?" + key, { signal: controller.signal, cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to load activity.");
      if (!controller.signal.aborted) {
        setOptions({ types: data.types, actors: data.actors });
        setResult({ key, data });
      }
    })().catch(e => { if (!controller.signal.aborted) setResult(old => old?.key === key && old.data ? old : { key, error: e.message }); });
    return () => controller.abort();
  }, [key, version, liveKey]);
  function change(name: keyof typeof filters, value: string) {
    setFilters(old => ({ ...old, [name]: value }));
    setPage(0);
  }
  const current = result?.key === key ? result : undefined;
  return <div className="space-y-4">
    <div className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
      <label>User<select className={field} value={filters.actor} onChange={e => change("actor", e.target.value)}>
        <option value="">All users</option>{options.actors.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <label>Transaction type<select className={field} value={filters.action} onChange={e => change("action", e.target.value)}>
        <option value="">All types</option>{options.types.map(t => <option key={t.action}>{t.action}</option>)}</select></label>
      <Dates {...filters} change={change} />
      <label>Invoice or reference number<input type="search" className={field} maxLength={60} value={filters.q} onChange={e => change("q", e.target.value)} /></label>
    </div>
    {!current ? <PageOutline shape="rows" label="activity" attempt={version} onRetry={() => refresh(v => v + 1)} /> : current.error ? <div role="alert">{current.error} <button className={button} onClick={() => refresh(v => v + 1)}>Retry</button></div> :
      <div className={panel}><div className="list-table-scroll relative overflow-x-auto"><table aria-label="Transaction log" className={table + " min-w-[660px]"}>
        <thead><tr>{["Date and time (PH)", "User", "Transaction type", "Details", "Amount"].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody className="row-stagger">{current.data?.rows.map(row => <tr key={row.id}><td>{dateTime.format(new Date(row.createdAt))}</td><td>{row.actorName}</td><td>{row.action}</td><td>{row.reference}</td><td className="whitespace-nowrap">{row.amount === null ? "—" : money(row.amount)}</td></tr>)}</tbody>
      </table></div>{!current.data?.rows.length && <p className="p-4 text-sm">No transactions match these filters.</p>}</div>}
    <Pager label="Transaction log" start={page * size} count={current?.data?.rows.length ?? 0} size={size}
      onSize={next => { setSize(next); setPage(0); }} hasPrev={page > 0} hasNext={!!current?.data?.more}
      onPrev={() => setPage(p => p - 1)} onNext={() => setPage(p => p + 1)} />
  </div>;
}

export function ReportsView({ data }: { data: AppSnapshot }) {
  const [range, setRange] = useState({ from: "", to: "" });
  const [itemOrder, setItemOrder] = useState("sales");
  const report = useMemo(() => purchaseReport(data, range.from, range.to), [data, range]);
  const itemRows = itemOrder === "sales" ? report.items : [...report.items].sort((a, b) => b.quantity - a.quantity || b.amount - a.amount);
  const within = (date: string) => (!range.from || date >= range.from) && (!range.to || date <= range.to);
  const sales = data.invoices.filter(i => !["void", "draft"].includes(i.status) && within(i.invoiceDate)).reduce((sum, i) => sum + i.total, 0);
  const spent = data.expenses.filter(e => within(e.expenseDate)).reduce((sum, e) => sum + e.amount, 0);
  function month(offset: number) {
    const [y, m] = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }).split("-").map(Number);
    const iso = (d: number) => new Date(d).toISOString().slice(0, 10);
    setRange({ from: iso(Date.UTC(y, m - 1 + offset, 1)), to: iso(Date.UTC(y, m + offset, 0)) });
  }
  function exportCsv() {
    // Prefix text that a spreadsheet would run as a formula.
    const cell = (v: string | number) => '"' + String(v).replace(/^(?=[=+@-])(?!-?\d)/, "'").replace(/"/g, '""') + '"';
    const rows: (string | number)[][] = [["Period", range.from || "start", range.to || "today"], ["Sales", sales / 100], ["Expenses", spent / 100], ["Profit", (sales - spent) / 100]];
    for (const [title, list] of [["Items", itemRows], ["Expense categories", report.expenses], ["Customers", report.customers]] as const) {
      rows.push([], [title, "Quantity", "Amount"], ...list.map(r => [r.name, r.quantity, r.amount / 100]));
    }
    const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map(r => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "teknolikha-report.csv";
    link.click();
    URL.revokeObjectURL(url);
  }
  return <div className="space-y-5">
    <div className="flex flex-wrap gap-2"><button className={button} onClick={() => month(0)}>This month</button><button className={button} onClick={() => month(-1)}>Last month</button><button className={button} onClick={() => setRange({ from: "", to: "" })}>All time</button><button className={button} onClick={exportCsv}>Export for Excel (CSV)</button></div>
    <div className="grid max-w-md grid-cols-2 gap-3 text-sm"><Dates {...range} change={(k,v) => setRange(r => ({ ...r, [k]: v }))} /></div>
    {range.from && range.to && range.from > range.to ? <p role="alert">Choose an end date on or after the start date.</p> : <>
    <section className={panel + " p-4"}><h2 className="font-bold">Profit summary</h2><p className="mt-1 text-xs text-slate-600">Issued invoices minus recorded expenses. Drafts are not counted.</p>
      <div className="mt-3 grid grid-cols-3 gap-3 text-sm">{[["Sales", sales], ["Expenses", spent], ["Profit", sales - spent]].map(([label, value]) => <div key={label}><p className="text-slate-500">{label}</p><p className="break-words text-lg font-bold">{money(Number(value))}</p></div>)}</div></section>
    {[
      { title: "Best-selling items", note: "Issued invoice lines, before invoice discounts.", rows: itemRows, name: "Item", count: "Quantity sold", total: "Sales" },
      { title: "Expenses by category", note: "Recorded expenses, highest spend first.", rows: report.expenses, name: "Category", count: "Transactions", total: "Spent" },
      { title: "Customers by purchases", note: "Issued invoice totals after discounts, including unpaid balances.", rows: report.customers, name: "Customer", count: "Invoices", total: "Purchases" },
    ].map(section => <section key={section.title} className={panel}>
      <header className="p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">{section.title}</h2>
        {section.rows === itemRows && <label className="text-sm">Rank by <select className={button} value={itemOrder} onChange={event => setItemOrder(event.target.value)}><option value="sales">Sales amount</option><option value="quantity">Quantity sold</option></select></label>}</div><p className="mt-1 text-xs text-slate-600">{section.note}</p></header>
      <div className="overflow-x-auto"><table aria-label={section.title} className={table}><thead><tr><th>{section.name}</th><th className="text-right">{section.count}</th><th className="text-right">{section.total}</th></tr></thead>
        <tbody>{section.rows.map((r,i) => <tr key={i}><td>{r.name}</td><td className="text-right">{r.quantity.toLocaleString("en-PH")}</td><td className="whitespace-nowrap text-right">{money(r.amount)}</td></tr>)}</tbody>
      </table></div>{!section.rows.length && <p className="p-4 text-sm">No matching records.</p>}
      {section.rows === report.customers && report.walkIn > 0 && <p className="border-t p-4 text-sm">Walk-in purchases · {money(report.walkIn)}</p>}
    </section>)}</>}
  </div>;
}
