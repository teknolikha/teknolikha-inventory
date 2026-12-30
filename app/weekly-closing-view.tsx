"use client";

import { useEffect, useState } from "react";
import { PageOutline } from "./loading-screens";
import { ChevronLeft, ChevronRight, CircleCheck } from "lucide-react";
import { addDays, manilaDay, weekEndOf } from "../lib/cash";
import { displayDate } from "../lib/document-format";
import type { ClosingBranch, ClosingLine, ClosingReport } from "../lib/weekly-closing";

// Weekly closing (admins): every Saturday, or earlier before a holiday, record the cash each branch's staff handed over.

const money = (cents: number) => (cents / 100).toLocaleString("en-PH", { style: "currency", currency: "PHP" });
const expected = (line: ClosingLine) => line.opening + line.cashReceived - line.expenses;
const total = (lines: ClosingLine[], value: (line: ClosingLine) => number) => lines.reduce((sum, line) => sum + value(line), 0);
const primaryButton = "inline-flex items-center justify-center gap-2 rounded-xl bg-brand bg-linear-110 from-brand-2 via-brand-purple to-brand-pink px-3.5 py-2.5 text-sm font-semibold text-white shadow-md shadow-brand/30 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButton = "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
const inputClass = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand focus:ring-4 focus:ring-brand/15";

export function WeeklyClosingView({ liveKey, onChanged }: { liveKey: number; onChanged: () => void }) {
  const [report, setReport] = useState<ClosingReport>();
  const [week, setWeek] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/closings" + (week ? "?week=" + week : ""), { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load the weekly closing.");
        setReport(result);
        setError("");
      })
      .catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [week, liveKey, attempt]);

  async function send(payload: Record<string, unknown>) {
    if (!report) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/closings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, weekEnd: report.weekEnd }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save the weekly closing.");
      setReport(result);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save the weekly closing.");
    } finally {
      setBusy(false);
    }
  }

  const alert = error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>;
  if (!report) return <PageOutline shape="closing" label="weekly closing" error={error} attempt={attempt} onRetry={() => { setError(""); setAttempt(count => count + 1); }} />;
  const loading = Boolean(week) && week !== report.weekEnd;
  const currentWeek = weekEndOf(report.today);
  return <div className="grid gap-4">
    <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-brand/12">
      <button type="button" aria-label="Previous week" disabled={busy || loading} className={secondaryButton} onClick={() => setWeek(addDays(report.weekEnd, -7))}><ChevronLeft size={16} /></button>
      <p className="min-w-0 flex-1 text-center text-sm"><strong className="block text-slate-900">Week ending Saturday, {displayDate(report.weekEnd)}</strong>
        <span className="text-xs text-slate-500">{displayDate(report.weekStart)} to {displayDate(report.weekEnd)}</span></p>
      <button type="button" aria-label="Next week" disabled={busy || loading || report.weekEnd >= currentWeek} className={secondaryButton} onClick={() => setWeek(addDays(report.weekEnd, 7))}><ChevronRight size={16} /></button>
      {report.weekEnd !== currentWeek && <button type="button" disabled={busy || loading} className={secondaryButton} onClick={() => setWeek(currentWeek)}>This week</button>}
    </div>
    {alert}
    {!report.due && <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900">This week is not finished yet, but you can record it now if the staff hand over the cash early, for example before a holiday. Cash and expenses entered after that go to next week.</p>}
    {report.withoutBranch.length > 0 && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Not included because they have no branch: {report.withoutBranch.join(", ")}. Set their branch in Settings.</p>}
    {report.branches.map(branch => <BranchClosing key={branch.id + report.weekEnd + (branch.closed?.id ?? "")} branch={branch} due={report.due} canRecord={report.canRecord} weekEnd={report.weekEnd} busy={busy || loading}
      onRecord={(handedOver, note) => void send({ action: "record", branchId: branch.id, handedOver, note })}
      onReopen={() => { if (window.confirm(`Reopen ${branch.name} for this week? The recorded amounts are removed and you can enter them again.`)) void send({ action: "reopen", branchId: branch.id }); }} />)}
    <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-brand/12">
      <h2 className="border-b border-slate-100 px-5 py-3 font-bold text-slate-900">Recorded closings</h2>
      {!report.history.length ? <p className="px-5 py-4 text-sm text-slate-500">None yet. The first one you record will show here.</p> : <div className="overflow-x-auto"><table aria-label="Recorded closings" className="w-full min-w-[560px] text-left text-sm">
        <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-5 py-2">Week ending</th><th className="px-3 py-2">Branch</th><th className="px-3 py-2 text-right">Expected</th><th className="px-3 py-2 text-right">Handed over</th><th className="px-3 py-2 text-right">Left with staff</th><th className="px-5 py-2">Recorded by</th></tr></thead>
        <tbody className="divide-y divide-slate-100">{report.history.map(row => <tr key={row.id}>
          <td className="px-5 py-2"><button type="button" className="font-semibold text-blue-700 hover:underline" onClick={() => setWeek(row.weekEnd)}>{displayDate(row.weekEnd)}</button></td>
          <td className="px-3 py-2">{row.branch}</td><td className="px-3 py-2 text-right tabular-nums">{money(row.expected)}</td><td className="px-3 py-2 text-right font-semibold tabular-nums">{money(row.handedOver)}</td>
          <td className="px-3 py-2 text-right tabular-nums">{money(row.expected - row.handedOver)}</td><td className="px-5 py-2">{row.closedBy}</td></tr>)}</tbody>
      </table></div>}
    </section>
  </div>;
}

