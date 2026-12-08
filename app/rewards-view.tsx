"use client";

import { ListTable } from "./list-table";
import { EntryPopup } from "./entry-popup";
import { useState } from "react";
import type { AppSnapshot } from "../lib/invoice-data";

const input = "mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm";
const money = (cents: number) => (cents / 100).toLocaleString("en-PH", { style: "currency", currency: "PHP" });
const balance = (customer: AppSnapshot["customers"][number]) =>
  Math.floor(customer.rewardsEligibleCents / 10000) - customer.rewardsSpent;

export function RewardsView({ data, busy, error, onRedeem }: {
  data: AppSnapshot;
  busy: boolean;
  error: string | null;
  onRedeem: (payload: Record<string, unknown>) => Promise<boolean>;
}) {
  const members = data.customers.filter(c => c.rewardsActive || c.rewardsEligibleCents > 0);
  const [customerId, setCustomerId] = useState("");
  const [failed, setFailed] = useState(false);
  const [invoiceId, setInvoiceId] = useState("");
  const [points, setPoints] = useState("100");
  const customer = members.find(c => c.id === customerId);
  const bills = data.invoices.filter(b => b.customerId === customerId &&
    ["sent", "overdue", "partially_paid"].includes(b.status) && b.total - b.paidAmount >= 10000);
  const bill = bills.find(b => b.id === invoiceId);
  const limit = customer?.rewardsActive && bill
    ? Math.floor(Math.min(balance(customer), (bill.total - bill.paidAmount) / 100) / 100) * 100 : 0;
  const amount = Number(points);
  const redeemed = data.invoices.filter(i => i.rewardDiscount > 0);
  return <div className="space-y-5">
    <p className="rounded-xl bg-sky-50 p-4 text-sm text-sky-900">Active members earn 1 point for every ₱100 paid. 1 point is worth ₱1, redeemed in blocks of 100 on an issued invoice.</p>
    {!members.length ? <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">Activate Rewards in a customer’s profile to start earning points.</p> :
      <ListTable swipeable label="Customer rewards" rows={members} columns={[
        { label: "Customer name", value: c => c.name },
        { label: "Status", value: c => c.rewardsActive ? "Active" : "Inactive" },
        { label: "Available points", value: balance, render: c => balance(c).toLocaleString(), numeric: true },
        { label: "Toward next point", value: c => c.rewardsEligibleCents % 10000, render: c => money(c.rewardsEligibleCents % 10000), numeric: true },
      ]} actions={member => <button disabled={!member.rewardsActive} onClick={() => {
        setCustomerId(member.id); setInvoiceId(""); setPoints("100"); setFailed(false);
      }} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold disabled:opacity-40">Redeem points</button>} />}
    {redeemed.length > 0 && <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="font-bold">Redemption history</h2>
      <ul className="divide-y divide-slate-100">{redeemed.map(i => <li key={i.id} className="flex justify-between gap-3 py-2 text-sm">
        <span>{data.customers.find(c => c.id === i.customerId)?.name ?? "Deleted customer"} · {i.number}</span><strong>{money(i.rewardDiscount)}</strong>
      </li>)}</ul>
    </section>}
    {customer && <EntryPopup title={`Redeem points · ${customer.name}`} busy={busy} onClose={() => setCustomerId("")}>
    <form className="grid gap-4" onSubmit={async event => {
      event.preventDefault();
      if (bill && await onRedeem({ customerId, invoiceId, points: amount, previousCredit: bill.rewardDiscount })) {
        setCustomerId("");
      } else setFailed(true);
    }}>
      <p className="text-sm">Available balance · <strong>{balance(customer).toLocaleString()} points</strong></p>
      {balance(customer) < 100 && <p className="text-sm text-slate-600">You need at least 100 points to redeem.</p>}
      {failed && error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <label>Invoice<select required disabled={!customerId} className={input} value={invoiceId} onChange={event => setInvoiceId(event.target.value)}>
        <option value="">{customerId && !bills.length ? "No issued invoice with at least ₱100 due" : "Select an invoice"}</option>
        {bills.map(b => <option key={b.id} value={b.id}>{b.number} · {money(b.total - b.paidAmount)} due</option>)}
      </select></label>
      <label>Points to redeem<input type="number" required min={100} step={100} max={limit} value={points} className={input} onChange={event => setPoints(event.target.value)} /></label>
      {bill && <p className="text-sm text-slate-600">Up to {limit} points can be applied to this invoice.</p>}
      <button className="justify-self-start rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40" disabled={busy || amount < 100 || amount > limit || amount % 100 !== 0}>Apply rewards discount</button>
    </form></EntryPopup>}
  </div>;
}
