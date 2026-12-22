"use client";

/* eslint-disable @next/next/no-img-element */

import { useState, type ReactNode } from "react";
import type { jsPDF } from "jspdf";
import type { AppSnapshot } from "../../lib/invoice-data";
import { displayDate } from "../../lib/document-format";
import { unpackDescription } from "../../lib/document-lines";
import { loadDocumentLogo, showPrintablePdf } from "../../lib/document-print";
import { jobOrderReference, jobOrderStatusLabel, type JobOrderRecord } from "../../lib/job-orders";
import { DocumentView } from "../document-view";
import { OrderTable, SizeSummary } from "../job-order-table";
import { GcashPay } from "./gcash-pay";

export type PublicOrganization = Pick<AppSnapshot["organization"], "name" | "address" | "phone" | "email" | "tin" | "logoUrl" | "paymentInstructions" | "pdfTemplates" | "gcashName" | "gcashNumber" | "gcashQr">;
export type PublicCustomer = { name: string; contactName: string; billingAddress: string; tin: string; phone: string };

const primary = "inline-flex items-center justify-center rounded-xl bg-linear-110 from-brand-2 to-brand-purple px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-brand/25 disabled:opacity-60";
const secondary = "inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60";
const card = "rounded-2xl bg-white p-5 shadow-sm ring-1 ring-brand/12 sm:p-6";

// PDF, PNG and print buttons for a customer page; build makes the PDF.
function useDownloads(title: string, filename: string, logoUrl: string, build: (logo?: string) => Promise<jsPDF>) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  async function output(mode: "print" | "pdf" | "png") {
    const popup = mode === "print" ? window.open("", "_blank") : null;
    if (mode === "print" && !popup) {
      setError("Allow pop-ups to open the printable copy.");
      return;
    }
    if (popup) {
      popup.opener = null;
      popup.document.title = title;
      popup.document.body.textContent = "Preparing…";
    }
    setWorking(true);
    setError("");
    try {
      const pdf = await build(await loadDocumentLogo(logoUrl));
      if (popup) showPrintablePdf(popup, pdf.output("blob"), title);
      else if (mode === "png") {
        const { pdfToPng, saveBlob } = await import("../../lib/document-png");
        saveBlob(await pdfToPng(pdf.output("arraybuffer")), filename + ".png");
      } else pdf.save(filename + ".pdf");
    } catch {
      popup?.close();
      setError("Sorry, the file could not be created. Please try again.");
    } finally {
      setWorking(false);
    }
  }
  const buttons = <>
    <button disabled={working} className={primary} onClick={() => void output("pdf")}>Download PDF</button>
    <button disabled={working} className={secondary} onClick={() => void output("png")}>Download PNG</button>
    <button disabled={working} className={secondary} onClick={() => void output("print")}>Print</button>
  </>;
  const message = error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null;
  return { buttons, message };
}

