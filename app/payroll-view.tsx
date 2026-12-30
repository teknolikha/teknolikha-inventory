"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Pencil, Plus, Printer, Trash2, Undo2 } from "lucide-react";
import { displayDate } from "../lib/document-format";
import { advanceBalance, computePay, nextPeriod, openingPeriod, PAY_TYPES, payPeriod, periodDays, periodStartOf, previousPeriod, SCHEDULES,
  type PayPeriod, type PayrollData, type PayrollStaff, type Payslip, type PayType, type RegularSchedule, type Schedule } from "../lib/payroll";
import { EntryPopup } from "./entry-popup";
import type { PrintCompany } from "./inventory-print";
import { PageOutline } from "./loading-screens";
import { printPayslips } from "./payslip-print";

// Payroll. Admins pay salaries (every 15 days, every Friday, or for the dates on-call staff worked), give cash advances and set pay rates; staff see only their own payslips.

const money = (cents: number) => (cents / 100).toLocaleString("en-PH", { style: "currency", currency: "PHP" });
const cents = (value: string) => Math.round((Number(value) || 0) * 100);
const pesos = (value: number) => value ? String(value / 100) : "";
const weekday = (day: string) => new Date(day + "T00:00:00Z").toLocaleDateString("en-PH", { weekday: "long", timeZone: "UTC" });
const primaryButton = "inline-flex items-center justify-center gap-2 rounded-xl bg-brand bg-linear-110 from-brand-2 via-brand-purple to-brand-pink px-3.5 py-2.5 text-sm font-semibold text-white shadow-md shadow-brand/30 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButton = "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
const inputClass = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-brand focus:ring-4 focus:ring-brand/15";
const iconButton = "inline-flex h-10 w-9 shrink-0 sm:w-10 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40";
const panel = "overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-brand/12";
const schedules = Object.keys(SCHEDULES) as Schedule[];
const regular: RegularSchedule[] = ["half", "weekly"];
const paidText = (schedule: Schedule) => "Paid " + SCHEDULES[schedule].replace(/^./, first => first.toLowerCase());
const daysText = (slip: Payslip) => displayDate(slip.periodStart) + (slip.periodEnd === slip.periodStart ? "" : " to " + displayDate(slip.periodEnd));
const POSITIONS = ["Sewer", "Printer operator", "Layout artist", "Cutter", "Cashier", "Helper", "Student (job order)"];
// Pay rates show only in the People tab and while paying someone, not on the Salaries list.
const rateText = (person: { payType: PayType; rate: number; schedule: Schedule }) => person.payType === "fixed" ? money(person.rate) + (person.schedule === "weekly" ? " / week" : " / 15 days") : person.payType === "daily" ? money(person.rate) + " / day" : "Amount varies";

type Popup = { kind: "pay"; staff: PayrollStaff; period: PayPeriod | null } | { kind: "staff"; staff?: PayrollStaff } | { kind: "advance" } | null;
type Tab = "pay" | "people" | "advances";
type Send = (payload: Record<string, unknown>) => Promise<boolean>;

