"use client";

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { EntryPopup } from "./entry-popup";
import { ListTable, ListActions } from "./list-table";
import { displayDate } from "../lib/document-format";
import { loadDocumentLogo, showPrintablePdf } from "../lib/document-print";
import type { AppSnapshot } from "../lib/invoice-data";
import { JOB_ORDER_STATUSES, jobOrderStatusLabel, sizeSummary, type JobOrderRecord, type JobOrderStatus } from "../lib/job-orders";

type JobOrder = JobOrderRecord;
type Popup = { kind: "edit"; order?: JobOrder } | { kind: "view"; order: JobOrder } | null;

const field = "mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-sm";
const primary = "rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40";
const secondary = "rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-40";
const statusStyle: Record<JobOrderStatus, string> = {
  for_approval: "border-amber-200 bg-amber-50 text-amber-800",
  in_production: "border-violet-200 bg-violet-50 text-violet-800",
  done: "border-emerald-200 bg-emerald-50 text-emerald-800",
};

// Reads a list copied from Excel or Google Sheets: the first line is the header,
// cells are separated by tabs. Markdown code fences around the paste are ignored.
export function parseTsv(text: string) {
  const lines = text.split(/\r?\n/).filter(line => line.trim() && !/^\s*```/.test(line));
  const cells = lines.map(line => line.split("\t").map(cell => cell.trim().replace(/^"(.*)"$/, "$1")));
  const [columns = [], ...rows] = cells;
  return { columns, rows: rows.map(row => columns.map((_, i) => row[i] ?? "")) };
}
const toTsv = (order: Pick<JobOrder, "columns" | "rows">) => [order.columns, ...order.rows].map(row => row.join("\t")).join("\n");

type JobOrderData = { orders: JobOrder[] };
async function callJobOrders(init: RequestInit): Promise<JobOrderData> {
  const res = await fetch("/api/job-orders", init);
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || "Unable to load job orders.");
  return result;
}

function OrderTable({ columns, rows, limit }: { columns: string[]; rows: string[][]; limit?: number }) {
  const shown = limit ? rows.slice(0, limit) : rows;
  return <div className="overflow-x-auto rounded-lg border border-slate-200">
    <table className="w-full border-collapse text-left text-xs">
      <thead className="bg-brand text-white"><tr><th className="px-2 py-1.5 font-semibold">#</th>{columns.map((c, i) => <th key={i} className="px-2 py-1.5 font-semibold">{c}</th>)}</tr></thead>
      <tbody className="divide-y divide-slate-100">{shown.map((row, r) => <tr key={r}>
        <td className="px-2 py-1.5 text-slate-500">{r + 1}</td>{row.map((cell, i) => <td key={i} className="px-2 py-1.5">{cell}</td>)}
      </tr>)}</tbody>
    </table>
    {limit && rows.length > limit && <p className="border-t border-slate-200 px-2 py-1.5 text-xs text-slate-500">…and {rows.length - limit} more rows</p>}
  </div>;
}

function SizeSummary({ columns, rows }: { columns: string[]; rows: string[][] }) {
  const { total, sizes } = sizeSummary(columns, rows);
  return <p className="text-xs text-slate-600">
    {sizes.map(([size, count]) => <span key={size} className="mr-3 inline-block"><strong>{size}</strong> {count}</span>)}
    <span className="inline-block font-semibold text-slate-800">Total {total} pcs</span>
  </p>;
}

export function JobOrdersView({ admin, customers, organization, createCustomer, renderCustomerForm, customerError }: {
  admin: boolean;
  customers: AppSnapshot["customers"];
  organization: AppSnapshot["organization"];
  // The invoice screen's own customer form and save, so new customers are created the same way.
  createCustomer: (payload: Record<string, unknown>) => Promise<string | null>;
  renderCustomerForm: (onSave: (payload: Record<string, unknown>) => void, saving: boolean) => ReactNode;
  customerError: string | null;
}) {
  const [data, setData] = useState<JobOrderData>();
  const [error, setError] = useState("");
  const [popup, setPopup] = useState<Popup>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<JobOrderStatus | "all">("all");
  const [paste, setPaste] = useState("");
  const [copied, setCopied] = useState(false);
  const [customerId, setCustomerId] = useState("");
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [customerFailed, setCustomerFailed] = useState(false);
  const customerById = useMemo(() => new Map(customers.map(c => [c.id, c])), [customers]);
  const sortedCustomers = useMemo(() => customers.filter(c => c.isActive || c.id === customerId).sort((a, b) => a.name.localeCompare(b.name)), [customers, customerId]);
  const parsed = useMemo(() => parseTsv(paste), [paste]);

  useEffect(() => {
    const controller = new AbortController();
    callJobOrders({ cache: "no-store", signal: controller.signal })
      .then(setData, (e: Error) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, []);

  async function request(body: Record<string, unknown>, close = true) {
    setBusy(true);
    setError("");
    try {
      setData(await callJobOrders({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
      if (close) setPopup(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function save(event: FormEvent<HTMLFormElement>, id?: string) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    void request({ action: "save", id, customerId, subject: values.subject, status: values.status, pickupDate: values.pickupDate, notes: values.notes, ...parsed });
  }
  function open(next: Popup) {
    setError("");
    setCopied(false);
    if (next?.kind === "edit") {
      setPaste(next.order ? toTsv(next.order) : "");
      setCustomerId(next.order?.customerId ?? "");
    }
    setPopup(next);
  }
  async function saveCustomer(payload: Record<string, unknown>) {
    setSavingCustomer(true);
    setCustomerFailed(false);
    const id = await createCustomer(payload);
    setSavingCustomer(false);
    if (id) {
      setCustomerId(id);
      setAddingCustomer(false);
    } else setCustomerFailed(true);
  }
  function remove(order: JobOrder) {
    if (window.confirm(`Delete the job order for ${nameOf(order)}? This cannot be undone.`)) void request({ action: "delete", id: order.id });
  }

  // Print preview opens the PDF in a new tab with the print dialog; downloads save PDF or PNG.
  async function output(order: JobOrder, mode: "print" | "pdf" | "png") {
    const popupWindow = mode === "print" ? window.open("", "_blank") : null;
    if (mode === "print" && !popupWindow) {
      setError("Allow pop-ups to open the print preview.");
      return;
    }
    if (popupWindow) {
      popupWindow.opener = null;
      popupWindow.document.body.textContent = "Preparing job order…";
    }
    setError("");
    try {
      const [{ buildJobOrderPdf, jobOrderReference }, logo] = await Promise.all([
        import("../lib/job-order-pdf"),
        loadDocumentLogo(organization.logoUrl),
      ]);
      const pdf = buildJobOrderPdf(order, organization, customerById.get(order.customerId), logo);
      const filename = "job-order-" + jobOrderReference(order);
      if (popupWindow) showPrintablePdf(popupWindow, pdf.output("blob"), "Job Order " + jobOrderReference(order));
      else if (mode === "png") {
        const { pdfToPng, saveBlob } = await import("../lib/document-png");
        saveBlob(await pdfToPng(pdf.output("arraybuffer")), filename + ".png");
      } else pdf.save(filename + ".pdf");
    } catch {
      popupWindow?.close();
      setError(mode === "png" ? "Unable to create the PNG. Please try again." : "Unable to create the PDF. Please try again.");
    }
  }

  const nameOf = (o: JobOrder) => customerById.get(o.customerId)?.name ?? "Unknown customer";
  if (!data) return <p role={error ? "alert" : "status"} className="text-sm">{error || "Loading job orders…"}</p>;
  const term = search.trim().toLocaleLowerCase();
  const rows = data.orders.filter(o => (statusFilter === "all" || o.status === statusFilter)
    && (!term || (nameOf(o) + " " + o.subject + " " + o.notes).toLocaleLowerCase().includes(term)));
  const outputActions = (o: JobOrder) => [
    { label: "Print preview", run: () => void output(o, "print") },
    { label: "Download PDF", run: () => void output(o, "pdf") },
    { label: "Download PNG", run: () => void output(o, "png") },
  ];

  return <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-end gap-3">
      <label className="min-w-0 flex-1 text-xs font-semibold">Search job orders<input type="search" className={field} value={search} onChange={e => setSearch(e.target.value)} placeholder="Customer, subject or notes" /></label>
      <label className="text-xs font-semibold">Status<select className={field} value={statusFilter} onChange={e => setStatusFilter(e.target.value as JobOrderStatus | "all")}>
        <option value="all">All ({data.orders.length})</option>
        {JOB_ORDER_STATUSES.map(s => <option key={s} value={s}>{jobOrderStatusLabel[s]} ({data.orders.filter(o => o.status === s).length})</option>)}
      </select></label>
      <button className={primary} onClick={() => open({ kind: "edit" })}>New job order</button>
    </div>
    {error && !popup && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {rows.length ? <ListTable swipeable newestFirst label="Job orders" rows={rows} columns={[
      { label: "Pickup date", value: o => o.pickupDate || "", render: o => o.pickupDate ? displayDate(o.pickupDate) : "—" },
      { label: "Customer", value: nameOf },
      { label: "Subject", value: o => o.subject, render: o => o.subject || "—" },
      { label: "Status", value: o => JOB_ORDER_STATUSES.indexOf(o.status), render: o => <select aria-label={`Status for ${nameOf(o)}`} disabled={busy} value={o.status}
        onChange={e => void request({ action: "setStatus", id: o.id, status: e.target.value }, false)}
        className={`rounded-full border px-2 py-1 text-xs font-semibold ${statusStyle[o.status]}`}>
        {JOB_ORDER_STATUSES.map(s => <option key={s} value={s}>{jobOrderStatusLabel[s]}</option>)}
      </select> },
      { label: "Pieces", value: o => sizeSummary(o.columns, o.rows).total, numeric: true },
      { label: "Created by", value: o => o.createdBy },
    ]} actions={o => <ListActions label={`Actions for ${nameOf(o)} job order`} options={[
      { label: "View", run: () => open({ kind: "view", order: o }) },
      ...outputActions(o),
      { label: "Edit", run: () => open({ kind: "edit", order: o }) },
      ...(admin ? [{ label: "Delete", run: () => remove(o), danger: true }] : []),
    ]} />} /> : <p role="status" className="rounded-xl border border-slate-200 bg-white p-5 text-sm">{data.orders.length ? "No job orders match." : "No job orders yet."}</p>}

    {popup?.kind === "edit" && <EntryPopup wide title={popup.order ? "Edit job order" : "New job order"} busy={busy} onClose={() => setPopup(null)}>
      <form className="grid gap-3 text-sm" onSubmit={e => save(e, popup.order?.id)}>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <div className="grid gap-3 sm:grid-cols-3">
          <label>Customer<select name="customerId" required className={field} value={customerId}
            onChange={e => { if (e.target.value === "__new") { setCustomerFailed(false); setAddingCustomer(true); } else setCustomerId(e.target.value); }}>
            <option value="" disabled>Choose a customer</option>
            <option value="__new">+ New customer</option>
            {sortedCustomers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
          <label>Pickup date<input name="pickupDate" type="date" className={field} defaultValue={popup.order?.pickupDate} /></label>
          <label>Status<select name="status" className={field} defaultValue={popup.order?.status ?? "for_approval"}>
            {JOB_ORDER_STATUSES.map(s => <option key={s} value={s}>{jobOrderStatusLabel[s]}</option>)}
          </select></label>
        </div>
        <label>Subject <span className="font-normal text-slate-500">(optional)</span><input name="subject" maxLength={200} className={field} defaultValue={popup.order?.subject} placeholder="PTA officers polo shirts" /></label>
        <label>Notes<textarea name="notes" rows={2} maxLength={2000} className={field} defaultValue={popup.order?.notes} placeholder="Fabric, colour, print details" /></label>
        <label>Order list
          <span className="block text-xs font-normal text-slate-500">Copy the rows from Excel or Google Sheets, header row first (for example Name, Designation, Size), and paste here.</span>
          <textarea required rows={6} className={field + " font-mono text-xs"} value={paste} onChange={e => setPaste(e.target.value)} placeholder={"Name\tDesignation\tSize\nDanilo\tPTA Adviser\tLarge"} />
        </label>
        {parsed.columns.length > 0 && <div className="space-y-1">
          <p className="text-xs font-semibold text-slate-600">Preview · {parsed.rows.length} {parsed.rows.length === 1 ? "row" : "rows"}, {parsed.columns.length} {parsed.columns.length === 1 ? "column" : "columns"}</p>
          {parsed.columns.length === 1 && parsed.rows.length > 0 && <p className="text-xs text-amber-700">Only one column was found. Paste straight from the spreadsheet so the columns stay separated by tabs.</p>}
          <OrderTable columns={parsed.columns} rows={parsed.rows} limit={8} />
          <SizeSummary columns={parsed.columns} rows={parsed.rows} />
        </div>}
        <button disabled={busy || !parsed.rows.length} className={primary}>Save job order</button>
      </form>
    </EntryPopup>}

    {popup?.kind === "view" && <EntryPopup wide title={`Job order · ${nameOf(popup.order)}`} busy={false} onClose={() => setPopup(null)}>
      <div className="grid gap-3 text-sm">
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {popup.order.subject && <><dt className="text-slate-500">Subject</dt><dd className="font-semibold">{popup.order.subject}</dd></>}
          <dt className="text-slate-500">Pickup date</dt><dd>{popup.order.pickupDate ? displayDate(popup.order.pickupDate) : "—"}</dd>
          <dt className="text-slate-500">Status</dt><dd>{jobOrderStatusLabel[popup.order.status]}</dd>
          <dt className="text-slate-500">Created by</dt><dd>{popup.order.createdBy}</dd>
          {popup.order.notes && <><dt className="text-slate-500">Notes</dt><dd className="whitespace-pre-wrap">{popup.order.notes}</dd></>}
        </dl>
        <OrderTable columns={popup.order.columns} rows={popup.order.rows} />
        <SizeSummary columns={popup.order.columns} rows={popup.order.rows} />
        <div className="flex flex-wrap gap-2">
          <button className={primary} onClick={() => void output(popup.order, "print")}>Print preview</button>
          <button className={secondary} onClick={() => void output(popup.order, "pdf")}>Download PDF</button>
          <button className={secondary} onClick={() => void output(popup.order, "png")}>Download PNG</button>
          <button className={secondary} onClick={() => open({ kind: "edit", order: popup.order })}>Edit</button>
          <button className={secondary} onClick={() => { void navigator.clipboard.writeText(toTsv(popup.order)).then(() => setCopied(true)); }}>{copied ? "Copied" : "Copy list"}</button>
        </div>
      </div>
    </EntryPopup>}

    {addingCustomer && <EntryPopup title="New customer" busy={savingCustomer} onClose={() => setAddingCustomer(false)}>
      {customerFailed && customerError && <p role="alert" className="mb-3 text-sm text-red-700">{customerError}</p>}
      {renderCustomerForm(payload => void saveCustomer(payload), savingCustomer)}
    </EntryPopup>}
  </div>;
}