// Page frame: business header, the document, payment instructions and a thank-you line.
function Shell({ organization, kindLabel, reference, notice, showPayment, pay, children }: {
  organization: PublicOrganization;
  kindLabel: string;
  reference: string;
  notice?: string;
  showPayment?: boolean;
  pay?: ReactNode;
  children: ReactNode;
}) {
  return <main className="min-h-screen px-4 py-8 sm:py-12">
    <div className="mx-auto max-w-3xl space-y-4">
      <header className={`flex flex-wrap items-center justify-between gap-4 ${card}`}>
        <div className="flex items-center gap-3">
          {organization.logoUrl && <img src={organization.logoUrl} alt="" className="h-12 w-12 rounded-xl object-contain" />}
          <div>
            <p className="text-lg font-bold text-slate-900">{organization.name}</p>
            <p className="text-xs leading-5 text-slate-500">{[organization.address, organization.phone, organization.email].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <div className="ml-auto text-right">
          <p className="text-xs font-bold uppercase tracking-[0.17em] text-brand">{kindLabel}</p>
          <p className="text-lg font-bold text-slate-900">{reference}</p>
        </div>
      </header>
      {notice && <p role="status" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{notice}</p>}
      {pay}
      <section className={card}>{children}</section>
      {showPayment && organization.paymentInstructions && <section className={`${card} text-sm`}>
        <h2 className="font-bold text-slate-900">How to pay</h2>
        <p className="mt-2 whitespace-pre-wrap leading-6 text-slate-600">{organization.paymentInstructions}</p>
      </section>}
      <p className="text-center text-xs text-slate-400">Thank you for your business. Questions about this {kindLabel.toLowerCase()}? Contact {organization.name}{organization.phone ? " at " + organization.phone : ""}.</p>
    </div>
  </main>;
}

type DocumentProps = {
  lines: AppSnapshot["invoiceItems"] | AppSnapshot["quoteItems"];
  itemNames: Record<string, string>;
  customer: PublicCustomer;
  organization: PublicOrganization;
} & (
  | { kind: "invoice"; doc: AppSnapshot["invoices"][number]; payments: { paymentDate: string; method: string; amount: number }[] }
  | { kind: "quote"; doc: AppSnapshot["quotes"][number]; payments?: undefined }
);

// What the customer sees from an invoice or quote link: the business, the document and downloads. Nothing else.
export function CustomerDocument(props: DocumentProps) {
  const { kind, doc, lines, itemNames, customer, organization } = props;
  const type = kind === "invoice" ? "Invoice" : "Quote";
  const itemName = (id: string | null) => (id && itemNames[id]) || "";
  const { buttons, message } = useDownloads(type + " " + doc.number, type.toLowerCase() + "-" + doc.number, organization.logoUrl, async (logo) => {
    const { buildDocumentPdf } = await import("../../lib/document-pdf");
    const date = props.kind === "invoice" ? props.doc.invoiceDate : props.doc.quoteDate;
    return buildDocumentPdf(type, { ...doc, date, payments: props.payments ?? [] },
      organization as AppSnapshot["organization"], customer as unknown as AppSnapshot["customers"][number],
      lines.map(line => ({ ...line, ...unpackDescription(line, itemName(line.itemId)) })), logo);
  });
  const notice = kind === "invoice" && doc.status === "void" ? "This invoice has been cancelled."
    : kind === "quote" && doc.status === "declined" ? "This quote has been declined." : undefined;
  // GCash box: invoices that still have a balance, when the business has set up its GCash QR or number.
  const balance = kind === "invoice" ? Math.max(0, props.doc.total - props.doc.paidAmount) : 0;
  const pay = kind === "invoice" && doc.status !== "void" && balance > 0 && (organization.gcashQr || organization.gcashNumber)
    ? <GcashPay balance={balance} reference={doc.number} name={organization.gcashName} number={organization.gcashNumber} qr={organization.gcashQr} />
    : undefined;
  return <Shell organization={organization} kindLabel={type} reference={doc.number} notice={notice} showPayment={kind === "invoice"} pay={pay}>
    <DocumentView stackOnPhone kind={kind} doc={doc} customerName={customer.name} lines={lines} itemName={itemName} actions={buttons}
      afterTotals={kind === "invoice" ? <PaymentHistory payments={props.payments} /> : undefined}>{message}</DocumentView>
  </Shell>;
}

const peso = (cents: number) => (cents / 100).toLocaleString("en-PH", { style: "currency", currency: "PHP" });

// Every payment on the invoice, oldest first, so the customer can match it with their receipts.
function PaymentHistory({ payments }: { payments: { paymentDate: string; method: string; amount: number }[] }) {
  return <section className="grid gap-2">
    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Payment history</h2>
    {payments.length ? <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full border-collapse text-left text-xs">
        <thead className="bg-slate-50 text-slate-500"><tr>
          <th className="px-3 py-2 font-semibold">Date</th><th className="px-3 py-2 font-semibold">Method</th><th className="px-3 py-2 text-right font-semibold">Amount</th>
        </tr></thead>
        <tbody className="divide-y divide-slate-100">{payments.map((payment, index) => <tr key={index}>
          <td className="whitespace-nowrap px-3 py-2">{displayDate(payment.paymentDate)}</td>
          <td className="px-3 py-2">{payment.method || "—"}</td>
          <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums text-emerald-700">{peso(payment.amount)}</td>
        </tr>)}</tbody>
        {payments.length > 1 && <tfoot><tr className="border-t border-slate-200 bg-slate-50 font-bold text-slate-900">
          <td className="px-3 py-2" colSpan={2}>Total paid</td>
          <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{peso(payments.reduce((sum, payment) => sum + payment.amount, 0))}</td>
        </tr></tfoot>}
      </table>
    </div> : <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2 text-xs text-slate-500">No payments yet.</p>}
  </section>;
}

// What the customer sees from a job order link: the order list to check, its size totals and downloads.
export function CustomerJobOrder({ order, customer, organization }: { order: JobOrderRecord; customer: PublicCustomer; organization: PublicOrganization }) {
  const reference = jobOrderReference(order);
  const { buttons, message } = useDownloads("Job Order " + reference, "job-order-" + reference, organization.logoUrl, async (logo) => {
    const { buildJobOrderPdf } = await import("../../lib/job-order-pdf");
    return buildJobOrderPdf(order, organization as AppSnapshot["organization"], customer, logo);
  });
  return <Shell organization={organization} kindLabel="Job order" reference={reference}>
    <div className="grid gap-4 text-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
        <dt className="text-slate-500">Customer</dt><dd className="font-semibold text-slate-900">{customer.name}</dd>
        {order.subject && <><dt className="text-slate-500">Subject</dt><dd className="font-semibold">{order.subject}</dd></>}
        <dt className="text-slate-500">Pickup date</dt><dd>{order.pickupDate ? displayDate(order.pickupDate) : "—"}</dd>
        <dt className="text-slate-500">Status</dt><dd className="font-semibold text-brand">{jobOrderStatusLabel[order.status]}</dd>
        {order.notes && <><dt className="text-slate-500">Notes</dt><dd className="whitespace-pre-wrap">{order.notes}</dd></>}
      </dl>
      <OrderTable sortable columns={order.columns} rows={order.rows} />
      <SizeSummary columns={order.columns} rows={order.rows} />
      <p className="text-xs text-slate-500">Please check every name, number and size. Tell us right away if anything needs changing.</p>
      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">{buttons}</div>
      {message}
    </div>
  </Shell>;
}