export function PayrollView({ liveKey, company, onChanged }: { liveKey: number; company: PrintCompany; onChanged: () => void }) {
  const [data, setData] = useState<PayrollData>();
  const [chosen, setChosen] = useState<Partial<Record<RegularSchedule, string>>>({});
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [popup, setPopup] = useState<Popup>(null);
  const [tab, setTab] = useState<Tab>("pay");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/payroll", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load payroll.");
        setData(result);
        setError("");
      })
      .catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [liveKey, attempt]);

  const send: Send = async payload => {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/payroll", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save payroll.");
      // Stay on the period being paid; the page would otherwise move on once everyone is paid.
      if (data) setChosen(old => ({ half: old.half || openingPeriod(data, "half"), weekly: old.weekly || openingPeriod(data, "weekly") }));
      setData(result);
      setPopup(null);
      onChanged();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save payroll.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const print = (slips: Payslip[]) => { if (!printPayslips(slips, company)) setError("Your browser blocked the print page. Allow pop-ups for this site and try again."); };
  const open = (next: Popup) => { setError(""); setPopup(next); };

  if (!data) return <PageOutline shape="closing" label="payroll" error={error} attempt={attempt} onRetry={() => { setError(""); setAttempt(count => count + 1); }} />;
  const alert = error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>;
  if (!data.admin) return <div className="grid gap-4">{alert}<MyPayslips data={data} onPrint={slip => print([slip])} /></div>;

  const balance = (id: string) => advanceBalance(id, data.advances, data.payslips);
  // One list per payday schedule; Friday shows only when someone is paid weekly.
  const shown = regular.filter(schedule => data.staff.some(person => person.schedule === schedule) || data.payslips.some(slip => slip.schedule === schedule));

  const undo = (slip: Payslip) => { if (window.confirm(`Undo the ${money(slip.net)} payment to ${slip.staffName}? The payslip and its Salary expense are removed, and you can pay again.`)) void send({ action: "undoPay", id: slip.id }); };
  const tabs: { value: Tab; label: string }[] = [{ value: "pay", label: "Salaries" }, { value: "people", label: "People" }, { value: "advances", label: "Cash advances" }];
  const nobody = <div className={panel + " grid justify-items-center gap-3 px-5 py-10 text-center"}><p className="font-semibold text-slate-900">No one in payroll yet</p>
    <p className="max-w-sm text-sm text-slate-500">Add the people you pay, with or without an app account.</p>
    <button type="button" className={primaryButton} onClick={() => open({ kind: "staff" })}><Plus size={15} /> Add person</button></div>;

  return <div className="grid gap-5">
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
      <div role="tablist" aria-label="Payroll" className="inline-flex rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200">{tabs.map(entry =>
        <button key={entry.value} type="button" role="tab" aria-selected={tab === entry.value} onClick={() => { setError(""); setTab(entry.value); }}
          className={"rounded-lg px-3.5 py-2 text-sm font-semibold transition " + (tab === entry.value ? "bg-brand text-white" : "text-slate-500 hover:text-slate-900")}>{entry.label}</button>)}</div>
      {tab === "people" && data.staff.length > 0 && <button type="button" disabled={busy} className={secondaryButton} onClick={() => open({ kind: "staff" })}><Plus size={15} /> Add person</button>}
      {tab === "advances" && data.staff.length > 0 && <button type="button" disabled={busy} className={secondaryButton} onClick={() => open({ kind: "advance" })}><Plus size={15} /> Give advance</button>}
    </div>
    {!popup && alert}
    {!data.staff.length ? nobody : <>
      {tab === "pay" && <>
        {!data.holidays.length && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">The holiday list could not be loaded, so paydays only skip weekends. Check the date before paying.</p>}
        {shown.map(schedule => <Salaries key={schedule} schedule={schedule} data={data} start={chosen[schedule] || openingPeriod(data, schedule)} busy={busy} balance={balance}
          onStart={start => setChosen(old => ({ ...old, [schedule]: start }))} onPay={(staff, period) => open({ kind: "pay", staff, period })} onPrint={print} onUndo={undo} />)}
        <OnCall data={data} busy={busy} balance={balance} onPay={staff => open({ kind: "pay", staff, period: null })} onPrint={slip => print([slip])} onUndo={undo} />
      </>}
      {tab === "people" && <ul className={panel + " divide-y divide-slate-100"}>{data.staff.map(person => <Row key={person.id} name={person.name} faded={!person.active}
        detail={[person.position, rateText(person), SCHEDULES[person.schedule], !person.active && "Not working"]}>
        <button type="button" disabled={busy} aria-label={"Edit " + person.name} title="Edit" className={iconButton} onClick={() => open({ kind: "staff", staff: person })}><Pencil size={16} /></button>
      </Row>)}</ul>}
      {tab === "advances" && <Advances data={data} busy={busy} balance={balance} onDelete={(id, name, amount) => { if (window.confirm(`Delete the ${money(amount)} cash advance of ${name}?`)) void send({ action: "deleteAdvance", id }); }} />}
    </>}

    {popup?.kind === "pay" && <EntryPopup title={"Pay " + popup.staff.name} busy={busy} onClose={() => open(null)}><PayForm staff={popup.staff} period={popup.period} today={data.today} balance={balance(popup.staff.id)} busy={busy} alert={alert} send={send} /></EntryPopup>}
    {popup?.kind === "advance" && <EntryPopup title="Give cash advance" busy={busy} onClose={() => open(null)}><AdvanceForm people={data.staff.filter(person => person.active)} today={data.today} busy={busy} alert={alert} send={send} /></EntryPopup>}
    {popup?.kind === "staff" && <EntryPopup title={popup.staff ? "Edit " + popup.staff.name : "Add person"} busy={busy} onClose={() => open(null)}><StaffForm staff={popup.staff} data={data} busy={busy} alert={alert} send={send} /></EntryPopup>}
  </div>;
}

