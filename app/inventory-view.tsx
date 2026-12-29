"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { PageOutline } from "./loading-screens";
import { Printer } from "lucide-react";
import { printInventory, type PrintCompany } from "./inventory-print";
import { EntryPopup } from "./entry-popup";
import { ListTable, ListActions } from "./list-table";

type Stock = { id: string; name: string; category: string; unit: string; quantity: number; lowStock: number };
type Movement = { id: string; itemId: string; change: number; note: string; actorName: string; createdAt: string };
type Popup = { kind: "edit"; item?: Stock } | { kind: "in" | "out" | "history"; item: Stock } | null;

const field = "mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-sm";
const primary = "rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40";
const when = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });
const isLow = (s: Stock) => s.quantity <= s.lowStock;

type InventoryData = { items: Stock[]; movements: Movement[] };
async function callInventory(init: RequestInit): Promise<InventoryData> {
  const res = await fetch("/api/inventory", init);
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || "Unable to load inventory.");
  return result;
}

export function InventoryView({ liveKey, admin, company, printedBy }: { liveKey: number; admin: boolean; company: PrintCompany; printedBy: string }) {
  const [data, setData] = useState<InventoryData>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [popup, setPopup] = useState<Popup>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [lowOnly, setLowOnly] = useState(false);

  async function request(body: Record<string, unknown>) {
    setData(await callInventory({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  }
  // A live update that fails to load keeps what is on screen; only the first load reports a problem.
  const loaded = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    callInventory({ cache: "no-store", signal: controller.signal })
      .then(result => { if (controller.signal.aborted) return; loaded.current = true; setData(result); }, (e: Error) => { if (!controller.signal.aborted && !loaded.current) setError(e.message); });
    return () => controller.abort();
  }, [liveKey, attempt]);

  async function save(event: FormEvent<HTMLFormElement>, extra: Record<string, unknown>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      await request({ ...values, ...extra });
      setPopup(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function open(next: Popup) { setError(""); setPopup(next); }

  if (!data) return <PageOutline shape="table" label="inventory" error={error} attempt={attempt} onRetry={() => { setError(""); setAttempt(count => count + 1); }} />;
  const term = search.trim().toLocaleLowerCase();
  const rows = data.items.filter(s => (!lowOnly || isLow(s)) && (!term || (s.name + " " + s.category).toLocaleLowerCase().includes(term)));
  const lowCount = data.items.filter(isLow).length;

  return <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-end gap-3">
      <label className="min-w-0 flex-1 text-xs font-semibold">Search stock<input type="search" className={field} value={search} onChange={e => setSearch(e.target.value)} placeholder="Name or category" /></label>
      <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={lowOnly} onChange={e => setLowOnly(e.target.checked)} />Low stock only ({lowCount})</label>
      <button type="button" disabled={!rows.length} onClick={() => { if (!printInventory(rows, company, lowOnly || term ? `Showing ${rows.length} of ${data.items.length} items${lowOnly ? " · low stock only" : ""}${term ? ` · search "${search.trim()}"` : ""}` : "All stock items", printedBy)) setError("Allow pop-ups for this site to print."); }}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Printer size={16} /> Print</button>
      {admin && <button className={primary} onClick={() => open({ kind: "edit" })}>New stock item</button>}
    </div>
    {error && !popup && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {rows.length ? <ListTable swipeable label="Inventory" rows={rows} columns={[
      { label: "Name", value: s => s.name },
      { label: "Category", value: s => s.category },
      { label: "On hand", value: s => s.quantity, render: s => <strong className={isLow(s) ? "text-rose-700" : ""}>{s.quantity} {s.unit}{isLow(s) ? " · Low" : ""}</strong>, numeric: true },
      { label: "Alert at", value: s => s.lowStock, numeric: true },
    ]} actions={s => <ListActions label={`Actions for ${s.name}`} options={[
      { label: "Stock in", run: () => open({ kind: "in", item: s }) },
      { label: "Stock out", run: () => open({ kind: "out", item: s }) },
      { label: "History", run: () => open({ kind: "history", item: s }) },
      ...(admin ? [{ label: "Edit", run: () => open({ kind: "edit", item: s }) }] : []),
    ]} />} /> : <p role="status" className="rounded-xl border border-slate-200 bg-white p-5 text-sm">{data.items.length ? "No stock matches." : "No stock items yet."}</p>}

    {popup?.kind === "edit" && <EntryPopup title={popup.item ? "Edit stock item" : "New stock item"} busy={busy} onClose={() => setPopup(null)}>
      <form className="grid gap-3 text-sm" onSubmit={e => save(e, { action: "saveItem", id: popup.item?.id })}>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <label>Name<input name="name" required maxLength={120} className={field} defaultValue={popup.item?.name} /></label>
        <label>Category<input name="category" maxLength={60} className={field} defaultValue={popup.item?.category} placeholder="Fabric, ink, paper, shirts" /></label>
        <label>Unit<input name="unit" required maxLength={20} className={field} defaultValue={popup.item?.unit ?? "pcs"} /></label>
        <label>Low stock alert at<input name="lowStock" type="number" min="0" step="0.01" required className={field} defaultValue={popup.item?.lowStock ?? 0} /></label>
        {!popup.item && <label>Starting quantity<input name="quantity" type="number" min="0" step="0.01" required className={field} defaultValue={0} /></label>}
        <button disabled={busy} className={primary}>Save</button>
      </form>
    </EntryPopup>}
    {(popup?.kind === "in" || popup?.kind === "out") && <EntryPopup title={`Stock ${popup.kind} · ${popup.item.name}`} busy={busy} onClose={() => setPopup(null)}>
      <form className="grid gap-3 text-sm" onSubmit={e => save(e, { action: "move", id: popup.item.id, direction: popup.kind })}>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <p>On hand: <strong>{popup.item.quantity} {popup.item.unit}</strong></p>
        <label>Quantity<input name="amount" type="number" min="0.01" step="0.01" required autoFocus className={field} /></label>
        <label>Note<input name="note" maxLength={200} className={field} placeholder="Supplier, order number or reason" /></label>
        <button disabled={busy} className={primary}>Save</button>
      </form>
    </EntryPopup>}
    {popup?.kind === "history" && <EntryPopup title={`History · ${popup.item.name}`} busy={false} onClose={() => setPopup(null)}>
      <ul className="divide-y divide-slate-200 text-sm">{data.movements.filter(m => m.itemId === popup.item.id).map(m => <li key={m.id} className="flex justify-between gap-3 py-2">
        <span>{when.format(new Date(m.createdAt))} · {m.actorName}{m.note ? " · " + m.note : ""}</span><strong>{m.change > 0 ? "+" : ""}{m.change}</strong>
      </li>)}</ul>
    </EntryPopup>}
  </div>;
}
