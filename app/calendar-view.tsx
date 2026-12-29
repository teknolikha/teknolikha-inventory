"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PageOutline } from "./loading-screens";
import { CalendarClock, ChevronLeft, ChevronRight, PackageCheck, PartyPopper, TriangleAlert, Wallet } from "lucide-react";
import type { AppSnapshot } from "../lib/invoice-data";
import { displayDate } from "../lib/document-format";
import type { Holiday } from "../lib/ph-holidays";
import { useLocalSetting } from "../lib/local-setting";
import { jobOrderReference, jobOrderStatusLabel, type JobOrderStatus } from "../lib/job-orders";

// Calendar: invoice pickups, job order pickups, invoice due dates and Philippine holidays, by month.

type CalendarOrder = { id: string; number: number; customerId: string; subject: string; pickupDate: string; status: JobOrderStatus };
type Kind = "pickup" | "jobOrder" | "due" | "holiday";
// facts: shown in the hover card; action: its button text.
type Entry = { key: string; date: string; kind: Kind; title: string; detail: string; tone: string; open: () => void;
  heading: string; facts: [string, string][]; action: string; amount?: number };

const KINDS: { kind: Kind; label: string; dot: string }[] = [
  { kind: "pickup", label: "Invoice pickups", dot: "bg-sky-500" },
  { kind: "jobOrder", label: "Job order pickups", dot: "bg-emerald-500" },
  { kind: "due", label: "Payment due", dot: "bg-amber-500" },
  { kind: "holiday", label: "Holidays", dot: "bg-red-500" },
];
const TONE = {
  sky: "bg-sky-50 text-sky-800 ring-sky-200", emerald: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200", rose: "bg-rose-50 text-rose-800 ring-rose-200",
  done: "bg-slate-50 text-slate-500 ring-slate-200",
};
const DOT: Record<string, string> = {
  [TONE.sky]: "bg-sky-500", [TONE.emerald]: "bg-emerald-500", [TONE.amber]: "bg-amber-500", [TONE.rose]: "bg-rose-500", [TONE.done]: "bg-slate-300",
};
// Labels inside the calendar: white chip with a coloured bar on the left.
const BAR: Record<string, string> = {
  [TONE.sky]: "border-l-sky-500 text-sky-900", [TONE.emerald]: "border-l-emerald-500 text-emerald-900", [TONE.amber]: "border-l-amber-500 text-amber-900",
  [TONE.rose]: "border-l-rose-500 text-rose-800", [TONE.done]: "border-l-slate-300 text-slate-400",
};
const shortDay = (date: string) => new Date(date + "T00:00:00Z").toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
function addDays(date: string, days: number) {
  const value = new Date(date + "T00:00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
// Hidden filters are remembered in this browser only.
const NO_KINDS: Kind[] = [];
const hiddenKinds = (value: unknown) => Array.isArray(value) ? KINDS.map(k => k.kind).filter(kind => value.includes(kind)) : undefined;
const statusLabel = (status: string) => status.replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase());
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const peso = (cents: number) => (cents / 100).toLocaleString("en-PH", { style: "currency", currency: "PHP" });
const manilaToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
const monthName = (month: string) => new Date(month + "-01T00:00:00Z").toLocaleDateString("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });
const longDate = (date: string) => new Date(date + "T00:00:00Z").toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
function shiftMonth(month: string, by: number) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + by);
  return date.toISOString().slice(0, 7);
}