// One person or payment: initial, name with a quiet second line, then the amount or button on the right.
function Row({ name, detail, faded, children }: { name: string; detail: (string | false | undefined)[]; faded?: boolean; children: ReactNode }) {
  return <li className={"flex items-center gap-3 px-4 py-3 sm:px-5 " + (faded ? "opacity-60" : "")}>
    <span aria-hidden="true" className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-tint sm:flex text-sm font-bold text-brand-strong">{name.slice(0, 1).toUpperCase()}</span>
    <div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold text-slate-900">{name}</p><p className="text-xs leading-5 text-slate-500">{detail.filter(Boolean).join(" · ")}</p></div>
    {children}
  </li>;
}

function PaidSlip({ slip, busy, onPrint, onUndo }: { slip: Payslip; busy: boolean; onPrint: () => void; onUndo: () => void }) {
  return <><strong className="text-sm tabular-nums text-slate-900">{money(slip.net)}</strong>
    <div className="-mr-2 flex"><button type="button" aria-label={"Print payslip of " + slip.staffName} title="Print payslip" className={iconButton} onClick={onPrint}><Printer size={17} /></button>
      <button type="button" disabled={busy} aria-label={"Undo payment to " + slip.staffName} title="Undo payment" className={iconButton} onClick={onUndo}><Undo2 size={17} /></button></div></>;
}

function Salaries({ schedule, data, start, busy, balance, onStart, onPay, onPrint, onUndo }: {
  schedule: RegularSchedule; data: PayrollData; start: string; busy: boolean; balance: (id: string) => number;
  onStart: (start: string) => void; onPay: (staff: PayrollStaff, period: PayPeriod) => void; onPrint: (slips: Payslip[]) => void; onUndo: (slip: Payslip) => void;
}) {
  const period = payPeriod(start, data.holidays, schedule);
  const current = periodStartOf(data.today, schedule);
  const slips = data.payslips.filter(slip => slip.schedule === schedule && slip.periodStart === start);
  const slipOf = (id: string) => slips.find(slip => slip.staffId === id);
  const people = data.staff.filter(person => (person.active && person.schedule === schedule) || slipOf(person.id));
  const waiting = people.filter(person => !slipOf(person.id)).length;
  const when = schedule === "weekly" ? "week" : "pay period";
  const advance = (id: string) => balance(id) > 0 && money(balance(id)) + " cash advance";
  return <section aria-label={paidText(schedule)} className={panel}>
    <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-4 py-4 sm:px-5">
      <div className="min-w-0 flex-1"><p className="text-xs font-semibold text-brand">{SCHEDULES[schedule]}</p>
        <h2 className="text-lg font-bold text-slate-900">{weekday(period.payday)}, {displayDate(period.payday)}</h2>
        <p className="text-xs leading-5 text-slate-500">Covers {displayDate(period.start)} to {displayDate(period.end)}{period.payday !== period.usual && <span className="block">Moved from {displayDate(period.usual)}: {period.reason.replace(/^a /, "")}</span>}</p></div>
      <div className="-mr-2 flex shrink-0 items-center">
        {start !== current && <button type="button" disabled={busy} className="rounded-lg px-2 py-2 text-xs font-semibold text-brand-strong hover:bg-brand-tint" onClick={() => onStart(current)}>{schedule === "weekly" ? "This week" : "Current"}</button>}
        <button type="button" aria-label={"Previous " + when} title={"Previous " + when} disabled={busy} className={iconButton} onClick={() => onStart(previousPeriod(start, schedule))}><ChevronLeft size={18} /></button>
        <button type="button" aria-label={"Next " + when} title={"Next " + when} disabled={busy || start >= current} className={iconButton} onClick={() => onStart(nextPeriod(start, schedule))}><ChevronRight size={18} /></button>
      </div>
    </div>
    {!people.length ? <p className="px-5 py-6 text-center text-sm text-slate-500">No one to pay for this {when}.</p> : <ul className="divide-y divide-slate-100">{people.map(person => {
      const slip = slipOf(person.id);
      return slip ? <Row key={person.id} name={person.name} detail={[slip.position || person.position, "Paid " + displayDate(slip.paidOn)]}><PaidSlip slip={slip} busy={busy} onPrint={() => onPrint([slip])} onUndo={() => onUndo(slip)} /></Row>
        : <Row key={person.id} name={person.name} detail={[person.position, advance(person.id)]}><button type="button" disabled={busy} aria-label={"Pay " + person.name} className={primaryButton + " px-5"} onClick={() => onPay(person, period)}>Pay</button></Row>; })}</ul>}
    {people.length > 0 && <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2 text-sm sm:px-5">
      <span className={waiting ? "text-slate-500" : "font-semibold text-emerald-700"}>{waiting ? `${people.length - waiting} of ${people.length} paid` : "Everyone is paid"}</span>
      {slips.length > 0 && <span className="flex items-center gap-3"><span className="text-slate-500">Total <strong className="tabular-nums text-slate-900">{money(slips.reduce((sum, slip) => sum + slip.net, 0))}</strong></span>
        {slips.length > 1 && <button type="button" className="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 font-semibold text-brand-strong hover:bg-brand-tint" onClick={() => onPrint(slips)}><Printer size={15} /> Print all</button>}</span>}</div>}
  </section>;
}

