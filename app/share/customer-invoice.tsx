"use client";

/* eslint-disable @next/next/no-img-element */

import { useState } from "react";
import type { AppSnapshot } from "../../lib/invoice-data";
import { unpackDescription } from "../../lib/document-lines";
import { loadDocumentLogo, showPrintablePdf } from "../../lib/document-print";
import { DocumentView } from "../document-view";

type Organization = Pick<AppSnapshot["organization"], "name" | "address" | "phone" | "email" | "tin" | "logoUrl" | "paymentInstructions" | "pdfTemplates">;
type CustomerInfo = { name: string; contactName: string; billingAddress: string; tin: string };

const primary = "inline-flex items-center justify-center rounded-xl bg-linear-110 from-brand-2 to-brand-purple px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-brand/25 disabled:opacity-60";
const secondary = "inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60";

// What the customer sees from their link: the business, the invoice and download buttons. Nothing else.
export function CustomerInvoice({ invoice, lines, payments, itemNames, customer, organization }: {
  invoice: AppSnapshot["invoices"][number];
  lines: AppSnapshot["invoiceItems"];
  payments: { paymentDate: string; method: string; amount: number }[];
  itemNames: Record<string, string>;
  customer: CustomerInfo;
  organization: Organization;
}) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const itemName = (id: string | null) => (id && itemNames[id]) || "";

  async function output(mode: "print" | "pdf" | "png") {
    const popup = mode === "print" ? window.open("", "_blank") : null;
    if (mode === "print" && !popup) {
      setError("Allow pop-ups to open the printable invoice.");
      return;
    }
    if (popup) {
      popup.opener = null;
      popup.document.title = invoice.number;
      popup.document.body.textContent = "Preparing invoice…";
    }
    setWorking(true);
    setError("");
    try {
      const [{ buildDocumentPdf }, logo] = await Promise.all([import("../../lib/document-pdf"), loadDocumentLogo(organization.logoUrl)]);
      const pdf = buildDocumentPdf("Invoice", { ...invoice, date: invoice.invoiceDate, payments },
        organization as AppSnapshot["organization"], customer as unknown as AppSnapshot["customers"][number],
        lines.map(line => ({ ...line, ...unpackDescription(line, itemName(line.itemId)) })), logo);
      const filename = "invoice-" + invoice.number;
      if (popup) showPrintablePdf(popup, pdf.output("blob"), "Invoice " + invoice.number);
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

  return <main className="min-h-screen px-4 py-8 sm:py-12">
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-brand/12 sm:p-6">
        <div className="flex items-center gap-3">
          {organization.logoUrl && <img src={organization.logoUrl} alt="" className="h-12 w-12 rounded-xl object-contain" />}
          <div>
            <p className="text-lg font-bold text-slate-900">{organization.name}</p>
            <p className="text-xs leading-5 text-slate-500">{[organization.address, organization.phone, organization.email].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <div className="sm:text-right">
          <p className="text-xs font-bold uppercase tracking-[0.17em] text-brand">Invoice</p>
          <p className="text-lg font-bold text-slate-900">{invoice.number}</p>
        </div>
      </header>
      {invoice.status === "void" && <p role="status" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">This invoice has been cancelled.</p>}
      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-brand/12 sm:p-6">
        <DocumentView kind="invoice" doc={invoice} customerName={customer.name} lines={lines} itemName={itemName}
          actions={<>
            <button disabled={working} className={primary} onClick={() => void output("pdf")}>Download PDF</button>
            <button disabled={working} className={secondary} onClick={() => void output("png")}>Download PNG</button>
            <button disabled={working} className={secondary} onClick={() => void output("print")}>Print</button>
          </>}>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        </DocumentView>
      </section>
      {organization.paymentInstructions && <section className="rounded-2xl bg-white p-5 text-sm shadow-sm ring-1 ring-brand/12 sm:p-6">
        <h2 className="font-bold text-slate-900">How to pay</h2>
        <p className="mt-2 whitespace-pre-wrap leading-6 text-slate-600">{organization.paymentInstructions}</p>
      </section>}
      <p className="text-center text-xs text-slate-400">Thank you for your business. Questions about this invoice? Contact {organization.name}{organization.phone ? " at " + organization.phone : ""}.</p>
    </div>
  </main>;
}