export function CalendarView({ liveKey, invoices, customers, onOpenInvoice, onOpenJobOrder }: {
  liveKey: number;
  invoices: AppSnapshot["invoices"];
  customers: AppSnapshot["customers"];
  onOpenInvoice: (number: string) => void;
  onOpenJobOrder: (ref: string) => void;
}) {
  const today = manilaToday();
  const [orders, setOrders] = useState<CalendarOrder[]>();
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [hidden, setHidden] = useLocalSetting("teknolikha.calendar.hidden", NO_KINDS, hiddenKinds);
  const shown = useMemo(() => new Set(KINDS.map(entry => entry.kind).filter(kind => !hidden.includes(kind))), [hidden]);

  // A live update that fails to load keeps what is on screen; only the first load reports a problem.
  const loaded = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/calendar", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load the calendar.");
        loaded.current = true;
        setOrders(result.jobOrders);
        setHolidays(result.holidays ?? []);
      })
      .catch((e: Error) => { if (!controller.signal.aborted && !loaded.current) setError(e.message); });
    return () => controller.abort();
  }, [liveKey, attempt]);

  // entriesByDate follows the filters; allEntries feeds the month totals and "Coming up".
  const { entriesByDate, allEntries } = useMemo(() => {
    const names = new Map(customers.map(customer => [customer.id, customer.name]));
    const name = (id: string) => names.get(id) || "Customer";
    const list: Entry[] = [];
    for (const invoice of invoices) {
      if (invoice.status === "void") continue;
      const owed = Math.max(0, invoice.total - invoice.paidAmount);
      const card = { heading: invoice.number, action: "View invoice", facts: [
        ["Customer", name(invoice.customerId)], ["Status", statusLabel(invoice.status)], ["Order progress", invoice.orderProgress],
        ["Total", peso(invoice.total)], ["Paid", peso(invoice.paidAmount)], ["Balance", peso(owed)],
        ["Pickup", displayDate(String(invoice.pickupDate ?? ""))], ["Due", displayDate(invoice.dueDate)],
      ] as [string, string][] };
      const pickup = String(invoice.pickupDate ?? "");
      if (pickup) {
        const picked = invoice.orderProgress === "Picked up";
        list.push({ key: "p" + invoice.id, date: pickup, kind: "pickup", title: name(invoice.customerId), detail: `${invoice.number} · ${invoice.orderProgress}`,
          tone: picked ? TONE.done : pickup < today ? TONE.rose : TONE.sky, open: () => onOpenInvoice(invoice.number), ...card });
      }
      const balance = invoice.total - invoice.paidAmount;
      if (invoice.status !== "draft" && balance > 0 && invoice.dueDate) {
        list.push({ key: "d" + invoice.id, date: invoice.dueDate, kind: "due", title: "Due: " + name(invoice.customerId), detail: `${invoice.number} · ${peso(balance)} left`,
          tone: invoice.dueDate < today ? TONE.rose : TONE.amber, open: () => onOpenInvoice(invoice.number), amount: balance, ...card });
      }
    }
    for (const order of orders ?? []) {
      const reference = jobOrderReference(order);
      list.push({ key: "j" + order.id, date: order.pickupDate, kind: "jobOrder", title: name(order.customerId),
        detail: [reference, order.subject, jobOrderStatusLabel[order.status]].filter(Boolean).join(" · "),
        tone: order.status === "done" ? TONE.done : TONE.emerald, open: () => onOpenJobOrder(reference.toLowerCase()),
        heading: reference, action: "View job order", facts: [["Customer", name(order.customerId)], ["Subject", order.subject || "—"],
          ["Status", jobOrderStatusLabel[order.status]], ["Pickup", displayDate(order.pickupDate)]] });
    }
    const byDate = new Map<string, Entry[]>();
    const rank: Record<Kind, number> = { holiday: 0, pickup: 1, jobOrder: 2, due: 3 };
    const valid = list.filter(entry => /^\d{4}-\d{2}-\d{2}$/.test(entry.date)).sort((a, b) => rank[a.kind] - rank[b.kind] || a.title.localeCompare(b.title));
    for (const entry of valid) {
      if (!shown.has(entry.kind)) continue;
      byDate.set(entry.date, [...(byDate.get(entry.date) ?? []), entry]);
    }
    return { entriesByDate: byDate, allEntries: valid };
  }, [invoices, customers, orders, shown, today, onOpenInvoice, onOpenJobOrder]);

  const holidaysByDate = useMemo(() => {
    const byDate = new Map<string, Holiday[]>();
    if (shown.has("holiday")) for (const holiday of holidays) byDate.set(holiday.date, [...(byDate.get(holiday.date) ?? []), holiday]);
    return byDate;
  }, [holidays, shown]);

  // Six weeks starting on the Sunday on or before the 1st, so every month fits the same grid.
  const days = useMemo(() => {
    const first = new Date(month + "-01T00:00:00Z");
    const start = new Date(first);
    start.setUTCDate(1 - first.getUTCDay());
    return Array.from({ length: 42 }, (_, index) => {
      const day = new Date(start);
      day.setUTCDate(start.getUTCDate() + index);
      return day.toISOString().slice(0, 10);
    });
  }, [month]);
  const weeks = days.slice(35).some(day => day.startsWith(month)) ? 6 : 5;

  function pick(date: string) {
    setSelected(date);
    if (!date.startsWith(month)) setMonth(date.slice(0, 7));
  }
  function toggle(kind: Kind) {
    setHidden(hidden.includes(kind) ? hidden.filter(entry => entry !== kind) : [...hidden, kind]);
  }

  if (!orders) return <PageOutline shape="calendar" label="calendar" error={error} attempt={attempt} onRetry={() => { setError(""); setAttempt(count => count + 1); }} />;
  const selectedEntries = entriesByDate.get(selected) ?? [];
  const selectedHolidays = holidaysByDate.get(selected) ?? [];

  // This month at a glance (ignores the filters).
  const inThisMonth = allEntries.filter(entry => entry.date.startsWith(month));
  const openPickups = inThisMonth.filter(entry => (entry.kind === "pickup" || entry.kind === "jobOrder") && entry.tone !== TONE.done);
  const latePickups = openPickups.filter(entry => entry.date < today);
  const dues = inThisMonth.filter(entry => entry.kind === "due");
  const monthHolidays = holidays.filter(holiday => holiday.date.startsWith(month) && !holiday.observance);
  const nextHoliday = monthHolidays.find(holiday => holiday.date >= today) ?? monthHolidays[0];
  const stats = [
    { label: "Pickups", value: String(openPickups.length), note: "Not yet picked up", icon: PackageCheck, color: "bg-sky-50 text-sky-700" },
    { label: "Late pickups", value: String(latePickups.length), note: latePickups.length ? "Past their pickup date" : "All on time", icon: TriangleAlert, color: latePickups.length ? "bg-rose-50 text-rose-700" : "bg-slate-50 text-slate-400" },
    { label: "Payments due", value: peso(dues.reduce((sum, entry) => sum + (entry.amount ?? 0), 0)), note: `${dues.length} unpaid ${dues.length === 1 ? "invoice" : "invoices"}`, icon: Wallet, color: "bg-amber-50 text-amber-700" },
    { label: "Holidays", value: String(monthHolidays.length), note: nextHoliday ? (nextHoliday.date >= today ? "Next: " : "") + nextHoliday.name : "None this month", icon: PartyPopper, color: "bg-red-50 text-red-600" },
  ];
  // Next seven days, open items only, starting today.
  const weekEnd = addDays(today, 6);
  const comingUp = allEntries.filter(entry => entry.date >= today && entry.date <= weekEnd && entry.tone !== TONE.done && shown.has(entry.kind))
    .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8);

  return <div className="grid gap-4">
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{stats.map(stat => <article key={stat.label} className="flex min-w-0 items-start gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-brand/12">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${stat.color}`}><stat.icon size={19} /></span>
      <span className="min-w-0"><span className="block text-xs font-semibold text-slate-500">{stat.label}</span>
        <span className="block truncate text-lg font-bold text-slate-900">{stat.value}</span>
        <span className="block truncate text-[11px] text-slate-400">{stat.note}</span></span>
    </article>)}</div>

    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 rounded-2xl bg-white shadow-sm ring-1 ring-brand/12">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-bold text-slate-900">{monthName(month).split(" ")[0]} <span className="font-medium text-slate-400">{month.slice(0, 4)}</span></h2>
            <div className="flex items-center rounded-xl bg-slate-100 p-0.5">
              <button type="button" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:shadow-sm"><ChevronLeft size={17} /></button>
              <button type="button" onClick={() => pick(today)} className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-white hover:shadow-sm">Today</button>
              <button type="button" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:shadow-sm"><ChevronRight size={17} /></button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">{KINDS.map(({ kind, label, dot }) => <button key={kind} type="button" aria-pressed={shown.has(kind)} onClick={() => toggle(kind)}
            className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 transition ${shown.has(kind) ? "bg-white text-slate-700 ring-slate-200 hover:ring-slate-300" : "bg-slate-50 text-slate-400 ring-transparent line-through"}`}>
            <span className={`h-2 w-2 rounded-full ${shown.has(kind) ? dot : "bg-slate-300"}`} />{label}</button>)}</div>
        </div>

        <div className="grid grid-cols-7 border-b border-slate-100 text-center text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {WEEKDAYS.map((day, index) => <div key={day} className={`py-2 ${index === 0 ? "bg-red-50 text-red-500" : index === 6 ? "bg-sky-50 text-sky-600" : ""}`}>{day}</div>)}
        </div>
        <div className="grid grid-cols-7">{days.slice(0, weeks * 7).map((day, index) => {
          const list = entriesByDate.get(day) ?? [];
          const dayHolidays = holidaysByDate.get(day) ?? [];
          // Public holidays make the date red; observances only show their name.
          const publicHoliday = dayHolidays.some(holiday => !holiday.observance);
          const inMonth = day.startsWith(month);
          const column = index % 7, row = Math.floor(index / 7);
          // Hover cards open away from the calendar's edges.
          const place = `${column >= 4 ? "right-0" : "left-0"} ${row >= weeks - 2 ? "bottom-full pb-1" : "top-full pt-1"}`;
          const tint = column === 0 ? "bg-red-50/70" : column === 6 ? "bg-sky-50/70" : "bg-white";
          return <div key={day} onClick={() => pick(day)}
            className={`group/day relative flex min-h-16 cursor-pointer flex-col items-stretch gap-1 border-b border-r border-slate-100 p-1 transition-colors hover:z-10 focus-within:z-10 sm:min-h-[7.5rem] sm:p-1.5 ${column === 6 ? "border-r-0" : ""} ${tint} ${inMonth ? "" : "[&>*]:opacity-45"} ${index === (weeks - 1) * 7 ? "rounded-bl-2xl" : ""} ${index === weeks * 7 - 1 ? "rounded-br-2xl" : ""} ${day === selected ? "z-[1] !bg-brand-tint/70 shadow-[inset_0_0_0_2px_var(--color-brand)]" : "hover:bg-slate-50"}`}>
            <div className="flex items-center justify-between gap-1">
              <button type="button" onClick={(event) => { event.stopPropagation(); pick(day); }} aria-label={`${longDate(day)}, ${list.length} ${list.length === 1 ? "item" : "items"}`} aria-pressed={day === selected}
                className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${day === today ? "bg-brand text-white shadow-sm shadow-brand/30" : publicHoliday ? "bg-red-100 text-red-600" : column === 0 ? "text-red-500" : column === 6 ? "text-sky-600" : "text-slate-700"}`}>{Number(day.slice(8))}</button>
              {list.length > 3 && <span className="hidden rounded-full bg-slate-100 px-1.5 text-[10px] font-bold text-slate-500 sm:inline">{list.length}</span>}
            </div>
            {dayHolidays.length > 0 && <span className="hidden min-w-0 flex-col sm:flex">{dayHolidays.map(holiday => <span key={holiday.name} title={(holiday.observance ? "Observance: " : "Holiday: ") + holiday.name}
              className={`truncate px-0.5 text-[10px] font-bold uppercase tracking-wide ${holiday.observance ? "text-slate-400" : "text-red-500"}`}>{holiday.name}</span>)}</span>}
            {/* Phones: coloured dots. Larger screens: up to three labels with hover cards, then a count. */}
            {list.length > 0 && <span className="flex flex-wrap gap-0.5 px-0.5 sm:hidden">{list.slice(0, 6).map(entry => <span key={entry.key} className={`h-1.5 w-1.5 rounded-full ${DOT[entry.tone]}`} />)}</span>}
            <div className="hidden min-w-0 flex-col gap-1 sm:flex">
              {list.slice(0, 3).map(entry => <div key={entry.key} className="group/label relative min-w-0">
                <span tabIndex={0} className={`block truncate rounded-md border-l-[3px] bg-white px-1.5 py-0.5 text-[11px] font-semibold shadow-sm ring-1 ring-slate-200/70 outline-none transition hover:ring-slate-300 focus-visible:ring-2 focus-visible:ring-brand ${BAR[entry.tone]}`}>{entry.title}</span>
                <div className={`invisible absolute z-30 w-64 opacity-0 transition-opacity duration-150 group-hover/label:visible group-hover/label:opacity-100 group-focus-within/label:visible group-focus-within/label:opacity-100 ${place}`}>
                  <div role="tooltip" className="cursor-default overflow-hidden rounded-xl bg-white text-left shadow-xl ring-1 ring-slate-200" onClick={(event) => event.stopPropagation()}>
                    <div className={`border-l-4 px-3 py-2 ${BAR[entry.tone]} ${entry.tone}`}>
                      <p className="text-sm font-bold">{entry.heading}</p>
                      <p className="text-[10px] font-bold uppercase tracking-wider opacity-70">{KINDS.find(k => k.kind === entry.kind)?.label.replace(/s$/, "")}</p>
                    </div>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 px-3 py-2.5 text-xs">{entry.facts.map(([label, value]) => <div key={label} className="contents">
                      <dt className="text-slate-500">{label}</dt><dd className={`truncate text-right font-semibold ${label === "Balance" && value !== peso(0) ? "text-rose-700" : "text-slate-800"}`}>{value}</dd>
                    </div>)}</dl>
                    <div className="px-3 pb-3"><button type="button" onClick={entry.open} className="w-full rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white hover:opacity-90">{entry.action}</button></div>
                  </div>
                </div>
              </div>)}
              {list.length > 3 && <span className="px-1 text-[11px] font-semibold text-brand">+{list.length - 3} more</span>}
            </div>
          </div>;
        })}</div>
      </div>

      <aside className="grid gap-4 xl:sticky xl:top-4">
        <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-brand/12">
          <div className="flex items-center gap-3 bg-linear-110 from-brand to-brand-pink px-5 py-4 text-white">
            <span className="text-4xl font-bold leading-none">{Number(selected.slice(8))}</span>
            <span><span className="block text-sm font-bold">{new Date(selected + "T00:00:00Z").toLocaleDateString("en-PH", { weekday: "long", timeZone: "UTC" })}</span>
              <span className="block text-xs text-white/80">{monthName(selected.slice(0, 7))}{selected === today ? " · Today" : ""}</span></span>
          </div>
          <div className="grid gap-2 p-4">
            {selectedHolidays.map(holiday => <p key={holiday.name} className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ring-1 ${holiday.observance ? "bg-slate-50 text-slate-600 ring-slate-200" : "bg-red-50 text-red-700 ring-red-200"}`}>
              <PartyPopper size={15} className="shrink-0" />{holiday.name}
              <span className="ml-auto text-[10px] font-bold uppercase tracking-wider opacity-60">{holiday.observance ? "Observance" : "Holiday"}</span></p>)}
            {selectedEntries.map(entry => <button key={entry.key} type="button" onClick={entry.open}
              className={`flex w-full items-start gap-3 rounded-xl border-l-4 bg-white px-3 py-2.5 text-left shadow-sm ring-1 ring-slate-200 transition hover:ring-slate-300 ${BAR[entry.tone]}`}>
              <span className="min-w-0"><strong className="block truncate text-sm">{entry.title}</strong><span className="block text-xs text-slate-500">{entry.detail}</span></span>
              <span className="ml-auto shrink-0 pt-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">{KINDS.find(k => k.kind === entry.kind)?.label.replace(/s$/, "")}</span>
            </button>)}
            {!selectedEntries.length && !selectedHolidays.length && <p className="py-4 text-center text-sm text-slate-400">Nothing scheduled on this day.</p>}
          </div>
        </section>

        <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-brand/12">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900"><CalendarClock size={16} className="text-brand" /> Coming up <span className="font-medium text-slate-400">· next 7 days</span></h3>
          {comingUp.length ? <ul className="grid gap-1">{comingUp.map(entry => <li key={entry.key}>
            <button type="button" onClick={entry.open} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-slate-50">
              <span className="w-16 shrink-0 text-[11px] font-semibold text-slate-400">{entry.date === today ? "Today" : shortDay(entry.date)}</span>
              <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[entry.tone]}`} />
              <span className="min-w-0 truncate text-sm font-semibold text-slate-700">{entry.title}</span>
            </button>
          </li>)}</ul> : <p className="text-sm text-slate-400">Nothing in the next 7 days.</p>}
        </section>
      </aside>
    </div>
  </div>;
}
