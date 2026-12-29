"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { PageOutline } from "./loading-screens";
import { CalendarClock, ChevronLeft, ChevronRight, CircleCheck, ClipboardList, Eye, FileText, Image as ImageIcon, Pencil, Plus, Printer, Search, Trash2, UserRound } from "lucide-react";
import type { AppSnapshot } from "../lib/invoice-data";
import { orderStages } from "../lib/orders";
import { EntryPopup } from "./entry-popup";
import { RichTextEditor, RichTextView, firstPicture, smallPicture, markdownPreview, markdownToHtml, pictureCount } from "./rich-text-editor";
import { OrderTable, SizeSummary } from "./job-order-table";
import { jobOrderReference, jobOrderStatusLabel, type JobOrderStatus } from "../lib/job-orders";
import { displayDate } from "../lib/document-format";
import { pieceUnit, totalQuantity, unpackDescription } from "../lib/document-lines";
import type { PrintCompany } from "./inventory-print";
import { printProductionCard } from "./production-print";
import { useLocalSetting } from "../lib/local-setting";

// Production Board: one card per order, moved Queued → Ready → Production → Ready for pickup → Done.
// Done is the invoice's "Picked up"; moving a linked card also moves its invoice.

type Stage = typeof orderStages[number];
type JobOrder = { id: string; number: number; customerId: string; subject: string; pickupDate: string; notes: string; status: JobOrderStatus; columns: string[]; rows: string[][]; createdBy: string };
type InvoiceLine = AppSnapshot["invoiceItems"][number];
type Person = { id: string; name: string; role: string; status: string };
type Card = { id: string; customerId: string; invoiceId: string | null; jobOrderId: string | null; assignedTo: string | null; details: string; stage: Stage; createdBy: string; createdAt: string; updatedAt: string };
type Draft = { id?: string; customerId: string; invoiceId: string; jobOrderId: string; assignedTo: string; details: string; stage: Stage };

