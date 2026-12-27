import type { ReactNode } from "react";
import type { AppSnapshot } from "../lib/invoice-data";
import { discountLabel, displayDate, documentTotals, type DiscountType } from "../lib/document-format";
import { pieceUnit, totalQuantity, unpackDescription } from "../lib/document-lines";

type Invoice = AppSnapshot["invoices"][number];
type Quote = AppSnapshot["quotes"][number];
type Line = AppSnapshot["invoiceItems"][number] | AppSnapshot["quoteItems"][number];

// Shown in a document view after "Copy customer link".
export function SharedLinkBox({ link, copied, what }: { link: string; copied: boolean; what: string }) {
  return <div className="rounded-xl bg-brand-tint p-3 text-sm">
    <p className="font-semibold text-slate-900">{copied ? "Customer link copied. Paste it in Messenger or email." : "Customer link (copy it below):"}</p>
    <p className="mt-1 text-xs text-slate-600">Anyone with this link can see this {what} only, without signing in.</p>
    <div className="mt-2 flex gap-2">
      <input readOnly aria-label="Customer link" value={link} onFocus={(event) => event.currentTarget.select()} className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs" />
      <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Open</a>
    </div>
  </div>;
}

const money = (cents: number) => (cents / 100).toLocaleString("en-PH", { style: "currency", currency: "PHP" });
const label = (status: string) => status.replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase());

// Status as coloured text, matching the invoice and quote lists.
const invoiceStatusColor: Record<string, string> = {
  draft: "text-orange-600", sent: "text-green-700", overdue: "text-red-700", paid: "text-blue-700",
  partially_paid: "text-sky-700", void: "text-rose-600",
};
export const quoteStatusColor: Record<string, string> = {
  draft: "text-orange-600", sent: "text-blue-700", approved: "text-green-700", declined: "text-red-700", converted: "text-violet-700",
};
const stageColor: Record<string, string> = {
  Queued: "text-orange-600", Ready: "text-green-600", "In production": "text-blue-700", "Ready for pickup": "text-violet-700", "Picked up": "text-sky-600",
};

