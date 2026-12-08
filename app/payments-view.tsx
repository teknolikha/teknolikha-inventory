"use client";

import { useState } from "react";
import type { AppSnapshot } from "../lib/invoice-data";
import { displayDate } from "../lib/document-format";
import { ListTable } from "./list-table";

const money = (c: number) => (c / 100).toLocaleString("en-PH", { style: "currency", currency: "PHP" });
const field = "mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-sm";

export function PaymentsView({ data }: { data: AppSnapshot }) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [method, setMethod] = useState("");
  const [staff, setStaff] = useState("");
  const admin = data.member.role === "admin";
  const invoices = new Map(data.invoices.map(i => [i.id, i]));
  const customers = new Map(data.customers.map(c => [c.id, c.name]));
  const users = new Map(data.users.map(u => [u.id, u.name]));
  const rows = data.payments.filter(p => (!from || p.paymentDate >= from) && (!to || p.paymentDate <= to)
    && (!method || p.method === method) && (!staff || p.createdBy === staff));
  const totals = new Map<string, number>();
  for (const p of rows) totals.set(p.method, (totals.get(p.method) ?? 0) + p.amount);
  const customerOf = (invoiceId: string) => customers.get(invoices.get(invoiceId)?.customerId ?? "") ?? "Deleted customer";

  return <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-xs font-semibold">From<input type="date" className={field} value={from} onChange={e => setFrom(e.target.value)} /></label>
      <label className="text-xs font-semibold">To<input type="date" className={field} value={to} onChange={e => setTo(e.target.value)} /></label>
      <label className="text-xs font-semibold">Method<select className={field} value={method} onChange={e => setMethod(e.target.value)}>
        <option value="">All methods</option>{[...new Set(data.payments.map(p => p.method))].map(m => <option key={m}>{m}</option>)}</select></label>
      {admin && <label className="text-xs font-semibold">Received by<select className={field} value={staff} onChange={e => setStaff(e.target.value)}>
        <option value="">All users</option>{data.users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>}
      <button className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" onClick={() => { setFrom(""); setTo(""); }}>All dates</button>
    </div>
    {!admin && <p className="text-xs text-slate-500">Showing the payments you recorded.</p>}
    <div className="flex flex-wrap gap-3">
      {[["Total", rows.reduce((sum, p) => sum + p.amount, 0)] as const, ...totals].map(([label, amount]) =>
        <div key={label} className="rounded-xl border border-slate-200 bg-white px-4 py-3"><p className="text-xs text-slate-500">{label}</p><p className="font-bold">{money(amount)}</p></div>)}
    </div>
    {rows.length ? <ListTable swipeable newestFirst label="Payments" rows={rows} columns={[
      { label: "Date", value: p => p.paymentDate, render: p => displayDate(p.paymentDate) },
      { label: "Invoice #", value: p => invoices.get(p.invoiceId)?.number ?? "" },
      { label: "Customer", value: p => customerOf(p.invoiceId) },
      { label: "Method", value: p => p.method },
      { label: "Reference", value: p => p.reference },
      ...(admin ? [{ label: "Received by", value: (p: AppSnapshot["payments"][number]) => users.get(p.createdBy) ?? "" }] : []),
      { label: "Amount", value: p => p.amount, render: p => money(p.amount), numeric: true },
    ]} actions={() => null} /> : <p role="status" className="rounded-xl border border-slate-200 bg-white p-5 text-sm">No payments for these filters.</p>}
  </div>;
}
