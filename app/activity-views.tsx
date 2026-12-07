"use client";

import { useEffect, useMemo, useState } from "react";
import type { AppSnapshot } from "../lib/invoice-data";
import { purchaseReport } from "../lib/purchase-report";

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
export function LogsView() {
  const [filters, setFilters] = useState({ from: "", to: "", actor: "", action: "" });
  const [page, setPage] = useState(0);
  const [version, refresh] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: LogPage; error?: string }>();
  const [options, setOptions] = useState<Pick<LogPage, "types" | "actors">>({ types: [], actors: [] });
  const key = new URLSearchParams({ ...filters, view: "logs", page: String(page) }).toString();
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
    })().catch(e => { if (!controller.signal.aborted) setResult({ key, error: e.message }); });
    return () => controller.abort();
  }, [key, version]);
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
    </div>
    {!current ? <p role="status">Loading activity…</p> : current.error ? <div role="alert">{current.error} <button className={button} onClick={() => refresh(v => v + 1)}>Retry</button></div> :
      <div className={panel}><div className="list-table-scroll relative overflow-x-auto"><table aria-label="Transaction log" className={table + " min-w-[660px]"}>
        <thead><tr>{["Date and time (PH)", "User", "Transaction type", "Details", "Amount"].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{current.data?.rows.map(row => <tr key={row.id}><td>{dateTime.format(new Date(row.createdAt))}</td><td>{row.actorName}</td><td>{row.action}</td><td>{row.reference}</td><td className="whitespace-nowrap">{row.amount === null ? "—" : money(row.amount)}</td></tr>)}</tbody>
      </table></div>{!current.data?.rows.length && <p className="p-4 text-sm">No transactions match these filters.</p>}</div>}
    <div className="flex items-center gap-3"><button className={button} disabled={!page} onClick={() => setPage(p => p - 1)}>Previous</button>
      <span className="text-sm">Page {page + 1}</span><button className={button} disabled={!current?.data?.more} onClick={() => setPage(p => p + 1)}>Next</button></div>
  </div>;
}

export function ReportsView({ data }: { data: AppSnapshot }) {
  const [range, setRange] = useState({ from: "", to: "" });
  const [itemOrder, setItemOrder] = useState("sales");
  const report = useMemo(() => purchaseReport(data, range.from, range.to), [data, range]);
  const itemRows = itemOrder === "sales" ? report.items : [...report.items].sort((a, b) => b.quantity - a.quantity || b.amount - a.amount);
  return <div className="space-y-5">
    <div className="grid max-w-md grid-cols-2 gap-3 text-sm"><Dates {...range} change={(k,v) => setRange(r => ({ ...r, [k]: v }))} /></div>
    {range.from && range.to && range.from > range.to ? <p role="alert">Choose an end date on or after the start date.</p> : <>
    {[
      { title: "Best-selling items", note: "Issued invoice lines, before invoice discounts.", rows: itemRows, name: "Item", count: "Quantity sold", total: "Sales" },
      { title: "Sales by order source", note: "Issued invoice totals after discounts, grouped by order source.", rows: report.sources, name: "Source", count: "Invoices", total: "Sales" },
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