// Read-only view of one invoice or quote: details, line items, totals, and the actions passed in.
export function DocumentView({ doc, kind, customerName, lines, itemName, actions, children, afterTotals, stackOnPhone = false }: {
  doc: Invoice | Quote;
  kind: "invoice" | "quote";
  customerName: string;
  lines: Line[];
  itemName: (itemId: string | null) => string;
  actions: ReactNode;
  children?: ReactNode;
  // Shown under the totals, above the actions (the customer link puts the payment history here).
  afterTotals?: ReactNode;
  // The customer link: on phones the items show as a list that fits the screen instead of a table that scrolls sideways.
  stackOnPhone?: boolean;
}) {
  const invoice = kind === "invoice" ? doc as Invoice : null;
  const quote = kind === "quote" ? doc as Quote : null;
  const status = quote?.convertedInvoiceId ? "converted" : doc.status;
  const { discountAmount } = documentTotals(doc.subtotal, doc.discountType as DiscountType, doc.discountValue);
  const sorted = [...lines].sort((a, b) => a.sortOrder - b.sortOrder);
  const row = (name: string, value: ReactNode) => <><dt className="text-slate-500">{name}</dt><dd>{value}</dd></>;
  return <div className="grid gap-4 text-sm">
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      {row("Customer", <strong>{customerName}</strong>)}
      {doc.subject && row("Subject", doc.subject)}
      {invoice ? <>
        {row("Invoice date", displayDate(invoice.invoiceDate))}
        {row("Due date", displayDate(invoice.dueDate))}
        {invoice.pickupDate && row("Pickup date", displayDate(invoice.pickupDate))}
        {invoice.pickupBranch && row("Pickup at", <strong className="text-slate-900">{invoice.pickupBranch}</strong>)}
      </> : quote && row("Quote date", displayDate(quote.quoteDate))}
      {row("Status", <strong className={(quote ? quoteStatusColor : invoiceStatusColor)[status] ?? "text-slate-700"}>{label(status)}</strong>)}
      {invoice && invoice.orderProgress !== "Untracked" && row("Order progress", <strong className={stageColor[invoice.orderProgress] ?? "text-slate-700"}>{invoice.orderProgress}</strong>)}
    </dl>
    {children}
    {stackOnPhone && <div className="overflow-hidden rounded-lg border border-slate-200 sm:hidden">
      <p className="bg-brand px-3 py-2 text-xs font-semibold text-white">Items</p>
      <ul className="divide-y divide-slate-100">{sorted.map((line, index) => {
        const { itemName: name, description } = unpackDescription(line, itemName(line.itemId));
        return <li key={line.id} className="grid gap-1 px-3 py-2.5 text-xs">
          <p className="flex gap-2"><span className="shrink-0 text-slate-400">{index + 1}.</span>
            <span className="min-w-0 break-words">{name && <strong className="block text-slate-900">{name}</strong>}{description && <span className="whitespace-pre-wrap text-slate-600">{description}</span>}</span></p>
          <p className="flex items-baseline justify-between gap-3 pl-5 tabular-nums">
            <span className="text-slate-500">{line.quantity} {pieceUnit(line.unit, line.quantity)} × {money(line.unitPrice)}</span>
            <strong className="text-slate-900">{money(line.amount)}</strong></p>
        </li>;
      })}</ul>
      {!sorted.length && <p className="p-3 text-xs text-slate-500">No line items.</p>}
    </div>}
    <div className={`overflow-x-auto rounded-lg border border-slate-200 ${stackOnPhone ? "hidden sm:block" : ""}`}>
      <table className="w-full min-w-[480px] border-collapse text-left text-xs">
        <thead className="bg-brand text-white"><tr>
          <th className="px-3 py-2 font-semibold">#</th><th className="px-3 py-2 font-semibold">Item &amp; description</th>
          <th className="px-3 py-2 text-right font-semibold">Qty</th><th className="px-3 py-2 text-right font-semibold">Rate</th><th className="px-3 py-2 text-right font-semibold">Amount</th>
        </tr></thead>
        <tbody className="divide-y divide-slate-100">{sorted.map((line, index) => {
          const { itemName: name, description } = unpackDescription(line, itemName(line.itemId));
          return <tr key={line.id}>
            <td className="px-3 py-2 align-top text-slate-400">{index + 1}</td>
            <td className="px-3 py-2 align-top">{name && <strong className="block text-slate-900">{name}</strong>}{description && <span className="whitespace-pre-wrap text-slate-600">{description}</span>}</td>
            <td className="whitespace-nowrap px-3 py-2 text-right align-top tabular-nums">{line.quantity} {pieceUnit(line.unit, line.quantity)}</td>
            <td className="whitespace-nowrap px-3 py-2 text-right align-top tabular-nums">{money(line.unitPrice)}</td>
            <td className="whitespace-nowrap px-3 py-2 text-right align-top tabular-nums">{money(line.amount)}</td>
          </tr>;
        })}</tbody>
      </table>
      {!sorted.length && <p className="p-3 text-slate-500">No line items.</p>}
    </div>
    <dl className="ml-auto grid w-full max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1 tabular-nums">
      {invoice && sorted.length > 0 && <><dt className="text-slate-500">Total items</dt><dd className="text-right font-semibold text-slate-900">{totalQuantity(sorted)}</dd></>}
      <dt className="text-slate-500">Subtotal</dt><dd className="text-right">{money(doc.subtotal)}</dd>
      {discountAmount > 0 && <><dt className="text-slate-500">{discountLabel(doc.discountType as DiscountType, doc.discountValue)}</dt><dd className="text-right">−{money(discountAmount)}</dd></>}
      {invoice && invoice.rewardDiscount > 0 && <><dt className="text-slate-500">Rewards redeemed</dt><dd className="text-right">−{money(invoice.rewardDiscount)}</dd></>}
      <dt className="font-bold text-slate-900">Total</dt><dd className="text-right font-bold text-slate-900">{money(doc.total)}</dd>
      {invoice && <>
        <dt className="text-slate-500">Paid</dt><dd className="text-right">{money(invoice.paidAmount)}</dd>
        <div className="col-span-2 -mx-2 flex justify-between gap-6 rounded bg-brand-tint px-2 py-1 font-bold text-slate-900"><dt>Balance due</dt><dd>{money(Math.max(0, invoice.total - invoice.paidAmount))}</dd></div>
      </>}
    </dl>
    {afterTotals}
    <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">{actions}</div>
  </div>;
}
