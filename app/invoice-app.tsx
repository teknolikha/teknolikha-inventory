"use client";

/* eslint-disable @next/next/no-img-element */

import { ReactNode, useMemo, useState } from "react";
import { signOut } from "next-auth/react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  Download,
  FileText,
  LayoutDashboard,
  Menu,
  Package,
  Pencil,
  Plus,
  Printer,
  ReceiptText,
  Settings,
  Trash2,
  UserPlus,
  Users,
  WalletCards,
  X,
} from "lucide-react";
import type { AppSnapshot } from "../lib/invoice-data";

type View =
  | "dashboard"
  | "customers"
  | "items"
  | "quotes"
  | "invoices"
  | "expenses"
  | "settings";
type Period = "daily" | "weekly" | "monthly" | "yearly";
type ModalState =
  | { kind: "customer"; id?: string }
  | { kind: "item"; id?: string }
  | { kind: "quote"; id?: string }
  | { kind: "invoice"; id?: string }
  | { kind: "payment"; invoiceId: string }
  | { kind: "expense"; id?: string }
  | { kind: "user"; id?: string }
  | null;

type Customer = AppSnapshot["customers"][number];
type Item = AppSnapshot["items"][number];
type Quote = AppSnapshot["quotes"][number];
type Invoice = AppSnapshot["invoices"][number];
type Expense = AppSnapshot["expenses"][number];
type DiscountType = "none" | "percent" | "amount";
type DraftLine = {
  itemId: string;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
};

const inputClass =
  "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10";
const labelClass = "text-xs font-semibold uppercase tracking-[0.08em] text-slate-500";
const secondaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-teal-600/20 transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50";

function money(cents: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2,
  }).format((cents || 0) / 100);
}

function pdfMoney(cents: number) {
  return `PHP ${(Math.max(0, cents || 0) / 100).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function documentTotals(subtotal: number, discountType: string, discountValue: number) {
  const normalizedType: DiscountType =
    discountType === "percent" || discountType === "amount" ? discountType : "none";
  const discountAmount =
    normalizedType === "percent"
      ? Math.round((subtotal * Math.min(10000, Math.max(0, discountValue))) / 10000)
      : normalizedType === "amount"
        ? Math.min(subtotal, Math.max(0, discountValue))
        : 0;
  return { discountType: normalizedType, discountAmount, total: Math.max(0, subtotal - discountAmount) };
}

function discountLabel(discountType: string, discountValue: number) {
  if (discountType === "percent") return `Discount (${(discountValue / 100).toFixed(2).replace(/\.00$/, "")}%)`;
  return "Discount";
}

function shortMoney(cents: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    notation: cents >= 100000 ? "compact" : "standard",
    maximumFractionDigits: cents >= 100000 ? 1 : 0,
  }).format((cents || 0) / 100);
}

function displayDate(value: string) {
  if (!value) return "—";
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return value;
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function dueInThirtyDays() {
  return new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
}

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (character) => {
    const map: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "'": "&#39;",
      '"': "&quot;",
    };
    return map[character];
  });
}

function statusLabel(status: string) {
  return status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function statusTone(status: string) {
  if (["paid", "approved"].includes(status)) return "bg-emerald-50 text-emerald-700 ring-emerald-600/15";
  if (["sent", "partially_paid"].includes(status)) return "bg-sky-50 text-sky-700 ring-sky-600/15";
  if (["overdue", "declined", "void"].includes(status)) return "bg-rose-50 text-rose-700 ring-rose-600/15";
  return "bg-amber-50 text-amber-700 ring-amber-600/15";
}

function StatusPill({ status }: { status: string }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold capitalize ring-1 ring-inset ${statusTone(status)}`}>
      {statusLabel(status)}
    </span>
  );
}