const COLUMNS: { stage: Stage; label: string; bar: string; dot: string; tint: string }[] = [
  { stage: "Queued", label: "Queued", bar: "border-t-slate-400", dot: "bg-slate-400", tint: "bg-slate-100 text-slate-600" },
  { stage: "Ready", label: "Ready", bar: "border-t-emerald-500", dot: "bg-emerald-500", tint: "bg-emerald-50 text-emerald-700" },
  { stage: "In production", label: "Production", bar: "border-t-brand", dot: "bg-brand", tint: "bg-brand-tint text-brand-strong" },
  { stage: "Ready for pickup", label: "Ready for pickup", bar: "border-t-amber-500", dot: "bg-amber-500", tint: "bg-amber-50 text-amber-700" },
  { stage: "Picked up", label: "Done", bar: "border-t-sky-500", dot: "bg-sky-500", tint: "bg-sky-50 text-sky-700" },
];
const DONE_SHOWN = 10;
const viewButton = "inline-flex flex-[1_1_6rem] items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-semibold ring-1 transition";
const inputClass = "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15";
const labelClass = "text-xs font-semibold uppercase tracking-[0.08em] text-slate-500";
const primaryButton = "inline-flex items-center justify-center gap-2 rounded-xl bg-brand bg-linear-110 from-brand-2 via-brand-purple to-brand-pink px-3.5 py-2.5 text-sm font-semibold text-white shadow-md shadow-brand/30 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButton = "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
// "all", "me", "none" or a person's id; remembered in this browser only.
const anyFilter = (value: unknown) => typeof value === "string" && value.length <= 80 ? value : undefined;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join("").toUpperCase() || "?";
const AVATAR = ["bg-sky-500 text-white", "bg-amber-500 text-white", "bg-violet-500 text-white", "bg-emerald-500 text-white", "bg-rose-500 text-white", "bg-teal-600 text-white", "bg-orange-500 text-white", "bg-indigo-500 text-white"];
const peso = (cents: number) => (cents / 100).toLocaleString("en-PH", { style: "currency", currency: "PHP" });
const manilaToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
const shortDay = (date: string) => new Date(date + "T00:00:00Z").toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "UTC" });
function addDays(date: string, days: number) {
  const value = new Date(date + "T00:00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
const shortDate = (value: string) => new Date(value).toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" });

// What was ordered on the linked invoice: item (with its description) and quantity. Read from the invoice, so it follows
// later edits. No prices: this is for the people making the order.
function InvoiceItemsTable({ lines, itemName }: { lines: InvoiceLine[]; itemName: (itemId: string | null) => string }) {
  if (!lines.length) return null;
  const sorted = [...lines].sort((a, b) => a.sortOrder - b.sortOrder);
  return <div className="overflow-hidden rounded-lg border border-slate-200">
    <table aria-label="Items ordered" className="w-full border-collapse text-left text-xs">
      <thead className="bg-brand text-white"><tr>
        <th className="w-8 px-3 py-2 font-semibold">#</th><th className="px-3 py-2 font-semibold">Item</th><th className="px-3 py-2 text-right font-semibold">Quantity</th>
      </tr></thead>
      <tbody className="divide-y divide-slate-100 bg-white">{sorted.map((line, index) => {
        const { itemName: name, description } = unpackDescription(line, itemName(line.itemId));
        return <tr key={line.id}>
          <td className="px-3 py-2 align-top text-slate-400">{index + 1}</td>
          <td className="break-words px-3 py-2 align-top">{name && <strong className="block text-slate-900">{name}</strong>}{description && <span className="whitespace-pre-wrap text-slate-600">{description}</span>}</td>
          <td className="whitespace-nowrap px-3 py-2 text-right align-top font-semibold tabular-nums text-slate-900">{line.quantity} {pieceUnit(line.unit, line.quantity)}</td>
        </tr>;
      })}</tbody>
      <tfoot className="border-t border-slate-200 bg-slate-50 font-bold text-slate-900"><tr>
        <td colSpan={2} className="px-3 py-2">Total items</td><td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{totalQuantity(sorted)}</td>
      </tr></tfoot>
    </table>
  </div>;
}

export function ProductionBoard({ liveKey, company, memberName, invoices, invoiceItems, itemName, customers, admin, memberId, openCardId, onCardOpened, onOpenInvoice, onChanged, onReady }: {
  // Changes when someone saved something: load the board again.
  liveKey: number;
  // For the printed card's header and "Handed over by".
  company: PrintCompany;
  memberName: string;
  invoices: AppSnapshot["invoices"];
  // Invoice lines by invoice id, and the catalog name of an item.
  invoiceItems: Map<string, InvoiceLine[]>;
  itemName: (itemId: string | null) => string;
  customers: AppSnapshot["customers"];
  admin: boolean;
  memberId: string;
  // A card to open once loaded (from a notification); onCardOpened clears it from the address.
  openCardId: string | null;
  onCardOpened: () => void;
  onOpenInvoice: (number: string) => void;
  // A linked invoice reached Ready for pickup: offer the message for the customer.
  onReady?: (invoiceId: string) => void;
  // Reloads invoices after a card moved one, so the Invoices page shows the new order progress.
  onChanged: () => void;
}) {
  const [cards, setCards] = useState<Card[]>();
  const [jobOrders, setJobOrders] = useState<JobOrder[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [assigneeFilter, setAssigneeFilter] = useLocalSetting("teknolikha.production.assignee", "all", anyFilter);
  // Job order details shown in a popup over the board.
  const [viewingOrder, setViewingOrder] = useState<JobOrder | null>(null);
  const [viewingCard, setViewingCard] = useState<Card | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [formError, setFormError] = useState("");
  const [search, setSearch] = useState("");
  const [showAllDone, setShowAllDone] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<Stage | null>(null);

  // A live update that fails to load keeps what is on screen; only the first load reports a problem.
  const loaded = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/production", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load the production board.");
        loaded.current = true;
        setCards(result.cards);
        setJobOrders(result.jobOrders ?? []);
        setPeople(result.people ?? []);
      })
      .catch((e: Error) => { if (!controller.signal.aborted && !loaded.current) setError(e.message); });
    return () => controller.abort();
  }, [liveKey, attempt]);

  useEffect(() => {
    if (!cards || !openCardId) return;
    const card = cards.find(entry => entry.id === openCardId);
    const timer = setTimeout(() => {
      onCardOpened();
      if (card) openCard(card);
      else setError("That card is no longer on the board. It may have been removed.");
    }, 0);
    return () => clearTimeout(timer);
    // Runs when the cards arrive or another card is asked for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards === undefined, openCardId]);

  const customerById = useMemo(() => new Map(customers.map(customer => [customer.id, customer])), [customers]);
  const invoiceById = useMemo(() => new Map(invoices.map(invoice => [invoice.id, invoice])), [invoices]);
  const sortedCustomers = useMemo(() => [...customers].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })), [customers]);
  const orderById = useMemo(() => new Map(jobOrders.map(order => [order.id, order])), [jobOrders]);
  const personById = useMemo(() => new Map(people.map(person => [person.id, person])), [people]);
  // Each person keeps one strong colour, by their place in the (name-sorted) team list.
  const avatarColor = (id: string) => AVATAR[Math.max(0, people.findIndex(person => person.id === id)) % AVATAR.length];
  const nameOf = (card: Card) => customerById.get(card.customerId)?.name || "Deleted customer";

  async function send(payload: Record<string, unknown>, touchesInvoice: boolean) {
    const response = await fetch("/api/production", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Unable to save the card.");
    setCards(result.cards);
    setJobOrders(result.jobOrders ?? []);
    setPeople(result.people ?? []);
    if (touchesInvoice) onChanged();
  }

  async function move(card: Card, stage: Stage) {
    if (card.stage === stage) return;
    const before = cards;
    setCards(current => current?.map(entry => entry.id === card.id ? { ...entry, stage, updatedAt: new Date().toISOString() } : entry));
    setError("");
    try {
      await send({ action: "move", id: card.id, stage }, Boolean(card.invoiceId));
      if (stage === "Ready for pickup" && card.invoiceId) onReady?.(card.invoiceId);
    }
    catch (e) { setCards(before); setError(e instanceof Error ? e.message : "Unable to move the card."); }
  }

  async function save() {
    if (!draft) return;
    if (!draft.customerId) { setFormError("Choose a customer."); return; }
    setBusy(true); setFormError("");
    try {
      await send({ action: "save", ...draft }, Boolean(draft.invoiceId));
      setDraft(null);
    } catch (e) { setFormError(e instanceof Error ? e.message : "Unable to save the card."); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!draft?.id || !window.confirm("Remove this card from the board? Its photos are deleted too and cannot be recovered. The invoice is not changed.")) return;
    setBusy(true); setFormError("");
    try { await send({ action: "delete", id: draft.id }, false); setDraft(null); }
    catch (e) { setFormError(e instanceof Error ? e.message : "Unable to remove the card."); }
    finally { setBusy(false); }
  }

  if (!cards) return <PageOutline shape="board" label="production board" error={error} attempt={attempt} onRetry={() => { setError(""); setAttempt(count => count + 1); }} />;

  const term = search.trim().toLocaleLowerCase();
  const today = manilaToday();
  const visible = cards.filter(card => (assigneeFilter === "all" || (assigneeFilter === "me" ? card.assignedTo === memberId
    : assigneeFilter === "none" ? !card.assignedTo : card.assignedTo === assigneeFilter)) && (!term || nameOf(card).toLocaleLowerCase().includes(term)
    || (card.invoiceId && invoiceById.get(card.invoiceId)?.number.toLocaleLowerCase().includes(term))
    || (card.jobOrderId && orderById.has(card.jobOrderId) && jobOrderReference(orderById.get(card.jobOrderId)!).toLocaleLowerCase().includes(term)) || card.details.toLocaleLowerCase().includes(term)
    || (card.assignedTo && personById.get(card.assignedTo)?.name.toLocaleLowerCase().includes(term))));
  // Active people for the picker, plus whoever the open card already has.
  const assignable = people.filter(person => person.status === "active" || person.id === draft?.assignedTo);
  // Invoices already on the board can't get a second card.
  const linked = new Set(cards.filter(card => card.id !== draft?.id).map(card => card.invoiceId));
  const customerInvoices = draft ? invoices.filter(invoice => invoice.customerId === draft.customerId && invoice.status !== "void" && !linked.has(invoice.id))
    .sort((a, b) => b.number.localeCompare(a.number)) : [];
  // The customer's job orders that are not done yet and not on another card (the card's own stays listed).
  const linkedOrders = new Set(cards.filter(card => card.id !== draft?.id).map(card => card.jobOrderId));
  const customerOrders = draft ? jobOrders.filter(order => order.customerId === draft.customerId && !linkedOrders.has(order.id)
    && (order.status !== "done" || order.id === draft.jobOrderId)) : [];
  const chosenInvoice = draft?.invoiceId ? invoiceById.get(draft.invoiceId) : undefined;

  function openCard(card: Card) {
    setFormError("");
    setDraft({ id: card.id, customerId: card.customerId, invoiceId: card.invoiceId ?? "", jobOrderId: card.jobOrderId ?? "", assignedTo: card.assignedTo ?? "", details: card.details, stage: card.stage });
  }

  function printCard(card: Card) {
    const invoice = card.invoiceId ? invoiceById.get(card.invoiceId) : undefined;
    const order = card.jobOrderId ? orderById.get(card.jobOrderId) : undefined;
    const lines = invoice ? [...(invoiceItems.get(invoice.id) ?? [])].sort((a, b) => a.sortOrder - b.sortOrder) : [];
    const pickup = String(invoice?.pickupDate ?? "") || order?.pickupDate || "";
    const opened = printProductionCard({
      customer: nameOf(card), column: COLUMNS.find(entry => entry.stage === card.stage)?.label ?? card.stage,
      assignee: (card.assignedTo && personById.get(card.assignedTo)?.name) || "",
      invoice: invoice?.number ?? "", jobOrder: order ? jobOrderReference(order) : "", subject: invoice?.subject || order?.subject || "",
      pickup: pickup ? displayDate(pickup) : "", pickupAt: invoice?.pickupBranch ?? "",
      items: lines.map(line => {
        const { itemName: name, description } = unpackDescription(line, itemName(line.itemId));
        return { name, description, quantity: `${line.quantity} ${pieceUnit(line.unit, line.quantity)}` };
      }),
      totalItems: totalQuantity(lines), descriptionHtml: markdownToHtml(card.details),
      order: order ? { columns: order.columns, rows: order.rows, notes: order.notes } : null,
    }, company, memberName);
    setError(opened ? "" : "Allow pop-ups for this site to print.");
    if (!opened) setViewingCard(null);
  }

  function drop(event: DragEvent, stage: Stage) {
    event.preventDefault();
    const card = cards?.find(entry => entry.id === event.dataTransfer.getData("text/plain"));
    setDragging(null); setOver(null);
    if (card) void move(card, stage);
  }

  const newCard = (stage: Stage = "Queued") => { setFormError(""); setDraft({ customerId: "", invoiceId: "", jobOrderId: "", assignedTo: "", details: "", stage }); };
  const activePeople = people.filter(person => person.status === "active");
  const filtered = assigneeFilter !== "all" || Boolean(term);

  return <div className="grid gap-4">
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-brand/12">
      <label className="relative min-w-[min(100%,15rem)] flex-[1_1_15rem]"><span className="sr-only">Search cards</span>
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input type="search" placeholder="Search customer, invoice, details…" value={search} onChange={e => setSearch(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-brand focus:bg-white focus:ring-4 focus:ring-brand/15" />
      </label>
      {/* People filter, Jira style: tap an avatar to see only their cards. */}
      <div role="group" aria-label="Filter by person" className="flex flex-wrap items-center gap-2">
        <div className="flex -space-x-1.5">{activePeople.map(person => {
          const on = assigneeFilter === person.id || (assigneeFilter === "me" && person.id === memberId);
          return <button key={person.id} type="button" title={person.name + (person.id === memberId ? " (you)" : "")} aria-pressed={on}
            onClick={() => setAssigneeFilter(on ? "all" : person.id)}
            className={`relative flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold ring-2 transition hover:z-10 hover:-translate-y-0.5 ${avatarColor(person.id)} ${on ? "z-10 ring-brand" : "ring-white"}`}>{initials(person.name)}</button>;
        })}</div>
        <button type="button" aria-pressed={assigneeFilter === "me"} onClick={() => setAssigneeFilter(assigneeFilter === "me" ? "all" : "me")}
          className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition ${assigneeFilter === "me" ? "bg-brand text-white ring-brand" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"}`}>Only my cards</button>
        <button type="button" aria-pressed={assigneeFilter === "none"} onClick={() => setAssigneeFilter(assigneeFilter === "none" ? "all" : "none")}
          className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition ${assigneeFilter === "none" ? "bg-brand text-white ring-brand" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50"}`}>Unassigned</button>
        {filtered && <button type="button" onClick={() => { setAssigneeFilter("all"); setSearch(""); }} className="rounded-full px-2 py-1.5 text-xs font-semibold text-brand hover:bg-brand-tint">Clear</button>}
      </div>
      <button type="button" className={primaryButton + " ml-auto"} onClick={() => newCard()}><Plus size={16} /> New card</button>
    </div>
    {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

    {/* Phones and tablets scroll sideways; wide screens show all four columns. */}
    <div className="-mx-1 flex snap-x snap-mandatory items-start gap-3 overflow-x-auto px-1 pb-2 xl:grid xl:grid-cols-5 xl:overflow-visible">
      {COLUMNS.map((column, columnIndex) => {
        const inColumn = visible.filter(card => card.stage === column.stage);
        const done = column.stage === "Picked up";
        // Done keeps the latest first and shows only the most recent until asked.
        const ordered = done ? [...inColumn].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : inColumn;
        const shown = done && !showAllDone && !term ? ordered.slice(0, DONE_SHOWN) : ordered;
        return <section key={column.stage} aria-label={column.label}
          onDragOver={event => { if (dragging) { event.preventDefault(); setOver(column.stage); } }}
          onDragLeave={() => setOver(current => current === column.stage ? null : current)}
          onDrop={event => drop(event, column.stage)}
          className={`flex w-[82vw] min-w-0 max-w-sm shrink-0 snap-start flex-col rounded-2xl bg-slate-100/80 transition sm:w-72 xl:w-auto xl:max-w-none ${over === column.stage ? "bg-brand-tint ring-2 ring-brand/40" : ""}`}>
          <header className="flex items-center gap-2 px-3 pb-2 pt-3">
            <span className={`h-2 w-2 rounded-full ${column.dot}`} />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">{column.label}</h2>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${column.tint}`}>{inColumn.length}</span>
            {done && <span className="ml-auto text-[10px] font-medium text-slate-400" title="Done cards are deleted 7 days after they are done">Cleared after 7 days</span>}
          </header>
          <ul className="grid min-h-28 grid-cols-[minmax(0,1fr)] content-start gap-2 px-2 pb-1 xl:min-h-[55vh]">
            {shown.map(card => {
              const invoice = card.invoiceId ? invoiceById.get(card.invoiceId) : undefined;
              const order = card.jobOrderId ? orderById.get(card.jobOrderId) : undefined;
              const assignee = card.assignedTo ? personById.get(card.assignedTo) : undefined;
              const balance = invoice ? Math.max(0, invoice.total - invoice.paidAmount) : 0;
              const cover = firstPicture(card.details);
              const preview = markdownPreview(card.details).replace(/\n{2,}/g, "\n");
              const pictures = pictureCount(card.details);
              // Pickup date from the invoice, else the job order. Late or due soon only matters before Done.
              const pickup = String(invoice?.pickupDate ?? "") || order?.pickupDate || "";
              const late = !done && pickup && pickup < today;
              const soon = !done && pickup && !late && pickup <= addDays(today, 2);
              return <li key={card.id} draggable onDragStart={event => { event.dataTransfer.setData("text/plain", card.id); event.dataTransfer.effectAllowed = "move"; setDragging(card.id); }}
                onDragEnd={() => { setDragging(null); setOver(null); }}
                className={`group relative overflow-hidden rounded-xl bg-white shadow-[0_1px_2px_rgba(15,23,42,.08)] ring-1 transition hover:-translate-y-px hover:shadow-md ${late ? "ring-rose-300" : "ring-slate-200 hover:ring-slate-300"} ${dragging === card.id ? "rotate-1 opacity-40" : ""}`}>
                {cover && <button type="button" tabIndex={-1} aria-hidden onClick={() => openCard(card)} className="block w-full">
                  {/* eslint-disable-next-line @next/next/no-img-element -- signed-in pictures from our own API */}
                  <img src={smallPicture(cover)} alt="" loading="lazy" className="h-28 w-full object-cover" />
                </button>}
                <div className="p-3">
                  <button type="button" onClick={() => openCard(card)}
                    className="block w-full cursor-grab pr-7 text-left active:cursor-grabbing" aria-label={`Edit card for ${nameOf(card)}`}>
                    <strong className={`flex items-start gap-1.5 break-words text-sm font-bold ${done ? "text-slate-500" : "text-slate-900"}`}>
                      {done && <CircleCheck size={16} className="mt-px shrink-0 text-sky-500" />}{nameOf(card)}</strong>
                    {preview && <span className="mt-1 line-clamp-3 block whitespace-pre-line break-words text-xs leading-relaxed text-slate-500">{preview}</span>}
                  </button>
                  {/* Edit icon: the obvious way in (the whole card face opens it too). */}
                  <button type="button" onClick={() => openCard(card)} title="Edit card" aria-label={`Edit ${nameOf(card)} card`}
                    className={`absolute right-2 flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-brand-tint hover:text-brand-strong focus-visible:bg-brand-tint focus-visible:text-brand-strong ${cover ? "top-[7.5rem] bg-white/90" : "top-2"}`}><Pencil size={14} /></button>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {invoice && <button type="button" onClick={() => onOpenInvoice(invoice.number)} title="View invoice"
                      className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 transition hover:bg-brand-tint hover:text-brand-strong"><FileText size={12} />{invoice.number.replace(/^TKN-INV-\d{4}-/, "INV-")}</button>}
                    {order && <button type="button" onClick={() => setViewingOrder(order)} title="View job order"
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-100"><ClipboardList size={12} />{jobOrderReference(order)}</button>}
                    {pickup && <span title={late ? "Pickup date has passed" : "Pickup date"}
                      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${late ? "bg-rose-100 text-rose-700" : soon ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>
                      <CalendarClock size={12} />{late ? "Late · " : ""}{shortDay(pickup)}</span>}
                    {invoice && balance > 0 && <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">{peso(balance)} due</span>}
                    {invoice && balance === 0 && <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">Paid</span>}
                    {pictures > (cover ? 1 : 0) && <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400"><ImageIcon size={12} />{pictures}</span>}
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    <button type="button" onClick={() => setViewingCard(card)} className={viewButton + " text-brand-strong ring-brand/25 hover:bg-brand-tint"}><Eye size={13} /> View card</button>
                    {order && <button type="button" onClick={() => setViewingOrder(order)} className={viewButton + " text-emerald-800 ring-emerald-200 hover:bg-emerald-50"}><ClipboardList size={13} /> Job order</button>}
                    <button type="button" onClick={() => printCard(card)} aria-label={`Print ${nameOf(card)} card`} className={viewButton + " text-slate-600 ring-slate-200 hover:bg-slate-50"}><Printer size={13} /> Print</button>
                  </div>
                  <div className="mt-2.5 flex items-center gap-2">
                    <span className="min-w-0 truncate text-[11px] text-slate-400">{shortDate(card.createdAt)}{invoice ? "" : order ? "" : " · No invoice"}</span>
                    {/* Move buttons: always on touch screens, on hover with a mouse. */}
                    <span className="ml-auto flex shrink-0 gap-0.5 transition pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:opacity-100">
                      <button type="button" disabled={columnIndex === 0} onClick={() => move(card, COLUMNS[columnIndex - 1].stage)} title={columnIndex ? `Move to ${COLUMNS[columnIndex - 1].label}` : undefined} aria-label={columnIndex ? `Move to ${COLUMNS[columnIndex - 1].label}` : "Already first"}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-25"><ChevronLeft size={15} /></button>
                      <button type="button" disabled={columnIndex === COLUMNS.length - 1} onClick={() => move(card, COLUMNS[columnIndex + 1].stage)} title={columnIndex < COLUMNS.length - 1 ? `Move to ${COLUMNS[columnIndex + 1].label}` : undefined} aria-label={columnIndex < COLUMNS.length - 1 ? `Move to ${COLUMNS[columnIndex + 1].label}` : "Already done"}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-25"><ChevronRight size={15} /></button>
                    </span>
                    {assignee ? <span title={"Assigned to " + assignee.name + (assignee.id === memberId ? " (you)" : "")}
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ring-2 ring-white ${avatarColor(assignee.id)}`}>{initials(assignee.name)}</span>
                      : <span title="Not assigned" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-dashed border-slate-300 text-slate-300"><UserRound size={14} /></span>}
                  </div>
                </div>
              </li>;
            })}
            {!inColumn.length && <li className={`rounded-xl border-2 border-dashed px-3 py-8 text-center text-xs ${dragging ? "border-brand/40 text-brand" : "border-slate-200 text-slate-400"}`}>{dragging ? "Drop here" : filtered ? "No matching cards" : "No cards yet"}</li>}
          </ul>
          {shown.length < ordered.length && <button type="button" onClick={() => setShowAllDone(true)} className="mx-2 mb-1 rounded-lg py-1.5 text-xs font-semibold text-brand hover:bg-white">Show {ordered.length - shown.length} older</button>}
          {done && showAllDone && ordered.length > DONE_SHOWN && !term && <button type="button" onClick={() => setShowAllDone(false)} className="mx-2 mb-1 rounded-lg py-1.5 text-xs font-semibold text-slate-500 hover:bg-white">Show fewer</button>}
          <button type="button" onClick={() => newCard(column.stage)} className="m-2 mt-1 flex items-center gap-1.5 rounded-lg px-2 py-2 text-left text-sm font-semibold text-slate-500 transition hover:bg-white hover:text-slate-800"><Plus size={16} /> Create</button>
        </section>;
      })}
    </div>

    {viewingCard && (() => {
      const card = viewingCard;
      const invoice = card.invoiceId ? invoiceById.get(card.invoiceId) : undefined;
      const order = card.jobOrderId ? orderById.get(card.jobOrderId) : undefined;
      const assignee = card.assignedTo ? personById.get(card.assignedTo) : undefined;
      const column = COLUMNS.find(entry => entry.stage === card.stage);
      const pickup = String(invoice?.pickupDate ?? "") || order?.pickupDate || "";
      const balance = invoice ? Math.max(0, invoice.total - invoice.paidAmount) : 0;
      return <EntryPopup wide title={nameOf(card)} busy={false} onClose={() => setViewingCard(null)}>
        <div className="grid gap-4 text-sm">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
            <dt className="text-slate-500">Column</dt><dd><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${column?.tint ?? ""}`}>{column?.label ?? card.stage}</span></dd>
            <dt className="text-slate-500">Assigned to</dt><dd className="font-semibold">{assignee ? assignee.name + (assignee.id === memberId ? " (you)" : "") : "Not assigned"}</dd>
            {invoice && <><dt className="text-slate-500">Invoice</dt><dd><span className="font-semibold">{invoice.number}</span> · {peso(invoice.total)}{balance > 0 ? <span className="text-rose-700"> · {peso(balance)} due</span> : <span className="text-emerald-700"> · Paid</span>}</dd></>}
            {order && <><dt className="text-slate-500">Job order</dt><dd className="font-semibold">{jobOrderReference(order)}{order.subject ? " · " + order.subject : ""}</dd></>}
            <dt className="text-slate-500">Pickup date</dt><dd>{pickup ? displayDate(pickup) : "—"}</dd>
            <dt className="text-slate-500">Created</dt><dd>{shortDate(card.createdAt)}</dd>
          </dl>
          {invoice && <InvoiceItemsTable lines={invoiceItems.get(invoice.id) ?? []} itemName={itemName} />}
          <div className="rounded-xl border border-slate-200 px-4 py-3">
            {card.details.trim() ? <RichTextView value={card.details} /> : <p className="text-slate-400">No description.</p>}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {invoice && <button type="button" className={secondaryButton + " mr-auto"} onClick={() => { setViewingCard(null); onOpenInvoice(invoice.number); }}><FileText size={15} /> View invoice</button>}
            {order && <button type="button" className={secondaryButton + (invoice ? "" : " mr-auto")} onClick={() => setViewingOrder(order)}><ClipboardList size={15} /> View job order</button>}
            <button type="button" className={secondaryButton} onClick={() => printCard(card)}><Printer size={15} /> Print</button>
            <button type="button" className={secondaryButton} onClick={() => setViewingCard(null)}>Close</button>
            <button type="button" className={primaryButton} onClick={() => { setViewingCard(null); openCard(card); }}><Pencil size={15} /> Edit card</button>
          </div>
        </div>
      </EntryPopup>;
    })()}
    {viewingOrder && <EntryPopup wide title={`${jobOrderReference(viewingOrder)} · ${customerById.get(viewingOrder.customerId)?.name || "Customer"}`} busy={false} onClose={() => setViewingOrder(null)}>
      <div className="grid gap-3 text-sm">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {viewingOrder.subject && <><dt className="text-slate-500">Subject</dt><dd className="font-semibold">{viewingOrder.subject}</dd></>}
          <dt className="text-slate-500">Pickup date</dt><dd>{viewingOrder.pickupDate ? displayDate(viewingOrder.pickupDate) : "—"}</dd>
          <dt className="text-slate-500">Status</dt><dd>{jobOrderStatusLabel[viewingOrder.status]}</dd>
          <dt className="text-slate-500">Created by</dt><dd>{viewingOrder.createdBy}</dd>
          {viewingOrder.notes && <><dt className="text-slate-500">Notes</dt><dd className="whitespace-pre-wrap">{viewingOrder.notes}</dd></>}
        </dl>
        <OrderTable columns={viewingOrder.columns} rows={viewingOrder.rows} />
        <SizeSummary columns={viewingOrder.columns} rows={viewingOrder.rows} />
        <div className="flex justify-end"><button type="button" className={secondaryButton} onClick={() => setViewingOrder(null)}>Close</button></div>
      </div>
    </EntryPopup>}
    {draft && <EntryPopup wide title={draft.id ? "Edit card" : "New card"} busy={busy} onClose={() => setDraft(null)}>
      <form className="grid gap-4" onSubmit={event => { event.preventDefault(); void save(); }}>
        <fieldset disabled={busy} className="grid gap-4">
          <label className="block"><span className={labelClass}>Customer name</span>
            <select required className={inputClass} value={draft.customerId} onChange={e => setDraft({ ...draft, customerId: e.target.value, invoiceId: "", jobOrderId: "" })}>
              <option value="">Choose a customer</option>
              {sortedCustomers.map(customer => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
            </select>
          </label>
          <label className="block"><span className={labelClass}>Invoice number</span>
            <select className={inputClass} value={draft.invoiceId} disabled={!draft.customerId} onChange={e => setDraft({ ...draft, invoiceId: e.target.value })}>
              <option value="">{draft.customerId ? (customerInvoices.length ? "No invoice yet" : "No open invoices for this customer") : "Choose a customer first"}</option>
              {customerInvoices.map(invoice => <option key={invoice.id} value={invoice.id}>{invoice.number} · {peso(invoice.total)} · {invoice.orderProgress}</option>)}
            </select>
          </label>
          {draft.invoiceId && <InvoiceItemsTable lines={invoiceItems.get(draft.invoiceId) ?? []} itemName={itemName} />}
          {draft.customerId && customerOrders.length > 0 && <label className="block"><span className={labelClass}>Job order</span>
            <select className={inputClass} value={draft.jobOrderId} onChange={e => setDraft({ ...draft, jobOrderId: e.target.value })}>
              <option value="">No job order</option>
              {customerOrders.map(order => <option key={order.id} value={order.id}>{[jobOrderReference(order), order.subject, jobOrderStatusLabel[order.status]].filter(Boolean).join(" · ")}</option>)}
            </select>
          </label>}
          <div><span className={labelClass + " mb-1.5 block"}>Description</span>
            <RichTextEditor key={draft.id ?? "new"} value={draft.details} disabled={busy} placeholder="What to make: design, sizes, quantities, notes… Paste or drop pictures here."
              onChange={details => setDraft(current => current && { ...current, details })} />
          </div>
          <label className="block"><span className={labelClass}>Assign to</span>
            <select className={inputClass} value={draft.assignedTo} onChange={e => setDraft({ ...draft, assignedTo: e.target.value })}>
              <option value="">Not assigned</option>
              {[["admin", "Admins"], ["staff", "Staff"]].map(([role, label]) => {
                const group = assignable.filter(person => (person.role === "admin") === (role === "admin"));
                return group.length ? <optgroup key={role} label={label}>{group.map(person => <option key={person.id} value={person.id}>{person.name}{person.id === memberId ? " (you)" : ""}{person.status !== "active" ? " (inactive)" : ""}</option>)}</optgroup> : null;
              })}
            </select>
          </label>
          {!draft.id && (chosenInvoice && orderStages.some(stage => stage === chosenInvoice.orderProgress)
            ? <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">Starts in <strong>{COLUMNS.find(c => c.stage === chosenInvoice.orderProgress)?.label}</strong>, where this invoice already is.</p>
            : <label className="block"><span className={labelClass}>Column</span>
              <select className={inputClass} value={draft.stage} onChange={e => setDraft({ ...draft, stage: e.target.value as Stage })}>
                {COLUMNS.map(column => <option key={column.stage} value={column.stage}>{column.label}</option>)}
              </select>
            </label>)}
        </fieldset>
        {formError && <p role="alert" className="text-sm text-red-700">{formError}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {draft.id && admin && <button type="button" disabled={busy} onClick={remove} className={secondaryButton + " mr-auto text-red-700"}><Trash2 size={15} /> Remove</button>}
          <button type="button" disabled={busy} className={secondaryButton} onClick={() => setDraft(null)}>Cancel</button>
          <button disabled={busy || !draft.customerId} className={primaryButton}>{busy ? "Saving…" : draft.id ? "Save card" : "Add card"}</button>
        </div>
      </form>
    </EntryPopup>}
  </div>;
}