function BranchClosing({ branch, due, canRecord, weekEnd, busy, onRecord, onReopen }: {
  branch: ClosingBranch; due: boolean; canRecord: boolean; weekEnd: string; busy: boolean;
  onRecord: (handedOver: Record<string, string>, note: string) => void; onReopen: () => void;
}) {
  // Left empty on purpose: type the cash actually counted, not the figure the app expects.
  const [handed, setHanded] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const { lines, closed } = branch;
  const given = (line: ClosingLine) => line.handedOver ?? Math.round((Number(handed[line.userId]) || 0) * 100);
  const entering = canRecord && !closed && !branch.skipped;
  const closedDay = closed ? manilaDay(new Date(closed.createdAt)) : "";
  const showHanded = entering || Boolean(closed);
  const cell = "px-3 py-2.5 text-right tabular-nums whitespace-nowrap";
  const signed = (cents: number) => <span className={cents < 0 ? "text-rose-700" : ""}>{money(cents)}</span>;
  return <form onSubmit={event => { event.preventDefault(); onRecord(handed, note); }} className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-brand/12">
    <div className="flex flex-wrap items-center justify-between gap-2 bg-brand-tint/60 px-5 py-3">
      <h2 className="text-sm font-bold uppercase tracking-wide text-brand-strong">{branch.name}</h2>
      {closed ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><CircleCheck size={15} /> Recorded by {closed.closedBy} on {displayDate(closedDay)}</span>
        : <span className="text-xs font-semibold text-amber-700">{branch.skipped ? "Included in a later closing" : due ? "Not recorded yet" : "In progress"}</span>}
    </div>
    {!lines.length ? <p className="px-5 py-4 text-sm text-slate-500">No staff in this branch.</p> : <>
      <div className="overflow-x-auto"><table aria-label={`${branch.name} closing`} className="w-full min-w-[720px] text-left text-sm">
        <thead className="border-b border-slate-100 text-xs text-slate-500"><tr>
          <th className="px-5 py-2">Staff</th><th className={cell}>From before</th><th className={cell}>Cash received</th><th className={cell}>Expenses</th><th className={cell}>Should have</th>
          {showHanded && <><th className={cell}>Handed over</th><th className={cell}>Left with staff</th></>}
        </tr></thead>
        <tbody className="divide-y divide-slate-100">{lines.map(line => <tr key={line.userId}>
          <td className="px-5 py-2.5 font-semibold text-slate-800">{line.name}{line.otherReceived > 0 && <span className="block text-xs font-normal text-slate-500">GCash, bank, cheque: {money(line.otherReceived)}</span>}</td>
          <td className={cell}>{signed(line.opening)}</td><td className={cell}>{money(line.cashReceived)}</td><td className={cell}>{money(line.expenses)}</td><td className={cell + " font-bold"}>{signed(expected(line))}</td>
          {showHanded && <><td className={cell}>{entering ? <input required aria-label={`Cash handed over by ${line.name}`} type="number" inputMode="decimal" min="0" step="0.01" placeholder="0.00" disabled={busy}
            className={inputClass + " ml-auto max-w-32 text-right"} value={handed[line.userId] ?? ""} onChange={event => setHanded({ ...handed, [line.userId]: event.target.value })} /> : money(given(line))}</td>
            <td className={cell}>{signed(expected(line) - given(line))}</td></>}
        </tr>)}</tbody>
        <tfoot className="border-t border-slate-200 bg-slate-50 font-bold text-slate-900"><tr>
          <td className="px-5 py-2.5">Total</td><td className={cell}>{signed(total(lines, line => line.opening))}</td><td className={cell}>{money(total(lines, line => line.cashReceived))}</td><td className={cell}>{money(total(lines, line => line.expenses))}</td><td className={cell}>{signed(total(lines, expected))}</td>
          {showHanded && <><td className={cell}>{money(total(lines, given))}</td><td className={cell}>{signed(total(lines, expected) - total(lines, given))}</td></>}
        </tr></tfoot>
      </table></div>
      {closed && closedDay < weekEnd && <p className="border-t border-slate-100 px-5 py-3 text-sm text-slate-600">Recorded early. Cash and expenses entered after this go to next week, under “From before”.</p>}
      {closed?.note && <p className="whitespace-pre-wrap border-t border-slate-100 px-5 py-3 text-sm text-slate-600">Note: {closed.note}</p>}
      {entering && <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 px-5 py-3">
        <input aria-label={`${branch.name} note`} placeholder="Note (optional), e.g. reason for a difference" maxLength={1000} disabled={busy} className={inputClass + " min-w-[min(100%,14rem)] flex-1"} value={note} onChange={event => setNote(event.target.value)} />
        <button disabled={busy} className={primaryButton}>{busy ? "Please wait…" : "Record closing"}</button></div>}
      {closed?.latest && <div className="flex justify-end border-t border-slate-100 px-5 py-3"><button type="button" disabled={busy} className={secondaryButton} onClick={onReopen}>Reopen to correct</button></div>}
    </>}
  </form>;
}