function EmptyState({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
  return (
    <div className="flex min-h-56 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-6 py-10 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-teal-600 shadow-sm">
        <ClipboardList size={21} />
      </div>
      <h3 className="font-semibold text-slate-800">{title}</h3>
      <p className="mt-1 max-w-sm text-sm leading-6 text-slate-500">{detail}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-slate-950/30 p-0 backdrop-blur-[2px] sm:items-center sm:justify-center sm:p-5">
      <button aria-label="Close dialog" className="absolute inset-0 cursor-default" onClick={onClose} />
      <section className="relative max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:max-w-3xl sm:rounded-3xl" role="dialog" aria-modal="true">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white/95 px-5 py-4 backdrop-blur sm:px-7">
          <h2 className="text-lg font-bold tracking-tight text-slate-900">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
            <X size={20} />
          </button>
        </header>
        <div className="p-5 sm:p-7">{children}</div>
      </section>
    </div>
  );
}

function Field({ label, children, optional = false }: { label: string; children: ReactNode; optional?: boolean }) {
  return (
    <label className="block">
      <span className={labelClass}>{label}{optional ? <span className="ml-1 normal-case tracking-normal text-slate-400">optional</span> : null}</span>
      {children}
    </label>
  );
}

function printDocument(
  type: "Quote" | "Invoice",
  document: { number: string; date: string; dueDate?: string; subject: string; terms: string; subtotal: number; discountType: string; discountValue: number; total: number; paidAmount?: number; status: string },
  organization: AppSnapshot["organization"],
  customer: Customer | undefined,
  lines: { description: string; quantity: number; unit: string; unitPrice: number; amount: number }[],
) {
  const popup = window.open("", "_blank");
  if (!popup) {
    window.alert("Your browser blocked the print window. Please allow pop-ups for this site and try again.");
    return;
  }
  const businessAddress = [organization.address, organization.tin ? `TIN: ${organization.tin}` : ""].filter(Boolean).join("<br />");
  const customerAddress = [customer?.name, customer?.contactName, customer?.billingAddress, customer?.tin ? `TIN: ${customer.tin}` : ""].filter((value): value is string => Boolean(value)).map(escapeHtml).join("<br />");
  const lineRows = lines.map((line, index) => `
    <tr>
      <td>${index + 1}</td>
      <td><strong>${escapeHtml(line.description)}</strong><br /><span>${escapeHtml(line.unit)}</span></td>
      <td class="right">${line.quantity}</td>
      <td class="right">${escapeHtml(money(line.unitPrice))}</td>
      <td class="right">${escapeHtml(money(line.amount))}</td>
    </tr>`).join("");
  const totals = documentTotals(document.subtotal, document.discountType, document.discountValue);
  const totalsRows = `<div class="total"><div><span>Subtotal</span><strong>${escapeHtml(money(document.subtotal))}</strong></div>${totals.discountAmount ? `<div><span>${escapeHtml(discountLabel(totals.discountType, document.discountValue))}</span><strong>-${escapeHtml(money(totals.discountAmount))}</strong></div>` : ""}<div class="grand"><span>Total</span><span>${escapeHtml(money(document.total))}</span></div>${typeof document.paidAmount === "number" ? `<div><span>Down payment / payments</span><strong>-${escapeHtml(money(document.paidAmount))}</strong></div><div class="balance"><span>Balance due</span><strong>${escapeHtml(money(Math.max(0, document.total - document.paidAmount)))}</strong></div>` : ""}</div>`;
  popup.document.write(`<!doctype html><html><head><meta charset="utf-8" /><title>${type} ${escapeHtml(document.number)}</title><style>
    *{box-sizing:border-box} body{font-family:Arial,Helvetica,sans-serif;color:#172033;margin:0;padding:46px;line-height:1.45} .sheet{max-width:800px;margin:auto}.top{display:flex;justify-content:space-between;gap:32px;padding-bottom:30px;border-bottom:3px solid #0f766e}.brand{display:flex;gap:14px;align-items:center}.brand img{width:54px;height:42px;object-fit:contain}.brand h1{margin:0;font-size:21px}.brand p,.muted{color:#64748b;margin:3px 0;font-size:12px}.doc{text-align:right}.doc h2{color:#0f766e;letter-spacing:.08em;font-size:23px;margin:0 0 8px}.summary{display:grid;grid-template-columns:1fr 1fr;gap:35px;margin:34px 0}.summary h3{font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:.1em;margin:0 0 8px}.summary p{font-size:13px;margin:0}.meta{font-size:13px;line-height:1.8}.meta b{display:inline-block;width:92px}table{border-collapse:collapse;width:100%;margin-top:12px;font-size:13px}th{background:#f1f5f9;color:#475569;text-align:left;text-transform:uppercase;letter-spacing:.06em;font-size:10px;padding:11px}td{border-bottom:1px solid #e2e8f0;padding:12px 11px;vertical-align:top}td span{font-size:11px;color:#64748b}.right{text-align:right}.total{margin-left:auto;width:300px;margin-top:20px}.total div{display:flex;justify-content:space-between;padding:9px 0;border-bottom:1px solid #e2e8f0;font-size:13px}.total .grand,.total .balance{font-size:18px;font-weight:700;color:#0f766e;border-bottom:0}.terms{margin-top:42px;padding-top:20px;border-top:1px solid #e2e8f0}.terms h3{font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:.1em}.terms p{white-space:pre-line;font-size:12px;color:#475569}@media print{body{padding:20px}@page{size:A4;margin:12mm}}</style></head><body><main class="sheet">
    <div class="top"><div class="brand"><img src="${escapeHtml(new URL(organization.logoUrl || "/teknolikha-logo.svg", window.location.origin).toString())}" /><div><h1>${escapeHtml(organization.name)}</h1><p>${businessAddress}</p></div></div><div class="doc"><h2>${type.toUpperCase()}</h2><div class="meta"><b>No.</b> ${escapeHtml(document.number)}<br/><b>Date</b> ${escapeHtml(displayDate(document.date))}${document.dueDate ? `<br/><b>Due date</b> ${escapeHtml(displayDate(document.dueDate))}` : ""}</div></div></div>
    <div class="summary"><div><h3>Bill to</h3><p>${customerAddress || "—"}</p></div><div><h3>Subject</h3><p>${escapeHtml(document.subject || "—")}</p></div></div>
    <table><thead><tr><th>#</th><th>Description</th><th class="right">Qty</th><th class="right">Rate</th><th class="right">Amount</th></tr></thead><tbody>${lineRows}</tbody></table>
    ${totalsRows}
    <section class="terms"><h3>Terms & conditions</h3><p>${escapeHtml(document.terms || "No additional terms.")}</p>${organization.paymentInstructions ? `<h3>Payment instructions</h3><p>${escapeHtml(organization.paymentInstructions)}</p>` : ""}</section>
  </main><script>window.onload=()=>window.print()</script></body></html>`);
  popup.document.close();
}

async function downloadDocumentPdf(
  type: "Quote" | "Invoice",
  document: { number: string; date: string; dueDate?: string; subject: string; terms: string; subtotal: number; discountType: string; discountValue: number; total: number; paidAmount?: number },
  organization: AppSnapshot["organization"],
  customer: Customer | undefined,
  lines: { description: string; quantity: number; unit: string; unitPrice: number; amount: number }[],
) {
  const [{ jsPDF }, autoTableModule] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const autoTable = autoTableModule.default;
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const totals = documentTotals(document.subtotal, document.discountType, document.discountValue);
  const customerLines = [customer?.name, customer?.contactName, customer?.billingAddress, customer?.tin ? `TIN: ${customer.tin}` : ""].filter(Boolean) as string[];

  pdf.setFillColor(15, 118, 110);
  pdf.rect(0, 0, pageWidth, 38, "F");
  pdf.setTextColor(255, 255, 255);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(17);
  pdf.text(organization.name || "Teknolikha", 15, 17);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  const organizationText = [organization.address, organization.tin ? `TIN: ${organization.tin}` : "", organization.email, organization.phone].filter(Boolean).join("  |  ");
  pdf.text(pdf.splitTextToSize(organizationText, pageWidth - 105), 15, 24);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  pdf.text(type.toUpperCase(), pageWidth - 15, 17, { align: "right" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.text(document.number, pageWidth - 15, 24, { align: "right" });
  pdf.setTextColor(23, 32, 51);

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9);
  pdf.text("BILL TO", 15, 51);
  pdf.text("DOCUMENT DETAILS", 112, 51);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.text(pdf.splitTextToSize(customerLines.join("\n") || "—", 80), 15, 57);
  const details = [`Date: ${displayDate(document.date)}`, ...(document.dueDate ? [`Due date: ${displayDate(document.dueDate)}`] : []), `Subject: ${document.subject || "—"}`];
  pdf.text(pdf.splitTextToSize(details.join("\n"), 80), 112, 57);

  autoTable(pdf, {
    startY: 82,
    head: [["#", "Description", "Qty", "Unit", "Rate", "Amount"]],
    body: lines.map((line, index) => [
      String(index + 1),
      `${line.description}${line.unit ? `\n${line.unit}` : ""}`,
      String(line.quantity),
      line.unit,
      pdfMoney(line.unitPrice),
      pdfMoney(line.amount),
    ]),
    theme: "grid",
    headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: "bold", fontSize: 8 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    columnStyles: { 0: { halign: "center", cellWidth: 9 }, 2: { halign: "right", cellWidth: 15 }, 3: { cellWidth: 18 }, 4: { halign: "right", cellWidth: 28 }, 5: { halign: "right", cellWidth: 29 } },
    margin: { left: 15, right: 15 },
  });

  let y = (pdf as typeof pdf & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 100;
  const totalsRows = [
    ["Subtotal", pdfMoney(document.subtotal)],
    ...(totals.discountAmount ? [[discountLabel(totals.discountType, document.discountValue), `-${pdfMoney(totals.discountAmount)}`]] : []),
    ["Total", pdfMoney(document.total)],
    ...(typeof document.paidAmount === "number" ? [["Down payment / payments", `-${pdfMoney(document.paidAmount)}`], ["Balance due", pdfMoney(Math.max(0, document.total - document.paidAmount))]] : []),
  ];
  y += 11;
  autoTable(pdf, {
    startY: y,
    body: totalsRows,
    theme: "plain",
    tableWidth: 78,
    margin: { left: pageWidth - 93 },
    styles: { fontSize: 9, cellPadding: 2 },
    columnStyles: { 0: { fontStyle: "bold" }, 1: { halign: "right" } },
    didParseCell: (hook) => {
      if (hook.row.index === 2 || hook.row.index === totalsRows.length - 1) {
        hook.cell.styles.fontStyle = "bold";
        hook.cell.styles.textColor = [15, 118, 110];
      }
    },
  });

  y = (pdf as typeof pdf & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;
  const terms = document.terms || "No additional terms.";
  if (y > 235) {
    pdf.addPage();
    y = 22;
  }
  pdf.setDrawColor(203, 213, 225);
  pdf.line(15, y + 10, pageWidth - 15, y + 10);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9);
  pdf.text("TERMS & CONDITIONS", 15, y + 18);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  pdf.text(pdf.splitTextToSize(terms, pageWidth - 30), 15, y + 24);
  if (organization.paymentInstructions) {
    const paymentY = y + 32 + pdf.splitTextToSize(terms, pageWidth - 30).length * 4;
    pdf.setFont("helvetica", "bold");
    pdf.text("PAYMENT INSTRUCTIONS", 15, paymentY);
    pdf.setFont("helvetica", "normal");
    pdf.text(pdf.splitTextToSize(organization.paymentInstructions, pageWidth - 30), 15, paymentY + 6);
  }
  pdf.save(`${type.toLowerCase()}-${document.number}.pdf`);
}

export default function InvoiceApp({ initialData }: { initialData: AppSnapshot }) {
  const [data, setData] = useState(initialData);
  const [view, setView] = useState<View>("dashboard");
  const [period, setPeriod] = useState<Period>("monthly");
  const [modal, setModal] = useState<ModalState>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = data.member.role === "admin";

  const customerById = useMemo(() => new Map(data.customers.map((entry) => [entry.id, entry])), [data.customers]);
  const categoryById = useMemo(() => new Map(data.expenseCategories.map((entry) => [entry.id, entry])), [data.expenseCategories]);
  const quoteItemsByQuote = useMemo(() => groupBy(data.quoteItems, "quoteId"), [data.quoteItems]);
  const invoiceItemsByInvoice = useMemo(() => groupBy(data.invoiceItems, "invoiceId"), [data.invoiceItems]);

  async function mutate(action: string, payload: Record<string, unknown>, success = "Saved") {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/app", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, data: payload }),
      });
      const result = (await response.json()) as { snapshot?: AppSnapshot; error?: string };
      if (!response.ok || !result.snapshot) throw new Error(result.error || "Unable to save this change.");
      setData(result.snapshot);
      setModal(null);
      setNotice(success);
      window.setTimeout(() => setNotice(null), 3200);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save this change.");
    } finally {
      setBusy(false);
    }
  }

  function chooseView(next: View) {
    setView(next);
    setMobileOpen(false);
    setError(null);
  }

  function printQuote(quote: Quote) {
    printDocument(
      "Quote",
      { number: quote.number, date: quote.quoteDate, subject: quote.subject, terms: quote.terms, subtotal: quote.subtotal, discountType: quote.discountType, discountValue: quote.discountValue, total: quote.total, status: quote.status },
      data.organization,
      customerById.get(quote.customerId),
      quoteItemsByQuote.get(quote.id) || [],
    );
  }

  function printInvoice(invoice: Invoice) {
    printDocument(
      "Invoice",
      { number: invoice.number, date: invoice.invoiceDate, dueDate: invoice.dueDate, subject: invoice.subject, terms: invoice.terms, subtotal: invoice.subtotal, discountType: invoice.discountType, discountValue: invoice.discountValue, total: invoice.total, paidAmount: invoice.paidAmount, status: invoice.status },
      data.organization,
      customerById.get(invoice.customerId),
      invoiceItemsByInvoice.get(invoice.id) || [],
    );
  }

  async function downloadQuote(quote: Quote) {
    try {
      await downloadDocumentPdf("Quote", { number: quote.number, date: quote.quoteDate, subject: quote.subject, terms: quote.terms, subtotal: quote.subtotal, discountType: quote.discountType, discountValue: quote.discountValue, total: quote.total }, data.organization, customerById.get(quote.customerId), quoteItemsByQuote.get(quote.id) || []);
      setNotice("Quote PDF downloaded");
    } catch {
      setError("Unable to create the quote PDF. Please try again.");
    }
  }

  async function downloadInvoice(invoice: Invoice) {
    try {
      await downloadDocumentPdf("Invoice", { number: invoice.number, date: invoice.invoiceDate, dueDate: invoice.dueDate, subject: invoice.subject, terms: invoice.terms, subtotal: invoice.subtotal, discountType: invoice.discountType, discountValue: invoice.discountValue, total: invoice.total, paidAmount: invoice.paidAmount }, data.organization, customerById.get(invoice.customerId), invoiceItemsByInvoice.get(invoice.id) || []);
      setNotice("Invoice PDF downloaded");
    } catch {
      setError("Unable to create the invoice PDF. Please try again.");
    }
  }

  const nav: { value: View; label: string; icon: typeof LayoutDashboard; admin?: boolean }[] = [
    { value: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { value: "customers", label: "Customers", icon: Users },
    { value: "items", label: "Items", icon: Package },
    { value: "quotes", label: "Quotes", icon: FileText },
    { value: "invoices", label: "Invoices", icon: ReceiptText },
    { value: "expenses", label: "Expenses", icon: WalletCards, admin: true },
    { value: "settings", label: "Settings", icon: Settings, admin: true },
  ];

  const pageTitle: Record<View, { eyebrow: string; title: string; description: string }> = {
    dashboard: { eyebrow: "Business overview", title: "Dashboard", description: "See what is moving across Teknolikha." },
    customers: { eyebrow: "Directory", title: "Customers", description: "Keep customer and company details ready for every document." },
    items: { eyebrow: "Catalog", title: "Items & services", description: "Build clean, reusable line items for quotes and invoices." },
    quotes: { eyebrow: "Sales pipeline", title: "Quotes", description: "Create a quote, mark it approved, then turn it into an invoice." },
    invoices: { eyebrow: "Accounts receivable", title: "Invoices", description: "Track every invoice and the payments received against it." },
    expenses: { eyebrow: "Money out", title: "Expenses", description: "Record operational costs and manage expense categories." },
    settings: { eyebrow: "Workspace", title: "Settings", description: "Manage your organization profile and team access." },
  };
  const activeTitle = pageTitle[view];

  return (
    <div className="min-h-screen bg-[#f6f8fa] text-slate-900">
      {mobileOpen ? <button className="fixed inset-0 z-30 bg-slate-950/25 lg:hidden" aria-label="Close navigation" onClick={() => setMobileOpen(false)} /> : null}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-[272px] flex-col bg-[#102b31] px-4 py-5 text-slate-200 transition-transform lg:translate-x-0 ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex items-center gap-3 px-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white shadow-lg shadow-black/10">
            <img src="/teknolikha-logo.svg" alt="Teknolikha" className="h-7 w-8 object-contain" />
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.17em] text-teal-300">Teknolikha</p>
            <p className="mt-0.5 text-sm font-semibold text-white">Invoice Center</p>
          </div>
          <button onClick={() => setMobileOpen(false)} className="ml-auto p-2 text-slate-400 lg:hidden" aria-label="Close navigation"><X size={18} /></button>
        </div>
        <nav className="mt-9 space-y-1" aria-label="Main navigation">
          {nav.filter((entry) => !entry.admin || isAdmin).map((entry) => {
            const Icon = entry.icon;
            const selected = view === entry.value;
            return <button key={entry.value} onClick={() => chooseView(entry.value)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium transition ${selected ? "bg-teal-500 text-white shadow-lg shadow-teal-950/20" : "text-slate-300 hover:bg-white/8 hover:text-white"}`}>
              <Icon size={18} strokeWidth={selected ? 2.4 : 1.9} />
              {entry.label}
            </button>;
          })}
        </nav>
        <div className="mt-auto rounded-2xl border border-white/10 bg-white/5 p-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-teal-400 text-xs font-black text-teal-950">{data.member.name.slice(0, 1).toUpperCase()}</div>
            <div className="min-w-0"><p className="truncate text-sm font-semibold text-white">{data.member.name}</p><p className="text-xs capitalize text-slate-400">{data.member.role}</p></div>
          </div>
          <button onClick={() => void signOut({ redirectTo: "/login" })} className="mt-3 flex items-center gap-2 px-1 text-xs font-medium text-slate-400 transition hover:text-white">Sign out <ArrowRight size={13} /></button>
        </div>
      </aside>

      <main className="min-h-screen lg:pl-[272px]">
        <header className="sticky top-0 z-20 flex h-[74px] items-center justify-between border-b border-slate-200/80 bg-[#f6f8fa]/92 px-4 backdrop-blur-xl sm:px-7 lg:px-9">
          <div className="flex items-center gap-3"><button onClick={() => setMobileOpen(true)} className="rounded-xl p-2 text-slate-600 hover:bg-white lg:hidden" aria-label="Open navigation"><Menu size={22} /></button><div><p className="hidden text-xs font-semibold text-slate-400 sm:block">{data.organization.name}</p><p className="text-sm font-bold text-slate-800 sm:hidden">{activeTitle.title.replace("Good day, ", "")}</p></div></div>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full bg-white px-3 py-2 text-xs font-semibold text-slate-500 shadow-sm ring-1 ring-slate-200 sm:flex"><CalendarDays size={14} className="text-teal-600" /> Philippine peso</span>
            {view === "customers" ? <button onClick={() => setModal({ kind: "customer" })} className={primaryButton}><Plus size={17} /> <span className="hidden sm:inline">New</span> customer</button> : null}
            {view === "items" ? <button onClick={() => setModal({ kind: "item" })} className={primaryButton}><Plus size={17} /> <span className="hidden sm:inline">New</span> item</button> : null}
            {view === "quotes" ? <button onClick={() => setModal({ kind: "quote" })} className={primaryButton}><Plus size={17} /> <span className="hidden sm:inline">New</span> quote</button> : null}
            {view === "invoices" ? <button onClick={() => setModal({ kind: "invoice" })} className={primaryButton}><Plus size={17} /> <span className="hidden sm:inline">New</span> invoice</button> : null}
            {view === "expenses" ? <button onClick={() => setModal({ kind: "expense" })} className={primaryButton}><Plus size={17} /> <span className="hidden sm:inline">New</span> expense</button> : null}
          </div>
        </header>

        <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-7 sm:py-8 lg:px-9">
          {notice ? <div className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"><Check size={17} />{notice}</div> : null}
          {error ? <div className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"><span>{error}</span><button onClick={() => setError(null)} aria-label="Dismiss"><X size={16} /></button></div> : null}
          {view !== "dashboard" ? <div className="mb-7"><p className="text-xs font-bold uppercase tracking-[0.13em] text-teal-600">{activeTitle.eyebrow}</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{activeTitle.title}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">{activeTitle.description}</p></div> : null}
          {view === "dashboard" ? <Dashboard data={data} period={period} setPeriod={setPeriod} setView={chooseView} /> : null}
          {view === "customers" ? <CustomersView customers={data.customers} onAdd={() => setModal({ kind: "customer" })} onEdit={(id) => setModal({ kind: "customer", id })} onDelete={(id) => mutate("deleteCustomer", { id }, "Customer deleted")} /> : null}
          {view === "items" ? <ItemsView items={data.items} onAdd={() => setModal({ kind: "item" })} onEdit={(id) => setModal({ kind: "item", id })} onDelete={(id) => mutate("deleteItem", { id }, "Item deleted")} /> : null}
          {view === "quotes" ? <QuotesView quotes={data.quotes} customers={customerById} onAdd={() => setModal({ kind: "quote" })} onEdit={(id) => setModal({ kind: "quote", id })} onDelete={(id) => mutate("deleteQuote", { id }, "Quote deleted")} onApprove={(id) => mutate("saveQuote", quotePayload(data, id, "approved"), "Quote approved")} onConvert={(id) => mutate("convertQuote", { id }, "Quote converted into a draft invoice")} onPrint={(id) => { const q = data.quotes.find((entry) => entry.id === id); if (q) printQuote(q); }} onDownload={(id) => { const q = data.quotes.find((entry) => entry.id === id); if (q) downloadQuote(q); }} /> : null}
          {view === "invoices" ? <InvoicesView invoices={data.invoices} customers={customerById} onAdd={() => setModal({ kind: "invoice" })} onEdit={(id) => setModal({ kind: "invoice", id })} onDelete={(id) => mutate("deleteInvoice", { id }, "Draft invoice deleted")} onVoid={(id) => mutate("voidInvoice", { id }, "Invoice voided")} onPayment={(id) => setModal({ kind: "payment", invoiceId: id })} onPrint={(id) => { const invoice = data.invoices.find((entry) => entry.id === id); if (invoice) printInvoice(invoice); }} onDownload={(id) => { const invoice = data.invoices.find((entry) => entry.id === id); if (invoice) downloadInvoice(invoice); }} /> : null}
          {view === "expenses" && isAdmin ? <ExpensesView expenses={data.expenses} categories={categoryById} onAdd={() => setModal({ kind: "expense" })} onEdit={(id) => setModal({ kind: "expense", id })} onDelete={(id) => mutate("deleteExpense", { id }, "Expense deleted")} /> : null}
          {view === "settings" && isAdmin ? <SettingsView data={data} busy={busy} onSaveOrganization={(payload) => mutate("saveOrganization", payload, "Organization profile updated")} onSaveCategory={(payload) => mutate("saveExpenseCategory", payload, "Expense category saved")} onDeleteCategory={(id) => mutate("deleteExpenseCategory", { id }, "Expense category deleted")} onUser={() => setModal({ kind: "user" })} onUpdateUser={(id) => setModal({ kind: "user", id })} /> : null}
        </div>
      </main>

      {modal?.kind === "customer" ? <Modal title={modal.id ? "Edit customer" : "New customer"} onClose={() => setModal(null)}><CustomerForm customer={data.customers.find((entry) => entry.id === modal.id)} busy={busy} onSave={(payload) => mutate("saveCustomer", payload, modal.id ? "Customer updated" : "Customer created")} /></Modal> : null}
      {modal?.kind === "item" ? <Modal title={modal.id ? "Edit item" : "New item"} onClose={() => setModal(null)}><ItemForm item={data.items.find((entry) => entry.id === modal.id)} busy={busy} onSave={(payload) => mutate("saveItem", payload, modal.id ? "Item updated" : "Item created")} /></Modal> : null}
      {modal?.kind === "quote" ? <Modal title={modal.id ? "Edit quote" : "New quote"} onClose={() => setModal(null)}><DocumentForm key={`quote-${modal.id || "new"}`} kind="quote" document={data.quotes.find((entry) => entry.id === modal.id)} data={data} sourceLines={modal.id ? quoteItemsByQuote.get(modal.id) || [] : []} busy={busy} onSave={(payload) => mutate("saveQuote", payload, modal.id ? "Quote updated" : "Quote created")} /></Modal> : null}
      {modal?.kind === "invoice" ? <Modal title={modal.id ? "Edit invoice" : "New invoice"} onClose={() => setModal(null)}><DocumentForm key={`invoice-${modal.id || "new"}`} kind="invoice" document={data.invoices.find((entry) => entry.id === modal.id)} data={data} sourceLines={modal.id ? invoiceItemsByInvoice.get(modal.id) || [] : []} busy={busy} onSave={(payload) => mutate("saveInvoice", payload, modal.id ? "Invoice updated" : "Invoice created")} /></Modal> : null}
      {modal?.kind === "payment" ? <Modal title="Record payment" onClose={() => setModal(null)}><PaymentForm invoice={data.invoices.find((entry) => entry.id === modal.invoiceId)!} customer={customerById.get(data.invoices.find((entry) => entry.id === modal.invoiceId)?.customerId || "")} busy={busy} onSave={(payload) => mutate("recordPayment", payload, "Payment recorded")} /></Modal> : null}
      {modal?.kind === "expense" ? <Modal title={modal.id ? "Edit expense" : "New expense"} onClose={() => setModal(null)}><ExpenseForm expense={data.expenses.find((entry) => entry.id === modal.id)} categories={data.expenseCategories} busy={busy} onSave={(payload) => mutate("saveExpense", payload, modal.id ? "Expense updated" : "Expense recorded")} /></Modal> : null}
      {modal?.kind === "user" ? <Modal title={modal.id ? "Edit user" : "Add team member"} onClose={() => setModal(null)}><UserForm user={data.users.find((entry) => entry.id === modal.id)} busy={busy} onSave={(payload) => mutate("saveUser", payload, modal.id ? "User updated" : "Team member added")} /></Modal> : null}
    </div>
  );
}

function groupBy<T, K extends keyof T>(items: T[], property: K) {
  const grouped = new Map<string, T[]>();
  for (const item of items) {
    const key = String(item[property]);
    grouped.set(key, [...(grouped.get(key) || []), item]);
  }
  return grouped;
}

function Dashboard({ data, period, setPeriod, setView }: { data: AppSnapshot; period: Period; setPeriod: (period: Period) => void; setView: (view: View) => void }) {
  const now = new Date();
  const rangeStart = new Date(now);
  if (period === "daily") rangeStart.setHours(0, 0, 0, 0);
  if (period === "weekly") rangeStart.setDate(now.getDate() - 6);
  if (period === "monthly") rangeStart.setMonth(now.getMonth() - 1);
  if (period === "yearly") rangeStart.setFullYear(now.getFullYear() - 1);
  const included = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00`) >= rangeStart;
  const sales = data.invoices.filter((invoice) => invoice.status !== "void" && included(invoice.invoiceDate)).reduce((sum, invoice) => sum + invoice.total, 0);
  const receipts = data.payments.filter((payment) => included(payment.paymentDate)).reduce((sum, payment) => sum + payment.amount, 0);
  const expenses = data.expenses.filter((expense) => included(expense.expenseDate)).reduce((sum, expense) => sum + expense.amount, 0);
  const cards = [
    { label: "Sales", value: sales, note: "Issued invoices", color: "text-teal-700 bg-teal-50", icon: CircleDollarSign },
    { label: "Receipts", value: receipts, note: "Payments received", color: "text-sky-700 bg-sky-50", icon: ReceiptText },
    { label: "Expenses", value: expenses, note: "Money out", color: "text-rose-700 bg-rose-50", icon: WalletCards },
  ];
  const months = Array.from({ length: 6 }, (_, offset) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 5 + offset, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    return { key, label: new Intl.DateTimeFormat("en", { month: "short" }).format(date) };
  });
  const bars = months.map((month) => ({
    ...month,
    sales: data.invoices.filter((entry) => entry.status !== "void" && entry.invoiceDate.startsWith(month.key)).reduce((sum, entry) => sum + entry.total, 0),
    receipts: data.payments.filter((entry) => entry.paymentDate.startsWith(month.key)).reduce((sum, entry) => sum + entry.amount, 0),
    expenses: data.expenses.filter((entry) => entry.expenseDate.startsWith(month.key)).reduce((sum, entry) => sum + entry.amount, 0),
  }));
  const graphMax = Math.max(1, ...bars.flatMap((entry) => [entry.sales, entry.receipts, entry.expenses]));
  const outstanding = data.invoices.filter((entry) => !["paid", "void"].includes(entry.status)).reduce((sum, entry) => sum + Math.max(0, entry.total - entry.paidAmount), 0);
  const pendingQuotes = data.quotes.filter((entry) => ["draft", "sent"].includes(entry.status)).length;
  const recentInvoices = data.invoices.slice(0, 5);
  return <>
    <section className="mb-7 flex flex-col justify-between gap-5 xl:flex-row xl:items-end">
      <div><p className="text-xs font-bold uppercase tracking-[0.13em] text-teal-600">Business overview</p><h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">Good day, {data.member.name.split(" ")[0]}.</h1><p className="mt-2 text-sm text-slate-500">Here is how money is moving through Teknolikha.</p></div>
      <div className="inline-flex self-start rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200 xl:self-auto">{(["daily", "weekly", "monthly", "yearly"] as Period[]).map((option) => <button key={option} onClick={() => setPeriod(option)} className={`rounded-lg px-3 py-2 text-xs font-bold capitalize transition ${period === option ? "bg-teal-600 text-white shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>{option}</button>)}</div>
    </section>
    <section className="grid gap-4 md:grid-cols-3">{cards.map((card) => { const Icon = card.icon; return <article key={card.label} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70"><div className="flex items-start justify-between"><div><p className="text-sm font-semibold text-slate-500">{card.label}</p><p className="mt-3 text-2xl font-bold tracking-tight text-slate-900">{shortMoney(card.value)}</p><p className="mt-2 text-xs text-slate-400">{card.note} · {period}</p></div><div className={`rounded-xl p-2.5 ${card.color}`}><Icon size={20} /></div></div></article>; })}</section>
    <section className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_310px]">
      <article className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-bold text-slate-900">Monthly cash flow</h2><p className="mt-1 text-sm text-slate-500">Sales, receipts, and expenses by month.</p></div><div className="flex gap-3 text-[11px] font-semibold text-slate-500"><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-teal-500" />Sales</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-sky-500" />Receipts</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-rose-400" />Expenses</span></div></div>
        <div className="mt-7 flex h-56 items-end justify-between gap-2 border-b border-slate-100 pb-7 sm:gap-5">{bars.map((entry) => <div key={entry.key} className="group flex h-full min-w-0 flex-1 items-end justify-center gap-1.5"><div title={`Sales: ${money(entry.sales)}`} className="w-1/3 max-w-5 rounded-t-md bg-teal-500 transition group-hover:bg-teal-600" style={{ height: `${Math.max(entry.sales ? 7 : 2, (entry.sales / graphMax) * 100)}%` }} /><div title={`Receipts: ${money(entry.receipts)}`} className="w-1/3 max-w-5 rounded-t-md bg-sky-500 transition group-hover:bg-sky-600" style={{ height: `${Math.max(entry.receipts ? 7 : 2, (entry.receipts / graphMax) * 100)}%` }} /><div title={`Expenses: ${money(entry.expenses)}`} className="w-1/3 max-w-5 rounded-t-md bg-rose-400 transition group-hover:bg-rose-500" style={{ height: `${Math.max(entry.expenses ? 7 : 2, (entry.expenses / graphMax) * 100)}%` }} /></div>)}</div>
        <div className="mt-2 flex justify-between px-1 text-xs font-medium text-slate-400">{bars.map((entry) => <span key={entry.key}>{entry.label}</span>)}</div>
      </article>
      <article className="rounded-2xl bg-[#163e43] p-5 text-white shadow-sm sm:p-6"><div className="flex h-full flex-col"><div className="flex items-start justify-between"><div><p className="text-sm font-semibold text-teal-100">Receivables</p><p className="mt-2 text-3xl font-bold tracking-tight">{shortMoney(outstanding)}</p></div><div className="rounded-xl bg-white/10 p-2.5 text-teal-200"><WalletCards size={20} /></div></div><p className="mt-4 text-sm leading-6 text-slate-300">Across {data.invoices.filter((entry) => !["paid", "void"].includes(entry.status)).length} open invoice{data.invoices.filter((entry) => !["paid", "void"].includes(entry.status)).length === 1 ? "" : "s"}.</p><button onClick={() => setView("invoices")} className="mt-auto flex items-center gap-2 pt-7 text-sm font-bold text-teal-200 transition hover:text-white">Review invoices <ChevronRight size={16} /></button></div></article>
    </section>
    <section className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_310px]">
      <article className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70"><div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6"><div><h2 className="font-bold text-slate-900">Recent invoices</h2><p className="mt-0.5 text-sm text-slate-500">Latest document activity.</p></div><button onClick={() => setView("invoices")} className="text-sm font-bold text-teal-700 hover:text-teal-800">View all</button></div>{recentInvoices.length ? <div className="divide-y divide-slate-100">{recentInvoices.map((invoice) => <div key={invoice.id} className="flex items-center gap-3 px-5 py-4 sm:px-6"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500"><ReceiptText size={17} /></div><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-slate-800">{customerName(data.customers, invoice.customerId)}</p><p className="mt-0.5 text-xs text-slate-400">{invoice.number} · {displayDate(invoice.invoiceDate)}</p></div><div className="hidden text-right sm:block"><p className="text-sm font-bold text-slate-800">{money(invoice.total)}</p><div className="mt-1"><StatusPill status={invoice.status} /></div></div></div>)}</div> : <div className="p-6"><EmptyState title="No invoices yet" detail="Start with a quote or create your first invoice directly." action={<button onClick={() => setView("invoices")} className={secondaryButton}>Go to invoices <ArrowRight size={15} /></button>} /></div>}</article>
      <article className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70 sm:p-6"><p className="text-sm font-semibold text-slate-500">Needs attention</p><div className="mt-5 space-y-3"><button onClick={() => setView("quotes")} className="flex w-full items-center justify-between rounded-xl bg-amber-50 p-3 text-left transition hover:bg-amber-100"><span><strong className="block text-sm text-amber-900">{pendingQuotes} pending quote{pendingQuotes === 1 ? "" : "s"}</strong><span className="mt-0.5 block text-xs text-amber-700">Awaiting approval or action</span></span><ChevronRight size={17} className="text-amber-700" /></button><button onClick={() => setView("invoices")} className="flex w-full items-center justify-between rounded-xl bg-slate-50 p-3 text-left transition hover:bg-slate-100"><span><strong className="block text-sm text-slate-800">{data.invoices.filter((entry) => entry.status === "overdue").length} overdue invoice{data.invoices.filter((entry) => entry.status === "overdue").length === 1 ? "" : "s"}</strong><span className="mt-0.5 block text-xs text-slate-500">Review balances and follow up</span></span><ChevronRight size={17} className="text-slate-500" /></button></div></article>
    </section>
  </>;
}

function CustomersView({ customers, onAdd, onEdit, onDelete }: { customers: Customer[]; onAdd: () => void; onEdit: (id: string) => void; onDelete: (id: string) => void }) {
  if (!customers.length) return <EmptyState title="Build your customer list" detail="Add a customer or company before creating your first quote." action={<button onClick={onAdd} className={primaryButton}><Plus size={16} /> New customer</button>} />;
  return <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70"><div className="overflow-x-auto"><table className="min-w-full text-left"><thead className="border-b border-slate-100 bg-slate-50/70"><tr>{["Customer", "Contact", "Terms", "Status", ""].map((heading) => <th key={heading} className="px-5 py-3.5 text-[11px] font-bold uppercase tracking-[0.1em] text-slate-400 sm:px-6">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{customers.map((customer) => <tr key={customer.id} className="transition hover:bg-slate-50/60"><td className="px-5 py-4 sm:px-6"><p className="font-bold text-slate-800">{customer.name}</p><p className="mt-1 text-xs text-slate-400">{customer.tin ? `TIN: ${customer.tin}` : customer.billingAddress || "No billing address"}</p></td><td className="px-5 py-4 text-sm text-slate-600"><p>{customer.contactName || "—"}</p><p className="mt-1 text-xs text-slate-400">{customer.email || customer.phone || "—"}</p></td><td className="px-5 py-4 text-sm text-slate-600">{customer.paymentTerms}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${customer.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{customer.isActive ? "Active" : "Archived"}</span></td><td className="px-5 py-4 sm:px-6"><div className="flex justify-end gap-1"><button onClick={() => onEdit(customer.id)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-teal-700" aria-label={`Edit ${customer.name}`}><Pencil size={16} /></button><button onClick={() => { if (window.confirm(`Delete ${customer.name}?`)) onDelete(customer.id); }} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-700" aria-label={`Delete ${customer.name}`}><Trash2 size={16} /></button></div></td></tr>)}</tbody></table></div></div>;
}

function ItemsView({ items, onAdd, onEdit, onDelete }: { items: Item[]; onAdd: () => void; onEdit: (id: string) => void; onDelete: (id: string) => void }) {
  if (!items.length) return <EmptyState title="Add your first item" detail="Items and services make quotes and invoices much faster to prepare." action={<button onClick={onAdd} className={primaryButton}><Plus size={16} /> New item</button>} />;
  return <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70"><div className="overflow-x-auto"><table className="min-w-full text-left"><thead className="border-b border-slate-100 bg-slate-50/70"><tr>{["Item", "Unit", "Selling price", "Status", ""].map((heading) => <th key={heading} className="px-5 py-3.5 text-[11px] font-bold uppercase tracking-[0.1em] text-slate-400 sm:px-6">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{items.map((item) => <tr key={item.id} className="transition hover:bg-slate-50/60"><td className="px-5 py-4 sm:px-6"><p className="font-bold text-slate-800">{item.name}</p><p className="mt-1 text-xs text-slate-400">{item.sku ? `${item.sku} · ` : ""}{item.description || "No description"}</p></td><td className="px-5 py-4 text-sm text-slate-600">{item.unit}</td><td className="px-5 py-4 text-sm font-bold text-slate-800">{money(item.sellingPrice)}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${item.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{item.isActive ? "Active" : "Archived"}</span></td><td className="px-5 py-4 sm:px-6"><div className="flex justify-end gap-1"><button onClick={() => onEdit(item.id)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-teal-700" aria-label={`Edit ${item.name}`}><Pencil size={16} /></button><button onClick={() => { if (window.confirm(`Delete ${item.name}?`)) onDelete(item.id); }} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-700" aria-label={`Delete ${item.name}`}><Trash2 size={16} /></button></div></td></tr>)}</tbody></table></div></div>;
}

/* eslint-disable @typescript-eslint/no-unused-vars */
function LegacyQuotesView({ quotes, customers, onAdd, onEdit, onDelete, onApprove, onConvert, onPrint }: { quotes: Quote[]; customers: Map<string, Customer>; onAdd: () => void; onEdit: (id: string) => void; onDelete: (id: string) => void; onApprove: (id: string) => void; onConvert: (id: string) => void; onPrint: (id: string) => void }) {
  if (!quotes.length) return <EmptyState title="No quotes yet" detail="Quotes can be marked approved by your team, then converted into an invoice." action={<button onClick={onAdd} className={primaryButton}><Plus size={16} /> New quote</button>} />;
  return <div className="space-y-3">{quotes.map((quote) => <article key={quote.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 transition hover:ring-slate-300 sm:flex sm:items-center sm:gap-5 sm:p-5"><div className="flex min-w-0 flex-1 items-start gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700"><FileText size={19} /></div><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-bold text-slate-800">{customers.get(quote.customerId)?.name || "Deleted customer"}</p><StatusPill status={quote.status} /></div><p className="mt-1 truncate text-sm text-slate-500">{quote.number} · {quote.subject || "No subject"}</p></div></div><div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-0 sm:justify-end"><div className="mr-2 text-left sm:text-right"><p className="font-bold text-slate-800">{money(quote.total)}</p><p className="mt-0.5 text-xs text-slate-400">{displayDate(quote.quoteDate)}</p></div><button onClick={() => onPrint(quote.id)} className={secondaryButton} title="Print or save PDF"><Printer size={16} /><span className="hidden md:inline">Print</span></button>{quote.status !== "approved" && !quote.convertedInvoiceId ? <button onClick={() => onApprove(quote.id)} className={secondaryButton}><Check size={16} /><span className="hidden md:inline">Approve</span></button> : null}{quote.status === "approved" && !quote.convertedInvoiceId ? <button onClick={() => onConvert(quote.id)} className={primaryButton}>Convert <ArrowRight size={16} /></button> : null}{quote.convertedInvoiceId ? <span className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-500">Converted</span> : null}{!quote.convertedInvoiceId ? <button onClick={() => onEdit(quote.id)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-teal-700" aria-label="Edit quote"><Pencil size={16} /></button> : null}{!quote.convertedInvoiceId ? <button onClick={() => { if (window.confirm(`Delete ${quote.number}?`)) onDelete(quote.id); }} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-700" aria-label="Delete quote"><Trash2 size={16} /></button> : null}</div></article>)}</div>;
}

function LegacyInvoicesView({ invoices, customers, onAdd, onEdit, onDelete, onVoid, onPayment, onPrint }: { invoices: Invoice[]; customers: Map<string, Customer>; onAdd: () => void; onEdit: (id: string) => void; onDelete: (id: string) => void; onVoid: (id: string) => void; onPayment: (id: string) => void; onPrint: (id: string) => void }) {
  if (!invoices.length) return <EmptyState title="No invoices yet" detail="Create your first invoice directly, or turn an approved quote into one." action={<button onClick={onAdd} className={primaryButton}><Plus size={16} /> New invoice</button>} />;
  return <div className="space-y-3">{invoices.map((invoice) => { const balance = Math.max(0, invoice.total - invoice.paidAmount); return <article key={invoice.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 transition hover:ring-slate-300 sm:flex sm:items-center sm:gap-5 sm:p-5"><div className="flex min-w-0 flex-1 items-start gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700"><ReceiptText size={19} /></div><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-bold text-slate-800">{customers.get(invoice.customerId)?.name || "Deleted customer"}</p><StatusPill status={invoice.status} /></div><p className="mt-1 truncate text-sm text-slate-500">{invoice.number} · {invoice.subject || "No subject"}</p></div></div><div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-0 sm:justify-end"><div className="mr-2 text-left sm:text-right"><p className="font-bold text-slate-800">{money(balance)}</p><p className="mt-0.5 text-xs text-slate-400">Balance · due {displayDate(invoice.dueDate)}</p></div><button onClick={() => onPrint(invoice.id)} className={secondaryButton} title="Print or save PDF"><Printer size={16} /><span className="hidden md:inline">Print</span></button>{!["paid", "void"].includes(invoice.status) ? <button onClick={() => onPayment(invoice.id)} className={secondaryButton}>Payment</button> : null}{invoice.status !== "void" ? <button onClick={() => onEdit(invoice.id)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-teal-700" aria-label="Edit invoice"><Pencil size={16} /></button> : null}{invoice.status === "draft" ? <button onClick={() => { if (window.confirm(`Delete draft ${invoice.number}?`)) onDelete(invoice.id); }} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-700" aria-label="Delete invoice"><Trash2 size={16} /></button> : null}{!["draft", "paid", "void"].includes(invoice.status) ? <button onClick={() => { if (window.confirm(`Void ${invoice.number}?`)) onVoid(invoice.id); }} className="rounded-lg px-2 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50">Void</button> : null}</div></article>; })}</div>;
}

/* eslint-enable @typescript-eslint/no-unused-vars */
function QuotesView({ quotes, customers, onAdd, onEdit, onDelete, onApprove, onConvert, onPrint, onDownload }: { quotes: Quote[]; customers: Map<string, Customer>; onAdd: () => void; onEdit: (id: string) => void; onDelete: (id: string) => void; onApprove: (id: string) => void; onConvert: (id: string) => void; onPrint: (id: string) => void; onDownload: (id: string) => void }) {
  if (!quotes.length) return <EmptyState title="No quotes yet" detail="Quotes can be marked approved by your team, then converted into an invoice." action={<button onClick={onAdd} className={primaryButton}><Plus size={16} /> New quote</button>} />;
  return <div className="space-y-3">{quotes.map((quote) => {
    const totals = documentTotals(quote.subtotal, quote.discountType, quote.discountValue);
    return <article key={quote.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 transition hover:ring-slate-300 sm:flex sm:items-center sm:gap-5 sm:p-5"><div className="flex min-w-0 flex-1 items-start gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700"><FileText size={19} /></div><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-bold text-slate-800">{customers.get(quote.customerId)?.name || "Deleted customer"}</p><StatusPill status={quote.status} /></div><p className="mt-1 truncate text-sm text-slate-500">{quote.number} · {quote.subject || "No subject"}</p><p className="mt-1 text-xs text-slate-400">Subtotal {money(quote.subtotal)}{totals.discountAmount ? ` · Discount -${money(totals.discountAmount)}` : ""}</p></div></div><div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-0 sm:justify-end"><div className="mr-2 text-left sm:text-right"><p className="font-bold text-slate-800">{money(quote.total)}</p><p className="mt-0.5 text-xs text-slate-400">{displayDate(quote.quoteDate)}</p></div><button onClick={() => onPrint(quote.id)} className={secondaryButton} title="Print quote"><Printer size={16} /><span className="hidden md:inline">Print</span></button><button onClick={() => onDownload(quote.id)} className={secondaryButton} title="Download PDF"><Download size={16} /><span className="hidden md:inline">PDF</span></button>{quote.status !== "approved" && !quote.convertedInvoiceId ? <button onClick={() => onApprove(quote.id)} className={secondaryButton}><Check size={16} /><span className="hidden md:inline">Approve</span></button> : null}{quote.status === "approved" && !quote.convertedInvoiceId ? <button onClick={() => onConvert(quote.id)} className={primaryButton}>Convert <ArrowRight size={16} /></button> : null}{quote.convertedInvoiceId ? <span className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-500">Converted</span> : null}{!quote.convertedInvoiceId ? <button onClick={() => onEdit(quote.id)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-teal-700" aria-label="Edit quote"><Pencil size={16} /></button> : null}{!quote.convertedInvoiceId ? <button onClick={() => { if (window.confirm(`Delete ${quote.number}?`)) onDelete(quote.id); }} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-700" aria-label="Delete quote"><Trash2 size={16} /></button> : null}</div></article>;
  })}</div>;
}

function InvoicesView({ invoices, customers, onAdd, onEdit, onDelete, onVoid, onPayment, onPrint, onDownload }: { invoices: Invoice[]; customers: Map<string, Customer>; onAdd: () => void; onEdit: (id: string) => void; onDelete: (id: string) => void; onVoid: (id: string) => void; onPayment: (id: string) => void; onPrint: (id: string) => void; onDownload: (id: string) => void }) {
  if (!invoices.length) return <EmptyState title="No invoices yet" detail="Create your first invoice directly, or turn an approved quote into one." action={<button onClick={onAdd} className={primaryButton}><Plus size={16} /> New invoice</button>} />;
  return <div className="space-y-3">{invoices.map((invoice) => {
    const totals = documentTotals(invoice.subtotal, invoice.discountType, invoice.discountValue);
    const balance = Math.max(0, invoice.total - invoice.paidAmount);
    return <article key={invoice.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 transition hover:ring-slate-300 sm:flex sm:items-center sm:gap-5 sm:p-5"><div className="flex min-w-0 flex-1 items-start gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700"><ReceiptText size={19} /></div><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-bold text-slate-800">{customers.get(invoice.customerId)?.name || "Deleted customer"}</p><StatusPill status={invoice.status} /></div><p className="mt-1 truncate text-sm text-slate-500">{invoice.number} · {invoice.subject || "No subject"}</p><p className="mt-1 text-xs text-slate-400">Subtotal {money(invoice.subtotal)}{totals.discountAmount ? ` · Discount -${money(totals.discountAmount)}` : ""} · Total {money(invoice.total)}</p></div></div><div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-0 sm:justify-end"><div className="mr-2 text-left sm:text-right"><p className="font-bold text-teal-800">{money(balance)}</p><p className="mt-0.5 text-xs text-slate-400">Balance due{invoice.paidAmount ? ` after ${money(invoice.paidAmount)} paid` : ""}</p></div><button onClick={() => onPrint(invoice.id)} className={secondaryButton} title="Print invoice"><Printer size={16} /><span className="hidden md:inline">Print</span></button><button onClick={() => onDownload(invoice.id)} className={secondaryButton} title="Download PDF"><Download size={16} /><span className="hidden md:inline">PDF</span></button>{!["paid", "void"].includes(invoice.status) ? <button onClick={() => onPayment(invoice.id)} className={secondaryButton}>Add payment</button> : null}{invoice.status !== "void" ? <button onClick={() => onEdit(invoice.id)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-teal-700" aria-label="Edit invoice"><Pencil size={16} /></button> : null}{invoice.status === "draft" ? <button onClick={() => { if (window.confirm(`Delete draft ${invoice.number}?`)) onDelete(invoice.id); }} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-700" aria-label="Delete invoice"><Trash2 size={16} /></button> : null}{!["draft", "paid", "void"].includes(invoice.status) ? <button onClick={() => { if (window.confirm(`Void ${invoice.number}?`)) onVoid(invoice.id); }} className="rounded-lg px-2 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50">Void</button> : null}</div></article>;
  })}</div>;
}

function ExpensesView({ expenses, categories, onAdd, onEdit, onDelete }: { expenses: Expense[]; categories: Map<string, AppSnapshot["expenseCategories"][number]>; onAdd: () => void; onEdit: (id: string) => void; onDelete: (id: string) => void }) {
  if (!expenses.length) return <EmptyState title="No expenses recorded" detail="Record costs such as electricity, salaries, supplies, or any expense category you need." action={<button onClick={onAdd} className={primaryButton}><Plus size={16} /> New expense</button>} />;
  return <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70"><div className="overflow-x-auto"><table className="min-w-full text-left"><thead className="border-b border-slate-100 bg-slate-50/70"><tr>{["Date", "Expense", "Category", "Amount", ""].map((heading) => <th key={heading} className="px-5 py-3.5 text-[11px] font-bold uppercase tracking-[0.1em] text-slate-400 sm:px-6">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{expenses.map((expense) => <tr key={expense.id} className="transition hover:bg-slate-50/60"><td className="px-5 py-4 text-sm text-slate-600 sm:px-6">{displayDate(expense.expenseDate)}</td><td className="px-5 py-4"><p className="font-bold text-slate-800">{expense.payee || "Expense"}</p><p className="mt-1 text-xs text-slate-400">{expense.paymentMethod}{expense.notes ? ` · ${expense.notes}` : ""}</p></td><td className="px-5 py-4 text-sm text-slate-600">{categories.get(expense.categoryId)?.name || "—"}</td><td className="px-5 py-4 text-sm font-bold text-rose-700">{money(expense.amount)}</td><td className="px-5 py-4 sm:px-6"><div className="flex justify-end gap-1"><button onClick={() => onEdit(expense.id)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-teal-700" aria-label="Edit expense"><Pencil size={16} /></button><button onClick={() => { if (window.confirm("Delete this expense?")) onDelete(expense.id); }} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-700" aria-label="Delete expense"><Trash2 size={16} /></button></div></td></tr>)}</tbody></table></div></div>;
}

function SettingsView({ data, busy, onSaveOrganization, onSaveCategory, onDeleteCategory, onUser, onUpdateUser }: { data: AppSnapshot; busy: boolean; onSaveOrganization: (payload: Record<string, unknown>) => void; onSaveCategory: (payload: Record<string, unknown>) => void; onDeleteCategory: (id: string) => void; onUser: () => void; onUpdateUser: (id: string) => void }) {
  const [organization, setOrganization] = useState({ ...data.organization });
  const [category, setCategory] = useState("");
  return <div className="grid gap-5 xl:grid-cols-[minmax(0,1.05fr)_minmax(380px,.95fr)]"><section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70 sm:p-6"><div className="mb-6"><h2 className="font-bold text-slate-900">Organization profile</h2><p className="mt-1 text-sm text-slate-500">These details appear on every printable quote and invoice.</p></div><form onSubmit={(event) => { event.preventDefault(); onSaveOrganization(organization); }} className="space-y-4"><div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3"><div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white ring-1 ring-slate-200"><img src={organization.logoUrl || "/teknolikha-logo.svg"} alt="Organization logo" className="h-8 w-8 object-contain" /></div><div className="flex-1"><Field label="Logo URL"><input className={inputClass} value={organization.logoUrl} onChange={(event) => setOrganization({ ...organization, logoUrl: event.target.value })} placeholder="/teknolikha-logo.svg" /></Field></div></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Organization name"><input required className={inputClass} value={organization.name} onChange={(event) => setOrganization({ ...organization, name: event.target.value })} /></Field><Field label="BIR TIN" optional><input className={inputClass} value={organization.tin} onChange={(event) => setOrganization({ ...organization, tin: event.target.value })} /></Field></div><Field label="Business address" optional><textarea className={inputClass} rows={2} value={organization.address} onChange={(event) => setOrganization({ ...organization, address: event.target.value })} /></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Email" optional><input type="email" className={inputClass} value={organization.email} onChange={(event) => setOrganization({ ...organization, email: event.target.value })} /></Field><Field label="Phone" optional><input className={inputClass} value={organization.phone} onChange={(event) => setOrganization({ ...organization, phone: event.target.value })} /></Field></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Invoice prefix"><input className={inputClass} value={organization.invoicePrefix} onChange={(event) => setOrganization({ ...organization, invoicePrefix: event.target.value })} /></Field><Field label="Quote prefix"><input className={inputClass} value={organization.quotePrefix} onChange={(event) => setOrganization({ ...organization, quotePrefix: event.target.value })} /></Field></div><Field label="Payment instructions" optional><textarea className={inputClass} rows={3} value={organization.paymentInstructions} onChange={(event) => setOrganization({ ...organization, paymentInstructions: event.target.value })} placeholder="Bank transfer or payment details" /></Field><div className="pt-1"><button disabled={busy} className={primaryButton}>Save organization profile</button></div></form></section>
    <div className="space-y-5"><section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70 sm:p-6"><div className="flex items-start justify-between gap-4"><div><h2 className="font-bold text-slate-900">Team access</h2><p className="mt-1 text-sm text-slate-500">Invite staff by email. Their account activates when they sign in.</p></div><button onClick={onUser} className={primaryButton}><UserPlus size={16} /> Add user</button></div><div className="mt-5 divide-y divide-slate-100">{data.users.map((user) => <div key={user.id} className="flex items-center gap-3 py-3"><div className="flex h-9 w-9 items-center justify-center rounded-full bg-teal-50 text-sm font-bold text-teal-700">{user.name.slice(0, 1).toUpperCase()}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-slate-800">{user.name}</p><p className="truncate text-xs text-slate-400">{user.email}</p></div><span className={`hidden rounded-full px-2 py-1 text-[10px] font-bold capitalize sm:block ${user.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{user.status}</span><button onClick={() => onUpdateUser(user.id)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-teal-700" aria-label={`Edit ${user.name}`}><Pencil size={16} /></button></div>)}</div></section>
      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70 sm:p-6"><h2 className="font-bold text-slate-900">Expense categories</h2><p className="mt-1 text-sm text-slate-500">Create the labels you use to organize business costs.</p><form onSubmit={(event) => { event.preventDefault(); if (category.trim()) { onSaveCategory({ name: category }); setCategory(""); } }} className="mt-4 flex gap-2"><input className={inputClass.replace("mt-1.5 ", "mt-0 ")} value={category} onChange={(event) => setCategory(event.target.value)} placeholder="e.g. Internet" /><button disabled={busy} className={primaryButton}><Plus size={17} /></button></form><div className="mt-4 flex flex-wrap gap-2">{data.expenseCategories.map((entry) => <span key={entry.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-1 pl-2.5 pr-1 text-xs font-semibold text-slate-600">{entry.name}<button onClick={() => { if (window.confirm(`Delete ${entry.name}?`)) onDeleteCategory(entry.id); }} className="rounded-full p-1 text-slate-400 hover:bg-white hover:text-rose-600" aria-label={`Delete ${entry.name}`}><X size={12} /></button></span>)}</div></section></div></div>;
}

function CustomerForm({ customer, busy, onSave }: { customer?: Customer; busy: boolean; onSave: (payload: Record<string, unknown>) => void }) {
  const [form, setForm] = useState({ id: customer?.id || "", name: customer?.name || "", contactName: customer?.contactName || "", email: customer?.email || "", phone: customer?.phone || "", billingAddress: customer?.billingAddress || "", tin: customer?.tin || "", paymentTerms: customer?.paymentTerms || "Due on receipt", isActive: customer?.isActive !== 0 });
  return <form onSubmit={(event) => { event.preventDefault(); onSave(form); }} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><Field label="Name or company name"><input autoFocus required className={inputClass} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field><Field label="Contact person" optional><input className={inputClass} value={form.contactName} onChange={(event) => setForm({ ...form, contactName: event.target.value })} /></Field></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Email" optional><input type="email" className={inputClass} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></Field><Field label="Phone" optional><input className={inputClass} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></Field></div><Field label="Billing address" optional><textarea className={inputClass} rows={2} value={form.billingAddress} onChange={(event) => setForm({ ...form, billingAddress: event.target.value })} /></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="TIN" optional><input className={inputClass} value={form.tin} onChange={(event) => setForm({ ...form, tin: event.target.value })} /></Field><Field label="Payment terms"><input className={inputClass} value={form.paymentTerms} onChange={(event) => setForm({ ...form, paymentTerms: event.target.value })} /></Field></div><label className="flex items-center gap-2 text-sm font-semibold text-slate-600"><input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500" />Active customer</label><div className="flex justify-end border-t border-slate-100 pt-5"><button disabled={busy} className={primaryButton}>{busy ? "Saving…" : customer ? "Save changes" : "Create customer"}</button></div></form>;
}

function ItemForm({ item, busy, onSave }: { item?: Item; busy: boolean; onSave: (payload: Record<string, unknown>) => void }) {
  const [form, setForm] = useState({ id: item?.id || "", name: item?.name || "", description: item?.description || "", sku: item?.sku || "", unit: item?.unit || "piece", sellingPrice: item ? item.sellingPrice / 100 : 0, isActive: item?.isActive !== 0 });
  return <form onSubmit={(event) => { event.preventDefault(); onSave(form); }} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><Field label="Item name"><input autoFocus required className={inputClass} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field><Field label="SKU / service code" optional><input className={inputClass} value={form.sku} onChange={(event) => setForm({ ...form, sku: event.target.value })} /></Field></div><Field label="Description" optional><textarea className={inputClass} rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Unit"><input required className={inputClass} value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} placeholder="piece, hour, box" /></Field><Field label="Selling price (PHP)"><input required min="0" step="0.01" type="number" className={inputClass} value={form.sellingPrice} onChange={(event) => setForm({ ...form, sellingPrice: Number(event.target.value) })} /></Field></div><label className="flex items-center gap-2 text-sm font-semibold text-slate-600"><input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500" />Available to use</label><div className="flex justify-end border-t border-slate-100 pt-5"><button disabled={busy} className={primaryButton}>{busy ? "Saving…" : item ? "Save changes" : "Create item"}</button></div></form>;
}

/* eslint-disable @typescript-eslint/no-unused-vars */
function LegacyDocumentForm({ kind, document, data, sourceLines, busy, onSave }: { kind: "quote" | "invoice"; document?: Quote | Invoice; data: AppSnapshot; sourceLines: { itemId: string | null; description: string; quantity: number; unit: string; unitPrice: number }[]; busy: boolean; onSave: (payload: Record<string, unknown>) => void }) {
  const isQuote = kind === "quote";
  const quote = document as Quote | undefined;
  const invoice = document as Invoice | undefined;
  const [form, setForm] = useState({ id: document?.id || "", customerId: document?.customerId || data.customers[0]?.id || "", quoteDate: isQuote ? quote?.quoteDate || today() : "", invoiceDate: !isQuote ? invoice?.invoiceDate || today() : "", dueDate: !isQuote ? invoice?.dueDate || dueInThirtyDays() : "", subject: document?.subject || "", terms: document?.terms || "Thank you for your business.", status: document?.status || "draft", quoteId: !isQuote ? invoice?.quoteId || "" : "" });
  const [lines, setLines] = useState<DraftLine[]>(sourceLines.length ? sourceLines.map((line) => ({ itemId: line.itemId || "", description: line.description, quantity: line.quantity, unit: line.unit, unitPrice: line.unitPrice / 100 })) : [{ itemId: "", description: "", quantity: 1, unit: "piece", unitPrice: 0 }]);
  const total = lines.reduce((sum, line) => sum + Math.round((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0) * 100), 0);
  function updateLine(index: number, patch: Partial<DraftLine>) { setLines(lines.map((line, current) => current === index ? { ...line, ...patch } : line)); }
  function selectItem(index: number, id: string) { const item = data.items.find((entry) => entry.id === id); updateLine(index, item ? { itemId: id, description: item.name, unit: item.unit, unitPrice: item.sellingPrice / 100 } : { itemId: "" }); }
  return <form onSubmit={(event) => { event.preventDefault(); onSave({ ...form, lines }); }} className="space-y-5"><div className="grid gap-4 sm:grid-cols-2"><Field label="Customer"><select required className={inputClass} value={form.customerId} onChange={(event) => setForm({ ...form, customerId: event.target.value })}><option value="">Select customer</option>{data.customers.filter((entry) => entry.isActive).map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></Field><Field label={isQuote ? "Quote date" : "Invoice date"}><input required type="date" className={inputClass} value={isQuote ? form.quoteDate : form.invoiceDate} onChange={(event) => setForm({ ...form, [isQuote ? "quoteDate" : "invoiceDate"]: event.target.value })} /></Field></div>{!isQuote ? <div className="grid gap-4 sm:grid-cols-2"><Field label="Due date"><input required type="date" className={inputClass} value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} /></Field><Field label="Status"><select className={inputClass} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="draft">Draft</option><option value="sent">Sent</option><option value="overdue">Overdue</option></select></Field></div> : <Field label="Quote status"><select className={inputClass} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="draft">Draft</option><option value="sent">Sent</option><option value="approved">Approved</option><option value="declined">Declined</option></select></Field>}<Field label="Subject" optional><input className={inputClass} value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} placeholder="Project or service description" /></Field><section><div className="mb-3 flex items-center justify-between"><div><p className={labelClass}>Line items</p><p className="mt-1 text-xs text-slate-400">Choose an item or type a custom description.</p></div><button type="button" onClick={() => setLines([...lines, { itemId: "", description: "", quantity: 1, unit: "piece", unitPrice: 0 }])} className={secondaryButton}><Plus size={15} /> Add line</button></div><div className="overflow-x-auto rounded-xl border border-slate-200"><table className="min-w-[720px] w-full text-left"><thead className="bg-slate-50"><tr>{["Item / description", "Qty", "Unit", "Rate", "Amount", ""].map((heading) => <th key={heading} className="px-3 py-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{lines.map((line, index) => <tr key={index}><td className="min-w-[220px] p-2"><select className="mb-1.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-teal-500" value={line.itemId} onChange={(event) => selectItem(index, event.target.value)}><option value="">Custom line</option>{data.items.filter((item) => item.isActive).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><input required className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-teal-500" value={line.description} onChange={(event) => updateLine(index, { description: event.target.value })} placeholder="Description" /></td><td className="w-20 p-2"><input required min="0.01" step="0.01" type="number" className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-teal-500" value={line.quantity} onChange={(event) => updateLine(index, { quantity: Number(event.target.value) })} /></td><td className="w-24 p-2"><input required className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-teal-500" value={line.unit} onChange={(event) => updateLine(index, { unit: event.target.value })} /></td><td className="w-28 p-2"><input required min="0" step="0.01" type="number" className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-right text-sm outline-none focus:border-teal-500" value={line.unitPrice} onChange={(event) => updateLine(index, { unitPrice: Number(event.target.value) })} /></td><td className="w-28 p-2 text-right text-sm font-bold text-slate-700">{money(Math.round(line.quantity * line.unitPrice * 100))}</td><td className="w-10 p-2"><button type="button" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, current) => current !== index))} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-30" aria-label="Remove line"><Trash2 size={15} /></button></td></tr>)}</tbody></table></div><div className="mt-3 flex justify-end"><div className="rounded-xl bg-teal-50 px-4 py-2 text-right"><span className="mr-5 text-xs font-bold uppercase tracking-[0.07em] text-teal-700">Total</span><strong className="text-lg text-teal-800">{money(total)}</strong></div></div></section><Field label="Terms & conditions" optional><textarea className={inputClass} rows={3} value={form.terms} onChange={(event) => setForm({ ...form, terms: event.target.value })} /></Field><div className="flex justify-end border-t border-slate-100 pt-5"><button disabled={busy || !data.customers.length} className={primaryButton}>{busy ? "Saving…" : document ? `Save ${kind}` : `Create ${kind}`}</button></div></form>;
}

/* eslint-enable @typescript-eslint/no-unused-vars */
function DocumentForm({ kind, document, data, sourceLines, busy, onSave }: { kind: "quote" | "invoice"; document?: Quote | Invoice; data: AppSnapshot; sourceLines: { itemId: string | null; description: string; quantity: number; unit: string; unitPrice: number }[]; busy: boolean; onSave: (payload: Record<string, unknown>) => void }) {
  const isQuote = kind === "quote";
  const quote = document as Quote | undefined;
  const invoice = document as Invoice | undefined;
  const initialDiscountType: DiscountType = document?.discountType === "percent" || document?.discountType === "amount" ? document.discountType : "none";
  const initialDiscountValue = document ? initialDiscountType === "percent" ? document.discountValue / 100 : document.discountValue / 100 : 0;
  const [form, setForm] = useState({
    id: document?.id || "",
    customerId: document?.customerId || data.customers[0]?.id || "",
    quoteDate: isQuote ? quote?.quoteDate || today() : "",
    invoiceDate: !isQuote ? invoice?.invoiceDate || today() : "",
    dueDate: !isQuote ? invoice?.dueDate || dueInThirtyDays() : "",
    subject: document?.subject || "",
    terms: document?.terms || "Thank you for your business.",
    status: document?.status || "draft",
    quoteId: !isQuote ? invoice?.quoteId || "" : "",
    discountType: initialDiscountType,
    discountValue: initialDiscountValue,
  });
  const [lines, setLines] = useState<DraftLine[]>(sourceLines.length ? sourceLines.map((line) => ({ itemId: line.itemId || "", description: line.description, quantity: line.quantity, unit: line.unit, unitPrice: line.unitPrice / 100 })) : [{ itemId: "", description: "", quantity: 1, unit: "piece", unitPrice: 0 }]);
  const subtotal = lines.reduce((sum, line) => sum + Math.round((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0) * 100), 0);
  const storedDiscountValue = form.discountType === "percent" ? Math.round(Math.min(100, Math.max(0, Number(form.discountValue) || 0)) * 100) : form.discountType === "amount" ? Math.round(Math.max(0, Number(form.discountValue) || 0) * 100) : 0;
  const totals = documentTotals(subtotal, form.discountType, storedDiscountValue);
  function updateLine(index: number, patch: Partial<DraftLine>) { setLines(lines.map((line, current) => current === index ? { ...line, ...patch } : line)); }
  function selectItem(index: number, id: string) { const item = data.items.find((entry) => entry.id === id); updateLine(index, item ? { itemId: id, description: item.name, unit: item.unit, unitPrice: item.sellingPrice / 100 } : { itemId: "" }); }

  return <form onSubmit={(event) => { event.preventDefault(); onSave({ ...form, lines }); }} className="space-y-5">
    <div className="grid gap-4 sm:grid-cols-2"><Field label="Customer"><select required className={inputClass} value={form.customerId} onChange={(event) => setForm({ ...form, customerId: event.target.value })}><option value="">Select customer</option>{data.customers.filter((entry) => entry.isActive).map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></Field><Field label={isQuote ? "Quote date" : "Invoice date"}><input required type="date" className={inputClass} value={isQuote ? form.quoteDate : form.invoiceDate} onChange={(event) => setForm({ ...form, [isQuote ? "quoteDate" : "invoiceDate"]: event.target.value })} /></Field></div>
    {!isQuote ? <div className="grid gap-4 sm:grid-cols-2"><Field label="Due date"><input required type="date" className={inputClass} value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} /></Field><Field label="Status"><select className={inputClass} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="draft">Draft</option><option value="sent">Sent</option><option value="overdue">Overdue</option></select></Field></div> : <Field label="Quote status"><select className={inputClass} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="draft">Draft</option><option value="sent">Sent</option><option value="approved">Approved</option><option value="declined">Declined</option></select></Field>}
    <Field label="Subject" optional><input className={inputClass} value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} placeholder="Project or service description" /></Field>
    <section><div className="mb-3 flex items-center justify-between"><div><p className={labelClass}>Line items</p><p className="mt-1 text-xs text-slate-400">Choose an item or type a custom description.</p></div><button type="button" onClick={() => setLines([...lines, { itemId: "", description: "", quantity: 1, unit: "piece", unitPrice: 0 }])} className={secondaryButton}><Plus size={15} /> Add line</button></div><div className="overflow-x-auto rounded-xl border border-slate-200"><table className="min-w-[720px] w-full text-left"><thead className="bg-slate-50"><tr>{["Item / description", "Qty", "Unit", "Rate", "Amount", ""].map((heading) => <th key={heading} className="px-3 py-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{lines.map((line, index) => <tr key={index}><td className="min-w-[220px] p-2"><select className="mb-1.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-teal-500" value={line.itemId} onChange={(event) => selectItem(index, event.target.value)}><option value="">Custom line</option>{data.items.filter((item) => item.isActive).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><input required className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-teal-500" value={line.description} onChange={(event) => updateLine(index, { description: event.target.value })} placeholder="Description" /></td><td className="w-20 p-2"><input required min="0.01" step="0.01" type="number" className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-teal-500" value={line.quantity} onChange={(event) => updateLine(index, { quantity: Number(event.target.value) })} /></td><td className="w-24 p-2"><input required className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-teal-500" value={line.unit} onChange={(event) => updateLine(index, { unit: event.target.value })} /></td><td className="w-28 p-2"><input required min="0" step="0.01" type="number" className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-right text-sm outline-none focus:border-teal-500" value={line.unitPrice} onChange={(event) => updateLine(index, { unitPrice: Number(event.target.value) })} /></td><td className="w-28 p-2 text-right text-sm font-bold text-slate-700">{money(Math.round(line.quantity * line.unitPrice * 100))}</td><td className="w-10 p-2"><button type="button" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, current) => current !== index))} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-30" aria-label="Remove line"><Trash2 size={15} /></button></td></tr>)}</tbody></table></div></section>
    <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><div className="grid gap-4 sm:grid-cols-2"><Field label="Discount"><select className={inputClass} value={form.discountType} onChange={(event) => setForm({ ...form, discountType: event.target.value as DiscountType, discountValue: 0 })}><option value="none">No discount</option><option value="percent">Percentage (%)</option><option value="amount">Exact amount (PHP)</option></select></Field>{form.discountType !== "none" ? <Field label={form.discountType === "percent" ? "Discount percentage" : "Discount amount (PHP)"}><input min="0" max={form.discountType === "percent" ? 100 : undefined} step="0.01" type="number" className={inputClass} value={form.discountValue} onChange={(event) => setForm({ ...form, discountValue: Number(event.target.value) })} /></Field> : <div />}</div><div className="mt-4 ml-auto max-w-xs space-y-2 rounded-xl bg-white p-3 text-sm shadow-sm ring-1 ring-slate-200"><div className="flex justify-between text-slate-600"><span>Subtotal</span><strong>{money(subtotal)}</strong></div>{totals.discountAmount ? <div className="flex justify-between text-slate-600"><span>{discountLabel(form.discountType, storedDiscountValue)}</span><strong>-{money(totals.discountAmount)}</strong></div> : null}<div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-teal-800"><span>Total</span><span>{money(totals.total)}</span></div></div></section>
    <Field label="Terms & conditions" optional><textarea className={inputClass} rows={3} value={form.terms} onChange={(event) => setForm({ ...form, terms: event.target.value })} /></Field>
    <div className="flex justify-end border-t border-slate-100 pt-5"><button disabled={busy || !data.customers.length} className={primaryButton}>{busy ? "Saving…" : document ? `Save ${kind}` : `Create ${kind}`}</button></div>
  </form>;
}

function PaymentForm({ invoice, customer, busy, onSave }: { invoice: Invoice; customer?: Customer; busy: boolean; onSave: (payload: Record<string, unknown>) => void }) {
  const balance = Math.max(0, invoice.total - invoice.paidAmount);
  const [form, setForm] = useState({ invoiceId: invoice.id, amount: balance / 100, paymentDate: today(), method: "Cash", reference: "", notes: "" });
  return <form onSubmit={(event) => { event.preventDefault(); onSave(form); }} className="space-y-4"><div className="rounded-xl bg-teal-50 p-4"><p className="text-sm font-bold text-teal-900">{customer?.name || "Customer"}</p><p className="mt-1 text-xs text-teal-700">{invoice.number} · Outstanding balance</p><p className="mt-2 text-2xl font-bold tracking-tight text-teal-800">{money(balance)}</p></div><p className="rounded-xl bg-sky-50 px-3 py-2 text-xs leading-5 text-sky-800">Use this form for a down payment or any later payment. The invoice and exported PDF will show the remaining balance due.</p><div className="grid gap-4 sm:grid-cols-2"><Field label="Payment / down payment (PHP)"><input autoFocus required max={balance / 100} min="0.01" step="0.01" type="number" className={inputClass} value={form.amount} onChange={(event) => setForm({ ...form, amount: Number(event.target.value) })} /></Field><Field label="Payment date"><input required type="date" className={inputClass} value={form.paymentDate} onChange={(event) => setForm({ ...form, paymentDate: event.target.value })} /></Field></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Method"><select className={inputClass} value={form.method} onChange={(event) => setForm({ ...form, method: event.target.value })}><option>Cash</option><option>Bank transfer</option><option>GCash</option><option>Cheque</option><option>Other</option></select></Field><Field label="Reference" optional><input className={inputClass} value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} placeholder="Receipt or transaction number" /></Field></div><Field label="Notes" optional><textarea className={inputClass} rows={2} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></Field><div className="flex justify-end border-t border-slate-100 pt-5"><button disabled={busy} className={primaryButton}>{busy ? "Saving…" : "Record payment"}</button></div></form>;
}

function ExpenseForm({ expense, categories, busy, onSave }: { expense?: Expense; categories: AppSnapshot["expenseCategories"]; busy: boolean; onSave: (payload: Record<string, unknown>) => void }) {
  const [form, setForm] = useState({ id: expense?.id || "", categoryId: expense?.categoryId || categories[0]?.id || "", expenseDate: expense?.expenseDate || today(), amount: expense ? expense.amount / 100 : 0, payee: expense?.payee || "", paymentMethod: expense?.paymentMethod || "Cash", notes: expense?.notes || "" });
  return <form onSubmit={(event) => { event.preventDefault(); onSave(form); }} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><Field label="Expense category"><select required className={inputClass} value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}><option value="">Select category</option>{categories.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></Field><Field label="Date"><input required type="date" className={inputClass} value={form.expenseDate} onChange={(event) => setForm({ ...form, expenseDate: event.target.value })} /></Field></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Amount (PHP)"><input required min="0.01" step="0.01" type="number" className={inputClass} value={form.amount} onChange={(event) => setForm({ ...form, amount: Number(event.target.value) })} /></Field><Field label="Payee" optional><input className={inputClass} value={form.payee} onChange={(event) => setForm({ ...form, payee: event.target.value })} placeholder="Supplier, utility, employee" /></Field></div><Field label="Payment method"><select className={inputClass} value={form.paymentMethod} onChange={(event) => setForm({ ...form, paymentMethod: event.target.value })}><option>Cash</option><option>Bank transfer</option><option>GCash</option><option>Card</option><option>Other</option></select></Field><Field label="Notes" optional><textarea className={inputClass} rows={3} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></Field><div className="flex justify-end border-t border-slate-100 pt-5"><button disabled={busy || !categories.length} className={primaryButton}>{busy ? "Saving…" : expense ? "Save changes" : "Record expense"}</button></div></form>;
}

function UserForm({ user, busy, onSave }: { user?: AppSnapshot["users"][number]; busy: boolean; onSave: (payload: Record<string, unknown>) => void }) {
  const [form, setForm] = useState({ id: user?.id || "", name: user?.name || "", email: user?.email || "", role: user?.role || "staff", status: user?.status || "active", password: "" });
  return <form onSubmit={(event) => { event.preventDefault(); onSave(form); }} className="space-y-4"><p className="rounded-xl bg-sky-50 p-3 text-sm leading-6 text-sky-800">Each team member signs in with their email address and a password you set. Share a new user&apos;s temporary password securely; they can be given a replacement password later in this form.</p><div className="grid gap-4 sm:grid-cols-2"><Field label="Name"><input autoFocus required className={inputClass} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field><Field label="Email"><input required disabled={Boolean(user)} type="email" className={`${inputClass} disabled:bg-slate-50 disabled:text-slate-400`} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></Field></div><Field label={user ? "Replacement password" : "Temporary password"} optional={Boolean(user)}><input required={!user} minLength={8} autoComplete="new-password" type="password" className={inputClass} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder={user ? "Leave blank to keep the current password" : "At least 8 characters"} /></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Role"><select className={inputClass} value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}><option value="staff">Staff</option><option value="admin">Admin</option></select></Field><Field label="Status"><select className={inputClass} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="active">Active</option><option value="inactive">Inactive</option></select></Field></div><div className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500"><strong className="text-slate-700">Staff:</strong> manage customers, items, quotes, invoices, and payments. <strong className="text-slate-700">Admin:</strong> also manages expenses, settings, and team access.</div><div className="flex justify-end border-t border-slate-100 pt-5"><button disabled={busy} className={primaryButton}>{busy ? "Saving…" : user ? "Save user" : "Add team member"}</button></div></form>;
}

function customerName(customers: Customer[], id: string) {
  return customers.find((customer) => customer.id === id)?.name || "Deleted customer";
}

function quotePayload(data: AppSnapshot, id: string, status: string) {
  const quote = data.quotes.find((entry) => entry.id === id);
  if (!quote) return { id, status };
  return {
    id: quote.id,
    customerId: quote.customerId,
    quoteDate: quote.quoteDate,
    subject: quote.subject,
    terms: quote.terms,
    discountType: quote.discountType,
    discountValue: quote.discountType === "percent" ? quote.discountValue / 100 : quote.discountValue / 100,
    status,
    lines: data.quoteItems.filter((line) => line.quoteId === id).map((line) => ({ itemId: line.itemId || "", description: line.description, quantity: line.quantity, unit: line.unit, unitPrice: line.unitPrice / 100 })),
  };
}