// On-call staff: nothing is ever waiting here, so it only lists who can be paid and what they were paid lately.
function OnCall({ data, busy, balance, onPay, onPrint, onUndo }: {
  data: PayrollData; busy: boolean; balance: (id: string) => number; onPay: (staff: PayrollStaff) => void; onPrint: (slip: Payslip) => void; onUndo: (slip: Payslip) => void;
}) {
  const [history, setHistory] = useState(false);
  const people = data.staff.filter(person => person.active && person.schedule === "oncall");
  const slips = data.payslips.filter(slip => slip.schedule === "oncall");
  if (!people.length && !slips.length) return null;
  return <section aria-label="On-call staff" className={panel}>
    <div className="border-b border-slate-100 px-4 py-4 sm:px-5"><p className="text-xs font-semibold text-brand">{SCHEDULES.oncall}</p><h2 className="text-lg font-bold text-slate-900">On-call staff</h2>
      <p className="text-xs leading-5 text-slate-500">No fixed payday. Pay them for the dates they worked.</p></div>
    {people.length > 0 && <ul className="divide-y divide-slate-100">{people.map(person => { const last = slips.find(slip => slip.staffId === person.id);
      return <Row key={person.id} name={person.name} detail={[person.position, balance(person.id) > 0 && money(balance(person.id)) + " cash advance", last && "Last worked " + displayDate(last.periodEnd)]}>
        <button type="button" disabled={busy} aria-label={"Pay " + person.name} className={primaryButton + " px-5"} onClick={() => onPay(person)}>Pay</button></Row>; })}</ul>}
    {slips.length > 0 && <><button type="button" aria-expanded={history} className="flex w-full items-center justify-between border-t border-slate-100 bg-slate-50 px-4 py-3.5 text-sm font-semibold text-slate-600 hover:text-slate-900 sm:px-5" onClick={() => setHistory(!history)}>
      Past payments ({slips.length})<ChevronRight size={16} className={"transition " + (history ? "rotate-90" : "")} /></button>
      {history && <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto border-t border-slate-100">{slips.map(slip => <Row key={slip.id} name={slip.staffName} detail={[daysText(slip)]}><PaidSlip slip={slip} busy={busy} onPrint={() => onPrint(slip)} onUndo={() => onUndo(slip)} /></Row>)}</ul>}</>}
  </section>;
}

function Advances({ data, busy, balance, onDelete }: { data: PayrollData; busy: boolean; balance: (id: string) => number; onDelete: (id: string, name: string, amount: number) => void }) {
  const owing = data.staff.filter(person => balance(person.id) > 0);
  if (!data.advances.length) return <p className={panel + " px-5 py-10 text-center text-sm text-slate-500"}>No cash advances yet. Each one is deducted the next time you pay that person.</p>;
  return <>
    <section className={panel}><h2 className="border-b border-slate-100 px-4 py-3.5 text-sm font-bold text-slate-900 sm:px-5">Still to deduct</h2>
      {!owing.length ? <p className="px-5 py-6 text-center text-sm text-slate-500">Every cash advance is already deducted.</p>
        : <ul className="divide-y divide-slate-100">{owing.map(person => <Row key={person.id} name={person.name} detail={[person.position]}><strong className="text-sm tabular-nums text-slate-900">{money(balance(person.id))}</strong></Row>)}</ul>}</section>
    <section className={panel}><h2 className="border-b border-slate-100 px-4 py-3.5 text-sm font-bold text-slate-900 sm:px-5">Given</h2>
      <ul className="max-h-[32rem] divide-y divide-slate-100 overflow-y-auto">{data.advances.map(row => { const name = data.staff.find(person => person.id === row.staffId)?.name ?? "";
        return <Row key={row.id} name={name} detail={[displayDate(row.day), row.note]}><strong className="text-sm tabular-nums text-slate-900">{money(row.amount)}</strong>
          <button type="button" disabled={busy} aria-label={"Delete cash advance of " + name} title="Delete" className={iconButton + " -mr-2"} onClick={() => onDelete(row.id, name, row.amount)}><Trash2 size={16} /></button></Row>; })}</ul></section>
  </>;
}

const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) =>
  <label className="grid content-start gap-1.5 text-sm font-semibold text-slate-700">{label}{children}{hint && <span className="text-xs font-normal text-slate-500">{hint}</span>}</label>;
const Money = (props: { value: string; onChange: (value: string) => void; required?: boolean; max?: number }) =>
  <input type="number" inputMode="decimal" min="0" step="0.01" max={props.max} placeholder="0.00" required={props.required} className={inputClass} value={props.value} onChange={event => props.onChange(event.target.value)} />;

function PayForm({ staff, period, today, balance, busy, alert, send }: { staff: PayrollStaff; period: PayPeriod | null; today: string; balance: number; busy: boolean; alert: ReactNode; send: Send }) {
  const [form, setForm] = useState({ days: "", amount: "", overtime: "", bonus: "", deductions: "", note: "", paidOn: today, periodStart: today, periodEnd: today });
  // On-call staff have no pay period: the dates they worked are typed here.
  const range = period ?? { start: form.periodStart, end: form.periodEnd };
  // Follows the salary until it is typed: the whole advance, or as much of it as the salary covers.
  const [typedAdvance, setTypedAdvance] = useState<string | null>(null);
  const [extras, setExtras] = useState(false);
  const set = (key: keyof typeof form) => (value: string) => setForm(old => ({ ...old, [key]: value }));
  const entry = { days: Number(form.days) || 0, amount: cents(form.amount), overtime: cents(form.overtime), bonus: cents(form.bonus), deductions: cents(form.deductions), advance: 0 };
  const { basic, earned } = computePay(staff, entry);
  const advance = typedAdvance ?? pesos(Math.max(0, Math.min(balance, earned)));
  const net = earned - cents(advance);
  const submit = (event: FormEvent) => { event.preventDefault(); void send({ action: "pay", staffId: staff.id, ...form, periodStart: range.start, periodEnd: range.end, advance }); };
  return <form onSubmit={submit} className="grid gap-4">
    <p className="text-sm text-slate-600">{period && displayDate(period.start) + " to " + displayDate(period.end) + " · "}{rateText(staff)}</p>
    {!period && <div className="grid grid-cols-2 gap-4"><Field label="First day worked"><input type="date" required max={today} className={inputClass} value={form.periodStart} onChange={event => setForm(old => ({ ...old, periodStart: event.target.value, periodEnd: old.periodEnd < event.target.value ? event.target.value : old.periodEnd }))} /></Field>
      <Field label="Last day worked"><input type="date" required min={form.periodStart} max={today} className={inputClass} value={form.periodEnd} onChange={event => set("periodEnd")(event.target.value)} /></Field></div>}
    {staff.payType === "daily" && <Field label="Days worked" hint="Use .5 for a half day, for example 5.5"><input type="number" inputMode="decimal" min="0" max={range.start && range.end ? periodDays(range) : undefined} step="0.5" required className={inputClass} value={form.days} onChange={event => set("days")(event.target.value)} /></Field>}
    {staff.payType === "varies" && <Field label={period ? "Salary for this period" : "Salary for these dates"}><Money required value={form.amount} onChange={set("amount")} /></Field>}
    <div className="grid grid-cols-2 gap-4">
      {balance > 0 && <Field label="Deduct advance" hint={"Of " + money(balance)}><Money max={balance / 100} value={advance} onChange={setTypedAdvance} /></Field>}
      <Field label="Date paid"><input type="date" required max={today} className={inputClass} value={form.paidOn} onChange={event => set("paidOn")(event.target.value)} /></Field>
    </div>
    {!extras ? <button type="button" className="inline-flex items-center gap-1.5 justify-self-start rounded-lg py-1 text-sm font-semibold text-brand-strong hover:underline" onClick={() => setExtras(true)}><Plus size={15} /> Overtime, bonus, deductions or note</button> : <>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Overtime"><Money value={form.overtime} onChange={set("overtime")} /></Field>
        <Field label="Bonus, other pay"><Money value={form.bonus} onChange={set("bonus")} /></Field>
        <Field label="Deductions" hint="Absences, late, damages"><Money value={form.deductions} onChange={set("deductions")} /></Field>
      </div>
      <Field label="Note (optional)"><input maxLength={500} className={inputClass} value={form.note} onChange={event => set("note")(event.target.value)} /></Field>
    </>}
    <div className="flex items-center justify-between rounded-xl bg-brand-tint/60 px-4 py-3"><span className="text-sm text-slate-600">Salary {money(basic)}<strong className="block text-slate-900">Net pay to give</strong></span>
      <strong className={"text-xl tabular-nums " + (net < 0 ? "text-rose-700" : "text-brand-strong")}>{money(net)}</strong></div>
    {alert}
    <button disabled={busy || earned <= 0 || net < 0} className={primaryButton}>{busy ? "Please wait…" : "Record payment"}</button>
    <p className="text-xs text-slate-500">Also adds {money(Math.max(0, earned))} to Expenses under Salary.</p>
  </form>;
}

function AdvanceForm({ people, today, busy, alert, send }: { people: PayrollStaff[]; today: string; busy: boolean; alert: ReactNode; send: Send }) {
  const [staffId, setStaffId] = useState("");
  const [amount, setAmount] = useState("");
  const [day, setDay] = useState(today);
  const [note, setNote] = useState("");
  return <form className="grid gap-4" onSubmit={event => { event.preventDefault(); void send({ action: "advance", staffId, amount, day, note }); }}>
    <Field label="Person"><select required className={inputClass} value={staffId} onChange={event => setStaffId(event.target.value)}><option value="">Choose a person</option>{people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></Field>
    <Field label="Amount given"><Money required value={amount} onChange={setAmount} /></Field>
    <Field label="Date given"><input type="date" required max={today} className={inputClass} value={day} onChange={event => setDay(event.target.value)} /></Field>
    <Field label="Note (optional)"><input maxLength={500} className={inputClass} value={note} onChange={event => setNote(event.target.value)} /></Field>
    <p className="text-xs text-slate-500">It is deducted the next time you pay their salary. It counts in Expenses as part of the salary then, so do not add it to Expenses now.</p>
    {alert}
    <button disabled={busy} className={primaryButton}>{busy ? "Please wait…" : "Save cash advance"}</button>
  </form>;
}

function StaffForm({ staff, data, busy, alert, send }: { staff?: PayrollStaff; data: PayrollData; busy: boolean; alert: ReactNode; send: Send }) {
  const [form, setForm] = useState({ name: staff?.name ?? "", userId: staff?.userId ?? "", position: staff?.position ?? "", schedule: staff?.schedule ?? "half" as Schedule, payType: staff?.payType ?? "fixed" as PayType, rate: staff ? pesos(staff.rate) : "", active: staff?.active ?? true });
  const free = data.accounts.filter(account => account.id === staff?.userId || !data.staff.some(person => person.userId === account.id));
  const used = staff && (data.advances.some(row => row.staffId === staff.id) || data.payslips.some(row => row.staffId === staff.id));
  return <form className="grid gap-4" onSubmit={event => { event.preventDefault(); void send({ action: "saveStaff", id: staff?.id, ...form }); }}>
    <Field label="App account" hint="Link it so this person can see their own payslips. Leave it for people without one."><select className={inputClass} value={form.userId} onChange={event => {
      const account = data.accounts.find(entry => entry.id === event.target.value);
      setForm({ ...form, userId: event.target.value, name: account && (!form.name || data.accounts.some(entry => entry.name === form.name)) ? account.name : form.name }); }}>
      <option value="">No app account</option>{free.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</select></Field>
    <Field label="Name"><input required maxLength={120} className={inputClass} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></Field>
    <Field label="Position" hint="Pick one or type your own"><input maxLength={80} list="payroll-positions" placeholder="e.g. Sewer" className={inputClass} value={form.position} onChange={event => setForm({ ...form, position: event.target.value })} /></Field>
    <datalist id="payroll-positions">{[...new Set([...data.staff.map(person => person.position).filter(Boolean), ...POSITIONS])].map(name => <option key={name} value={name} />)}</datalist>
    <Field label="Payday" hint={form.schedule === "oncall" ? "For students and job order staff. No fixed payday: pay them any time for the dates they worked." : form.schedule === "weekly" ? "Covers Saturday to Friday. If Friday is a holiday, payday is the last working day before it." : "If it is a weekend or holiday, payday is the last working day before it."}><select className={inputClass} value={form.schedule} onChange={event => { const schedule = event.target.value as Schedule; setForm({ ...form, schedule, payType: schedule === "oncall" && form.payType === "fixed" ? "daily" : form.payType }); }}>
      {schedules.map(value => <option key={value} value={value}>{SCHEDULES[value]}</option>)}</select></Field>
    <Field label="How they are paid" hint={form.payType === "varies" ? "For example per piece: you type the total each time you pay." : undefined}><select className={inputClass} value={form.payType} onChange={event => setForm({ ...form, payType: event.target.value as PayType })}>
      {Object.entries(PAY_TYPES).filter(([value]) => form.schedule !== "oncall" || value !== "fixed").map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
    {form.payType !== "varies" && <Field label={form.payType === "daily" ? "Rate per day" : form.schedule === "weekly" ? "Salary per week" : "Salary every 15 days"}><Money required value={form.rate} onChange={rate => setForm({ ...form, rate })} /></Field>}
    {staff && <label className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={form.active} onChange={event => setForm({ ...form, active: event.target.checked })} /> Still working here</label>}
    {alert}
    <div className="flex flex-wrap gap-2"><button disabled={busy} className={primaryButton + " flex-1"}>{busy ? "Please wait…" : "Save"}</button>
      {staff && !used && <button type="button" disabled={busy} className={secondaryButton} onClick={() => { if (window.confirm(`Delete ${staff.name} from payroll?`)) void send({ action: "deleteStaff", id: staff.id }); }}>Delete</button>}</div>
  </form>;
}

function MyPayslips({ data, onPrint }: { data: PayrollData; onPrint: (slip: Payslip) => void }) {
  const balance = data.staff.reduce((sum, person) => sum + advanceBalance(person.id, data.advances, data.payslips), 0);
  return <>
    {balance > 0 && <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900">Cash advance still to be deducted from your salary: <strong>{money(balance)}</strong></p>}
    {!data.payslips.length ? <p className={panel + " px-5 py-10 text-center text-sm text-slate-500"}>No payslips yet. They show here after your salary is recorded.</p>
      : <ul className={panel + " divide-y divide-slate-100"}>{data.payslips.map(slip => <li key={slip.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
        <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-slate-900">{daysText(slip)}</p><p className="text-xs leading-5 text-slate-500">Paid {displayDate(slip.paidOn)}</p></div>
        <strong className="text-sm tabular-nums text-slate-900">{money(slip.net)}</strong>
        <button type="button" aria-label={"Print payslip for " + daysText(slip)} title="Print payslip" className={iconButton + " -mr-2"} onClick={() => onPrint(slip)}><Printer size={17} /></button></li>)}</ul>}
  </>;
}
