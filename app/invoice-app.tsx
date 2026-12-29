"use client";

/* eslint-disable @next/next/no-img-element */

import { CSSProperties, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { signOut } from "next-auth/react";
import { DropdownMenu } from "radix-ui";
import {
  ArrowRight,
  Check,
  CircleDollarSign,
  ClipboardList,
  ChartColumn,
  History,
  Gift,
  FileText,
  LayoutDashboard,
  Menu,
  Package,
  Pencil,
  Plus,
  ReceiptText,
  Settings,
  Trash2,
  UserPlus,
  Users,
  WalletCards,
  X,
  CalendarDays, SquareKanban, Sun, PackageX, Hammer, HandCoins,
} from "lucide-react";
import { CalendarView } from "./calendar-view";
import { ProductionBoard } from "./production-board";
import { NotificationBell } from "./notification-bell";
import { useLiveUpdates } from "./use-live-updates";
import { RichTextEditor } from "./rich-text-editor";
import { ItemsAsText } from "./items-as-text";
import { itemsToText, type TextItem } from "../lib/items-text";
import { AppPreferencesSync, AppearanceSettings } from "./app-preferences";
import { useLocalSetting } from "../lib/local-setting";
import type { AppSnapshot } from "../lib/invoice-data";
import { discountLabel, displayDate, documentTotals, type DiscountType } from "../lib/document-format";
import { pieceUnit, stockShortages, totalQuantity, unpackDescription } from "../lib/document-lines";
import { isActiveOrder, orderStages } from "../lib/orders";
import { WALK_IN_ID, WALK_IN_NAME } from "../lib/walk-in";
import { InvoiceItemPicker } from "./invoice-item-picker";
import { EntryPopup } from "./entry-popup";
import { invoiceColumns, allInvoiceColumns, validInvoiceColumns, type InvoiceColumn } from "../lib/invoice-columns";
import { CopyLinkButton, ListActions, ListTable, usePaging } from "./list-table";
import { LogsView, ReportsView } from "./activity-views";
import { RewardsView } from "./rewards-view";
import { loadDocumentLogo, showPrintablePdf } from "../lib/document-print";

import { PdfTemplateSettings } from "./pdf-template-settings";
import { handCash } from "../lib/cash";
import { WeeklyClosingView } from "./weekly-closing-view";
import { PaymentsView } from "./payments-view";
import { InventoryView } from "./inventory-view";
import { JobOrdersView } from "./job-orders-view";
import { parseOrderList } from "../lib/job-orders";
import { GcashSettings } from "./gcash-settings";
import { DocumentView, quoteStatusColor, SharedLinkBox } from "./document-view";
import { copyText, customerLink, warmPreview } from "../lib/customer-link";
import { savedTemplate, type PdfTemplate, type DocumentKind } from "../lib/pdf-template";
import { pathForRoute, routeFromPathname, type AppView, VIEW_PATHS } from "../lib/app-routes";
type View = AppView;
type Period = "daily" | "weekly" | "monthly" | "yearly";
type ModalState =
  | { kind: "customer"; id?: string }
  | { kind: "item"; id?: string }
  | { kind: "quote"; id?: string }
  | { kind: "invoice"; id?: string; copyId?: string }
  | { kind: "history"; invoiceId: string; payments: AppSnapshot["payments"] }
  | { kind: "payment"; invoiceId: string }
  | { kind: "expense"; id?: string }
  | { kind: "user"; id?: string }
  | null;

type Customer = AppSnapshot["customers"][number];
type Item = AppSnapshot["items"][number];
type Quote = AppSnapshot["quotes"][number];
type Invoice = AppSnapshot["invoices"][number];
type Expense = AppSnapshot["expenses"][number];

type DraftLine = { showDetails?: boolean;
  customLine?: boolean;
  itemName: string;
  itemId: string;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
};

const inputClass =
  "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15";
const labelClass = "text-xs font-semibold uppercase tracking-[0.08em] text-slate-500";
const secondaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 enabled:active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50";
const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-brand bg-linear-110 from-brand-2 via-brand-purple to-brand-pink px-3.5 py-2.5 text-sm font-semibold text-white shadow-md shadow-brand/30 transition hover:brightness-110 hover:shadow-lg enabled:active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50";

function money(cents: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2,
  }).format((cents || 0) / 100);
}

function dashboardMoney(cents: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format((cents || 0) / 100);
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function dueInThirtyDays() {
  return new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
}

function statusLabel(status: string) {
  return status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const invoiceColors: Partial<Record<string, { row: string; badge: string }>> = {
  overdue: { row: "border-l-red-600 bg-red-50/40", badge: "text-red-700" },
  draft: { row: "border-l-orange-500 bg-orange-50/40", badge: "text-orange-600" },
  sent: { row: "border-l-green-600 bg-green-50/40", badge: "text-green-700" },
  paid: { row: "border-l-blue-600 bg-blue-50/40", badge: "text-blue-700" },
  void: { row: "border-l-rose-500 bg-rose-50/40", badge: "text-rose-600" },
  partially_paid: { row: "border-l-sky-500 bg-sky-50/40", badge: "text-sky-700" },
};

function EmptyState({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
  return (
    <div className="flex min-h-56 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-6 py-10 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-brand shadow-sm">
        <ClipboardList size={21} />
      </div>
      <h3 className="font-semibold text-slate-800">{title}</h3>
      <p className="mt-1 max-w-sm text-sm leading-6 text-slate-500">{detail}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return <EntryPopup title={title} busy={false} onClose={onClose} wide>{children}</EntryPopup>;
}

function Field({ label, children, optional = false }: { label: string; children: ReactNode; optional?: boolean }) {
  return (
    <label className="block">
      <span className={labelClass}>{label}{optional ? <span className="ml-1 normal-case tracking-normal text-slate-400">optional</span> : null}</span>
      {children}
    </label>
  );
}

export default function InvoiceApp({ initialData, initialPath }: { initialData: AppSnapshot; initialPath: string }) {
  const [data, setData] = useState(initialData);
  const isAdminMember = initialData.member.role === "admin";
  const [route, setRoute] = useState(() => routeFromPathname(initialPath, isAdminMember));
  const view = route.view;
  // Invoices picked on the dashboard, shown on their own until cleared.
  const [focus, setFocus] = useState<{ label: string; ids: string[] } | null>(null);
  const [period, setPeriod] = useState<Period>("monthly");
  const [modal, setModal] = useState<ModalState>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [liveKey, setLiveKey] = useState(0);
  const [bellKey, setBellKey] = useState("");
  // How many saves were started here.
  const saves = useRef(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The customer link shown in the invoice view after "Copy customer link".
  const [shared, setShared] = useState<{ id: string; link: string; copied: boolean } | null>(null);
  // After an order moves to Ready for pickup: offers the message for the customer. readyText is shown when copying was blocked.
  const [readyPrompt, setReadyPrompt] = useState<string | null>(null);
  const [readyText, setReadyText] = useState<string | null>(null);
  // The address bar follows the menu, and Back/Forward move between menus.
  useEffect(() => {
    const follow = () => {
      setRoute(routeFromPathname(window.location.pathname, isAdminMember));
      setFocus(null);
      setModal(null);
    };
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, [isAdminMember]);
  function goTo(next: View, ref: string | null = null) {
    const path = pathForRoute(next, ref);
    if (window.location.pathname !== path) window.history.pushState(null, "", path);
    setRoute({ view: next, ref: ref && ref.toLowerCase() });
  }
  const itemById = useMemo(() => new Map(data.items.map((item) => [item.id, item])), [data.items]);

  const customerById = useMemo(() => new Map(data.customers.map((entry) => [entry.id, entry])), [data.customers]);
  const categoryById = useMemo(() => new Map(data.expenseCategories.map((entry) => [entry.id, entry])), [data.expenseCategories]);
  const quoteItemsByQuote = useMemo(() => groupBy(data.quoteItems, "quoteId"), [data.quoteItems]);
  const invoiceItemsByInvoice = useMemo(() => groupBy(data.invoiceItems, "invoiceId"), [data.invoiceItems]);
  // The invoice or quote opened from the address, e.g. /invoices/tkn-inv-2026-0013.
  // Opened from a Production Board card: shown over the board without leaving it.
  const [peekInvoice, setPeekInvoice] = useState<string | null>(null);
  const peeked = view === "production" && peekInvoice ? data.invoices.find((entry) => entry.number === peekInvoice) : undefined;
  const viewedInvoice = view === "invoices" && route.ref ? data.invoices.find((entry) => entry.number.toLowerCase() === route.ref) : peeked;
  const viewedQuote = view === "quotes" && route.ref ? data.quotes.find((entry) => entry.number.toLowerCase() === route.ref) : undefined;
  const missingDocument = (view === "invoices" || view === "quotes") && route.ref && !viewedInvoice && !viewedQuote;
  const catalogName = (itemId: string | null) => (itemId && itemById.get(itemId)?.name) || "";

  async function mutate(action: string, payload: Record<string, unknown>, success = "Saved", onSaved?: (snapshot: AppSnapshot, id: string) => void) {
    saves.current += 1;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/app", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, data: payload }),
      });
      const result = (await response.json()) as { snapshot?: AppSnapshot; savedId?: string; error?: string };
      if (!response.ok || !result.snapshot) throw new Error(result.error || "Unable to save this change.");
      setData(result.snapshot);
      if (onSaved) {
        if (!result.savedId) throw new Error("Unable to select the saved record. Refresh and try again.");
        onSaved(result.snapshot, result.savedId);
      } else {
        setModal(null);
      }
      setNotice(success);
      window.setTimeout(() => setNotice(null), 3200);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save this change.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const createEntry: CreateEntry = (kind, payload, select) =>
    mutate(kind === "customer" ? "saveCustomer" : "saveItem", payload,
      kind === "customer" ? "Customer created" : "Item created", select);

  // Fresh invoices after another screen (the production board) changed them.
  // Live updates: when anyone saves something, load it here too. Pages with their own data load again in place when
  // liveKey changes, so open forms, searches and filters stay as they are.
  useLiveUpdates(async (version) => {
    setBellKey(version.notifications);
    if (version.data === data.version || busy) return;
    const savesBefore = saves.current;
    const response = await fetch("/api/app", { cache: "no-store" });
    if (!response.ok) throw new Error("Unable to load changes.");
    const fresh = await response.json() as AppSnapshot;
    // Something was saved here meanwhile: that answer is newer, and the next check catches anything else.
    if (saves.current !== savesBefore) return;
    setData(fresh);
    setLiveKey(key => key + 1);
  });

  async function reloadSnapshot() {
    try {
      const response = await fetch("/api/app", { cache: "no-store" });
      if (response.ok) setData(await response.json());
    } catch { /* the next save brings fresh data anyway */ }
  }

  async function openHistory(invoiceId: string) {
    try {
      const response = await fetch("/api/app", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "invoicePaymentHistory", data: { invoiceId } }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load payment history.");
      setModal({ kind: "history", invoiceId, payments: result.payments });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load payment history.");
    }
  }

  function chooseView(next: View) {
    setFocus(null);
    goTo(next);
    setMobileOpen(false);
    setError(null);
  }

  // Creates the secret customer link once (later calls reuse it), copies it and shows it in the view.
  async function copyCustomerLink(kind: "invoices" | "quotes", record: Invoice | Quote): Promise<"copied" | "manual" | "failed"> {
    let token = record.shareToken;
    if (!token) {
      await mutate(kind === "invoices" ? "shareInvoice" : "shareQuote", { id: record.id }, "Customer link ready", (snapshot) => {
        token = [...snapshot.invoices, ...snapshot.quotes].find((entry) => entry.id === record.id)?.shareToken ?? null;
      });
    }
    if (!token) return "failed";
    const link = customerLink(window.location.origin, kind, record.number, token);
    warmPreview(link);
    const copied = await copyText(link);
    setShared({ id: record.id, link, copied });
    return copied ? "copied" : "manual";
  }

  // From a list row: if the browser blocked copying, open the view where the link can be copied by hand.
  async function copyLinkFromRow(kind: "invoices" | "quotes", record: Invoice | Quote) {
    const result = await copyCustomerLink(kind, record);
    if (result === "manual") goTo(kind, record.number);
    return result === "copied";
  }

  // "Your order is ready" text for Messenger or SMS: where to pick up, what is left to pay and the invoice link.
  async function copyReadyMessage(invoiceId: string) {
    const invoice = data.invoices.find(entry => entry.id === invoiceId);
    if (!invoice) return;
    let token = invoice.shareToken;
    if (!token) {
      await mutate("shareInvoice", { id: invoice.id }, "Customer link ready", (snapshot) => {
        token = snapshot.invoices.find((entry) => entry.id === invoice.id)?.shareToken ?? null;
      });
    }
    if (!token) return;
    const link = customerLink(window.location.origin, "invoices", invoice.number, token);
    warmPreview(link);
    const customer = customerName(data.customers, invoice.customerId);
    const balance = Math.max(0, invoice.total - invoice.paidAmount);
    const shop = data.organization.name || "Teknolikha";
    const text = [
      `Hi ${customer}! Your order (${invoice.number}) is now ready for pickup${invoice.pickupBranch ? ` at ${shop} ${invoice.pickupBranch}` : ` at ${shop}`}.`,
      balance > 0 ? `Balance to pay upon pickup: ${money(balance)}` : "Your order is fully paid. Thank you!",
      `View your invoice: ${link}`,
      "See you soon!",
    ].join("\n\n");
    setReadyPrompt(null);
    if (await copyText(text)) {
      setNotice("Pickup message copied. Paste it in Messenger or SMS.");
      window.setTimeout(() => setNotice(null), 3200);
    } else {
      setReadyText(text);
    }
  }

  async function outputDocument(record: Invoice | Quote, mode: "print" | "download" | "png") {
    const popup = mode === "print" ? window.open("", "_blank") : null;
    if (mode === "print" && !popup) {
      setError("Allow pop-ups to open the printable PDF.");
      return;
    }
    if (popup) {
      popup.opener = null;
      popup.document.title = record.number;
      popup.document.body.textContent = "Preparing PDF…";
    }
    const isInvoice = "invoiceDate" in record;
    const type = isInvoice ? "Invoice" : "Quote";
    try {
      const [{ buildDocumentPdf }, logo] = await Promise.all([
        import("../lib/document-pdf"),
        loadDocumentLogo(data.organization.logoUrl),
      ]);
      const source = (isInvoice ? invoiceItemsByInvoice : quoteItemsByQuote).get(record.id) || [];
      const lines = source.map((line) => ({
        ...line,
        ...unpackDescription(line, line.itemId ? itemById.get(line.itemId)?.name : undefined),
      }));
      const pdf = buildDocumentPdf(type, { ...record, date: isInvoice ? record.invoiceDate : record.quoteDate, payments: data.payments.filter(p => isInvoice && p.invoiceId === record.id) },
          data.organization, customerById.get(record.customerId), lines, logo);
      const filename = type.toLowerCase() + "-" + record.number;
      if (popup) showPrintablePdf(popup, pdf.output("blob"), type + " " + record.number);
      else if (mode === "png") {
        const { pdfToPng, saveBlob } = await import("../lib/document-png");
        saveBlob(await pdfToPng(pdf.output("arraybuffer")), filename + ".png");
      } else pdf.save(filename + ".pdf");
    } catch {
      popup?.close();
      setError(mode === "png" ? "Unable to create the PNG. Please try again." : "Unable to create the PDF. Please try again.");
    }
  }

  const nav: { value: View; label: string; icon: typeof LayoutDashboard }[] = [
    { value: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { value: "customers", label: "Customers", icon: Users },
    { value: "items", label: "Items", icon: Package },
    { value: "quotes", label: "Quotes", icon: FileText },
    { value: "invoices", label: "Invoices", icon: ReceiptText },
    { value: "jobOrders", label: "Job Orders", icon: ClipboardList },
    { value: "production", label: "Production Board", icon: SquareKanban },
    { value: "calendar", label: "Calendar", icon: CalendarDays },
    { value: "payments", label: "Payments", icon: CircleDollarSign },
    { value: "inventory", label: "Inventory", icon: Package },
    { value: "rewards", label: "Rewards", icon: Gift },
    { value: "expenses", label: "Expenses", icon: WalletCards },
    ...(data.member.role === "admin" ? [{ value: "closing" as const, label: "Weekly Closing", icon: HandCoins }, { value: "logs" as const, label: "Logs", icon: History }, { value: "reports" as const, label: "Reports", icon: ChartColumn }] : []),
    { value: "settings", label: "Settings", icon: Settings },
  ];

  const pageTitle: Record<View, { eyebrow: string; title: string; description: string }> = {
    dashboard: { eyebrow: "Business overview", title: "Dashboard", description: "See what is moving across Teknolikha." },
    customers: { eyebrow: "Directory", title: "Customers", description: "Keep customer and company details ready for every document." },
    items: { eyebrow: "Catalog", title: "Items & services", description: "Build clean, reusable line items for quotes and invoices." },
    quotes: { eyebrow: "Sales pipeline", title: "Quotes", description: "Create a quote, mark it approved, then turn it into an invoice." },
    invoices: { eyebrow: "Accounts receivable", title: "Invoices", description: "Track every invoice and the payments received against it." },
    rewards: { eyebrow: "Customer loyalty", title: "Rewards", description: "Earn 1 point per ₱100 paid. Redeem 100 points for ₱100 off an invoice." },
    expenses: { eyebrow: "Money out", title: "Expenses", description: "Record operational costs and manage expense categories." },
    closing: { eyebrow: "Every Saturday", title: "Weekly Closing", description: "Check each branch's cash for the week and record what was handed over." },
    payments: { eyebrow: "Money in", title: "Payments", description: "Check payments received by date and method." },
    jobOrders: { eyebrow: "Production", title: "Job Orders", description: "Save each customer's order list for production, pasted straight from a spreadsheet." },
    production: { eyebrow: "Workshop", title: "Production Board", description: "Track each order from queued to done. Moving a card also updates its invoice's order progress." },
    calendar: { eyebrow: "Schedule", title: "Calendar", description: "Pickups, payment due dates and Philippine holidays by month." },
    inventory: { eyebrow: "Stock", title: "Inventory", description: "Track materials and see what is running low." },
    logs: { eyebrow: "Activity", title: "Logs", description: "Review transactions recorded by your team." },
    reports: { eyebrow: "Business overview", title: "Reports", description: "Compare item sales, expenses and customer purchases." },
    settings: { eyebrow: "Workspace", title: "Settings", description: "View your organization profile and manage your account." },
  };
  const activeTitle = pageTitle[view];
  const template = modal?.kind === "invoice" && modal.copyId
    ? data.invoices.find((entry) => entry.id === modal.copyId) : undefined;
  const historyInvoice = modal?.kind === "history"
    ? data.invoices.find((entry) => entry.id === modal.invoiceId) : undefined;

  return (
    <div className={`min-h-screen bg-transparent text-slate-900 ${["invoices", "items", "rewards", "expenses"].includes(view) ? "w-full min-w-0 overflow-x-clip" : ""}`}>
      <AppPreferencesSync />
      {mobileOpen ? <button className="fixed inset-0 z-30 bg-slate-950/25 lg:hidden" aria-label="Close navigation" onClick={() => setMobileOpen(false)} /> : null}
      <aside className={`fixed inset-y-0 left-0 z-40 overflow-y-auto flex w-[272px] flex-col bg-linear-to-b from-brand-strong to-brand-purple px-4 py-5 text-white transition-transform lg:translate-x-0 ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex items-center gap-3 px-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white shadow-lg shadow-black/10">
            <img src="/teknolikha-logo.svg" alt="Teknolikha" className="h-7 w-8 object-contain" />
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.17em] text-brand-soft">Teknolikha</p>
            <p className="mt-0.5 text-sm font-semibold text-white">Business Center</p>
          </div>
          <button onClick={() => setMobileOpen(false)} className="ml-auto p-2 text-white/70 lg:hidden" aria-label="Close navigation"><X size={18} /></button>
        </div>
        <nav className="mt-9 space-y-1" aria-label="Main navigation">
          {nav.map((entry) => {
            const Icon = entry.icon;
            const selected = view === entry.value;
            return <button key={entry.value} onClick={() => chooseView(entry.value)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium transition ${selected ? "bg-night text-white shadow-lg shadow-night/40" : "text-white/85 hover:bg-white/15 hover:text-white"}`}>
              <Icon size={18} strokeWidth={selected ? 2.4 : 1.9} />
              {entry.label}
            </button>;
          })}
        </nav>
        <div className="mt-auto rounded-2xl border border-white/20 bg-white/10 p-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-soft text-xs font-black text-night">{data.member.name.slice(0, 1).toUpperCase()}</div>
            <div className="min-w-0"><p className="truncate text-sm font-semibold text-white">{data.member.name}</p><p className="text-xs capitalize text-white/70">{data.member.role}</p></div>
          </div>
          <button onClick={() => void signOut({ redirectTo: "/login" })} className="mt-3 flex items-center gap-2 px-1 text-xs font-medium text-white/70 transition hover:text-white">Sign out <ArrowRight size={13} /></button>
        </div>
      </aside>

      <main className="min-h-screen lg:pl-[272px]">
        <header className="sticky top-0 z-20 flex h-[74px] items-center justify-between border-b border-slate-200/80 bg-paper/85 px-4 backdrop-blur-xl sm:px-7 lg:px-9">
          <div className="flex items-center gap-3"><button onClick={() => setMobileOpen(true)} className="rounded-xl p-2 text-slate-600 hover:bg-white lg:hidden" aria-label="Open navigation"><Menu size={22} /></button><div><p className="hidden text-xs font-semibold text-slate-400 sm:block">{data.organization.name}</p><p className="text-sm font-bold text-slate-800 sm:hidden">{activeTitle.title.replace("Good day, ", "")}</p></div></div>
          <div className="flex items-center gap-2">
            <NotificationBell refreshKey={bellKey} onOpen={(next, ref) => { if (next in VIEW_PATHS) { setFocus(null); setMobileOpen(false); goTo(next as View, ref); } }} />
            {view === "customers" ? <button onClick={() => setModal({ kind: "customer" })} className={primaryButton}><Plus size={17} /> New customer</button> : null}
            {view === "items" ? <button onClick={() => setModal({ kind: "item" })} className={primaryButton}><Plus size={17} /> New item</button> : null}
            {view === "quotes" ? <button onClick={() => setModal({ kind: "quote" })} className={primaryButton}><Plus size={17} /> New quote</button> : null}
            {view === "invoices" ? <button onClick={() => setModal({ kind: "invoice" })} className={primaryButton}><Plus size={17} /> New invoice</button> : null}
            {view === "expenses" ? <button onClick={() => setModal({ kind: "expense" })} className={primaryButton}><Plus size={17} /> New expense</button> : null}
          </div>
        </header>

        <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-7 sm:py-8 lg:px-9">
          {notice ? <div className="mb-5 flex animate-in fade-in slide-in-from-top-2 duration-300 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"><Check size={17} />{notice}</div> : null}
          {readyPrompt && (() => { const ready = data.invoices.find(entry => entry.id === readyPrompt); return ready ? <div className="mb-5 flex flex-wrap animate-in fade-in slide-in-from-top-2 duration-300 items-center gap-3 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900">
            <span className="min-w-0 flex-1"><strong>{ready.number}</strong> · {customerName(data.customers, ready.customerId)} is ready for pickup{ready.pickupBranch ? ` at ${ready.pickupBranch}` : ""}. Let the customer know?</span>
            <button disabled={busy} className={primaryButton} onClick={() => void copyReadyMessage(ready.id)}>Copy message for customer</button>
            <button onClick={() => setReadyPrompt(null)} aria-label="Dismiss" className="rounded-lg p-1.5 text-violet-700 hover:bg-violet-100"><X size={16} /></button>
          </div> : null; })()}
          {error ? <div className="mb-5 flex animate-in fade-in slide-in-from-top-2 duration-300 items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"><span>{error}</span><button onClick={() => setError(null)} aria-label="Dismiss"><X size={16} /></button></div> : null}
          <div key={view} className="view-enter">
          {view !== "dashboard" ? <div className="mb-7"><p className="text-xs font-bold uppercase tracking-[0.13em] text-brand">{activeTitle.eyebrow}</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{activeTitle.title}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">{activeTitle.description}</p></div> : null}
          {view === "dashboard" ? <Dashboard liveKey={liveKey} data={data} period={period} setPeriod={setPeriod} setView={view => { setFocus(null); chooseView(view); }} onFocus={(label, ids) => { chooseView("invoices"); setFocus({ label, ids }); }} onNewOrder={() => setModal({ kind: "invoice" })} onNewExpense={() => setModal({ kind: "expense" })} /> : null}
          {view === "customers" ? <CustomersView invoices={data.invoices} customers={data.customers.filter(customer => customer.id !== WALK_IN_ID)} onAdd={() => setModal({ kind: "customer" })} onEdit={(id) => setModal({ kind: "customer", id })} onDelete={(id) => mutate("deleteCustomer", { id }, "Customer deleted")} /> : null}
          {view === "items" ? <ItemsView items={data.items} onAdd={() => setModal({ kind: "item" })} onEdit={(id) => setModal({ kind: "item", id })} onDelete={(id) => mutate("deleteItem", { id }, "Item deleted")} /> : null}
          {missingDocument && <p role="alert" className="mb-3 flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{view === "invoices" ? "Invoice" : "Quote"} {route.ref?.toUpperCase()} was not found. It may have been deleted.<button className="font-bold underline" onClick={() => goTo(view)}>Show all {view}</button></p>}
          {view === "quotes" ? <QuotesView onView={(number) => goTo("quotes", number)} onCopyLink={(quote) => copyLinkFromRow("quotes", quote)} quotes={data.quotes} customers={customerById} onAdd={() => setModal({ kind: "quote" })} onEdit={(id) => setModal({ kind: "quote", id })} onDelete={(id) => mutate("deleteQuote", { id }, "Quote deleted")} onApprove={(id) => mutate("saveQuote", quotePayload(data, id, "approved"), "Quote approved")} onConvert={(id) => mutate("convertQuote", { id }, "Quote converted into an invoice")} onPrint={(id) => { const q = data.quotes.find((entry) => entry.id === id); if (q) void outputDocument(q, "print"); }} onDownload={(id, format) => { const q = data.quotes.find((entry) => entry.id === id); if (q) void outputDocument(q, format === "png" ? "png" : "download"); }} /> : null}
          {view === "invoices" ? <InvoicesView branches={data.branches.map(branch => branch.name)} onView={(number) => goTo("invoices", number)} onCopyLink={(invoice) => copyLinkFromRow("invoices", invoice)} focus={focus} onClearFocus={() => setFocus(null)} savedColumns={data.member.invoiceColumns} archived={data.archivedYears} admin={data.member.role === "admin"} busy={busy}
            onArchive={(year, close) => mutate(close ? "archiveYear" : "reopenYear", { year }, close ? "Invoice year archived" : "Invoice year reopened")}
            onStage={(invoice, stage) => void mutate("updateOrderProgress", { id: invoice.id, previous: invoice.orderProgress, stage }, "Order progress updated").then(saved => { if (saved && stage === "Ready for pickup") setReadyPrompt(invoice.id); })} onReadyMessage={(id) => void copyReadyMessage(id)} onMarkSent={(id) => mutate("markInvoiceSent", { id }, "Invoice marked as sent")} onDuplicate={(copyId) => setModal({ kind: "invoice", copyId })} onHistory={openHistory} invoices={data.invoices} customers={customerById} onAdd={() => setModal({ kind: "invoice" })} onEdit={(id) => setModal({ kind: "invoice", id })} onDelete={(id) => mutate("deleteInvoice", { id }, "Draft invoice deleted")} onVoid={(id) => mutate("voidInvoice", { id }, "Invoice voided")} onPayment={(id) => setModal({ kind: "payment", invoiceId: id })} onPrint={(id) => { const invoice = data.invoices.find((entry) => entry.id === id); if (invoice) void outputDocument(invoice, "print"); }} onDownload={(id, format) => { const invoice = data.invoices.find((entry) => entry.id === id); if (invoice) void outputDocument(invoice, format === "png" ? "png" : "download"); }} /> : null}
          {view === "rewards" && <RewardsView error={error} data={data} busy={busy} onRedeem={(payload) => mutate("redeemRewards", payload, "Rewards applied to invoice")} />}
          {view === "expenses" ? <ExpensesView team={data.member.role === "admin" ? data.users : undefined} expenses={data.expenses} categories={categoryById} onAdd={() => setModal({ kind: "expense" })} onEdit={(id) => setModal({ kind: "expense", id })} onDelete={(id) => mutate("deleteExpense", { id }, "Expense deleted")} /> : null}
          {view === "payments" && <PaymentsView data={data} />}
          {view === "production" && <ProductionBoard liveKey={liveKey} company={data.organization} memberName={data.member.name} invoices={data.invoices} invoiceItems={invoiceItemsByInvoice} itemName={catalogName} customers={data.customers} admin={isAdminMember} memberId={data.member.id} openCardId={route.ref} onCardOpened={() => goTo("production")} onOpenInvoice={setPeekInvoice} onChanged={reloadSnapshot} onReady={setReadyPrompt} />}
          {view === "calendar" && <CalendarView liveKey={liveKey} invoices={data.invoices} customers={data.customers} onOpenInvoice={(number) => goTo("invoices", number)} onOpenJobOrder={(ref) => goTo("jobOrders", ref)} />}
          {view === "inventory" && <InventoryView liveKey={liveKey} admin={data.member.role === "admin"} company={data.organization} printedBy={data.member.name} />}
          {view === "jobOrders" && <JobOrdersView liveKey={liveKey} openRef={route.ref} onOpenRef={(ref) => goTo("jobOrders", ref)} admin={data.member.role === "admin"} customers={data.customers} organization={data.organization}
            customerError={error} renderCustomerForm={(onSave, saving) => <CustomerForm busy={saving} onSave={onSave} />}
            createCustomer={(payload) => new Promise<string | null>((resolve) => { void createEntry("customer", payload, (_snapshot, id) => resolve(id)).then((saved) => { if (!saved) resolve(null); }); })} />}
          {view === "closing" && isAdminMember && <WeeklyClosingView liveKey={liveKey} onChanged={reloadSnapshot} />}
          {view === "logs" && data.member.role === "admin" && <LogsView liveKey={liveKey} />}
          {view === "reports" && data.member.role === "admin" && <ReportsView data={data} />}
          {view === "settings" ? <SettingsView onSaveTemplate={(kind, template) => mutate("savePdfTemplate", { kind, template }, kind + " template saved")} passwordError={error} data={data} busy={busy} onChangePassword={(payload) => mutate("changePassword", payload, "Password changed")} onSaveOrganization={(payload) => mutate("saveOrganization", payload, "Organization profile updated")} onSaveCategory={(payload) => mutate("saveExpenseCategory", payload, "Expense category saved")} onDeleteCategory={(id) => mutate("deleteExpenseCategory", { id }, "Expense category deleted")} onUser={() => setModal({ kind: "user" })} onUpdateUser={(id) => setModal({ kind: "user", id })} /> : null}
          </div>
        </div>
      </main>

      {viewedInvoice && <EntryPopup wide title={`${viewedInvoice.number} · ${customerName(data.customers, viewedInvoice.customerId)}`} busy={false} onClose={() => peeked ? setPeekInvoice(null) : goTo("invoices")}>
        <DocumentView kind="invoice" doc={viewedInvoice} customerName={customerName(data.customers, viewedInvoice.customerId)} lines={invoiceItemsByInvoice.get(viewedInvoice.id) || []} itemName={catalogName}
          actions={<>
            <button className={primaryButton} onClick={() => void outputDocument(viewedInvoice, "print")}>Print invoice</button>
            <button className={secondaryButton} onClick={() => void outputDocument(viewedInvoice, "download")}>Download PDF</button>
            <button className={secondaryButton} onClick={() => void outputDocument(viewedInvoice, "png")}>Download PNG</button>
            {viewedInvoice.status !== "void" && <button disabled={busy} className={secondaryButton} onClick={() => void copyCustomerLink("invoices", viewedInvoice)}>Copy customer link</button>}
            {viewedInvoice.status !== "void" && <button disabled={busy} className={secondaryButton} onClick={() => void copyReadyMessage(viewedInvoice.id)}>Copy pickup message</button>}
            {!["paid", "void"].includes(viewedInvoice.status) && <button className={secondaryButton} onClick={() => setModal({ kind: "payment", invoiceId: viewedInvoice.id })}>Add payment</button>}
            <button className={secondaryButton} onClick={() => void openHistory(viewedInvoice.id)}>Payment history</button>
            {viewedInvoice.status !== "void" && <button className={secondaryButton} onClick={() => { setPeekInvoice(null); goTo("invoices"); setModal({ kind: "invoice", id: viewedInvoice.id }); }}>Edit invoice</button>}
          </>}>
          {error && !modal && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {shared?.id === viewedInvoice.id && <SharedLinkBox link={shared.link} copied={shared.copied} what="invoice" />}
        </DocumentView>
      </EntryPopup>}
      {viewedQuote && <EntryPopup wide title={`${viewedQuote.number} · ${customerName(data.customers, viewedQuote.customerId)}`} busy={false} onClose={() => goTo("quotes")}>
        <DocumentView kind="quote" doc={viewedQuote} customerName={customerName(data.customers, viewedQuote.customerId)} lines={quoteItemsByQuote.get(viewedQuote.id) || []} itemName={catalogName}
          actions={<>
            <button className={primaryButton} onClick={() => void outputDocument(viewedQuote, "print")}>Print quote</button>
            <button className={secondaryButton} onClick={() => void outputDocument(viewedQuote, "download")}>Download PDF</button>
            <button className={secondaryButton} onClick={() => void outputDocument(viewedQuote, "png")}>Download PNG</button>
            <button disabled={busy} className={secondaryButton} onClick={() => void copyCustomerLink("quotes", viewedQuote)}>Copy customer link</button>
            {!viewedQuote.convertedInvoiceId && <>
              {viewedQuote.status !== "declined" && <button disabled={busy} className={secondaryButton} onClick={() => void mutate("convertQuote", { id: viewedQuote.id }, "Quote converted into an invoice")}>Convert to invoice</button>}
              {viewedQuote.status !== "approved" && <button disabled={busy} className={secondaryButton} onClick={() => void mutate("saveQuote", quotePayload(data, viewedQuote.id, "approved"), "Quote approved")}>Approve quote</button>}
              <button className={secondaryButton} onClick={() => { goTo("quotes"); setModal({ kind: "quote", id: viewedQuote.id }); }}>Edit quote</button>
            </>}
          </>}>
          {viewedQuote.convertedInvoiceId && (() => {
            const converted = data.invoices.find((entry) => entry.id === viewedQuote.convertedInvoiceId);
            return converted ? <p className="text-sm">Converted to invoice <button className="font-semibold text-blue-700 hover:underline" onClick={() => goTo("invoices", converted.number)}>{converted.number}</button>.</p> : null;
          })()}
          {error && !modal && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {shared?.id === viewedQuote.id && <SharedLinkBox link={shared.link} copied={shared.copied} what="quote" />}
        </DocumentView>
      </EntryPopup>}
      {modal?.kind === "customer" ? <Modal title={modal.id ? "Edit customer" : "New customer"} onClose={() => setModal(null)}><CustomerForm customer={data.customers.find((entry) => entry.id === modal.id)} busy={busy} onSave={(payload) => mutate("saveCustomer", payload, modal.id ? "Customer updated" : "Customer created")} /></Modal> : null}
      {modal?.kind === "item" ? <Modal title={modal.id ? "Edit item" : "New item"} onClose={() => setModal(null)}><ItemForm item={data.items.find((entry) => entry.id === modal.id)} catalog={data.items} busy={busy} onSave={(payload) => mutate("saveItem", payload, modal.id ? "Item updated" : "Item created")} /></Modal> : null}
      {modal?.kind === "quote" ? <Modal title={modal.id ? "Edit quote" : "New quote"} onClose={() => setModal(null)}><DocumentForm createEntry={createEntry} error={error} key={`quote-${modal.id || "new"}`} kind="quote" document={data.quotes.find((entry) => entry.id === modal.id)} data={data} sourceLines={modal.id ? quoteItemsByQuote.get(modal.id) || [] : []} busy={busy} onSave={(payload) => mutate("saveQuote", payload, modal.id ? "Quote updated" : "Quote created")} /></Modal> : null}
      {modal?.kind === "invoice" && (
        <Modal title={template ? `Duplicate ${template.number}` : modal.id ? "Edit invoice" : "New invoice"} onClose={() => setModal(null)}>
          <DocumentForm onOpened={() => void reloadSnapshot()} createEntry={createEntry} error={error} key={modal.id || modal.copyId || "new"} kind="invoice" data={data}
            document={template ? { ...template, id: "", number: "", status: "draft", paidAmount: 0, rewardDiscount: 0, pickupDate: "", pickupBranch: "", orderProgress: "Queued", quoteId: null, invoiceDate: today(), dueDate: dueInThirtyDays() }
              : data.invoices.find((entry) => entry.id === modal.id)}
            sourceLines={invoiceItemsByInvoice.get(modal.id || modal.copyId || "") || []} busy={busy}
            onSave={(payload) => mutate("saveInvoice", payload, createdMessage(payload, modal.id ? "Invoice updated" : "Invoice created"))}
            onOpenLinked={(next, ref) => { setModal(null); goTo(next, ref); }} />
        </Modal>
      )}
      {historyInvoice && modal?.kind === "history" && (
        <Modal title={`Payment history · ${historyInvoice.number}`} onClose={() => setModal(null)}>
          <PaymentHistory invoice={historyInvoice} payments={modal.payments} />
        </Modal>
      )}
      {modal?.kind === "payment" ? <Modal title="Record payment" onClose={() => setModal(null)}><PaymentForm invoice={data.invoices.find((entry) => entry.id === modal.invoiceId)!} customer={customerById.get(data.invoices.find((entry) => entry.id === modal.invoiceId)?.customerId || "")} busy={busy} onSave={(payload) => mutate("recordPayment", payload, "Payment recorded")} /></Modal> : null}
      {modal?.kind === "expense" ? <Modal title={modal.id ? "Edit expense" : "New expense"} onClose={() => setModal(null)}><ExpenseForm expense={data.expenses.find((entry) => entry.id === modal.id)} categories={data.expenseCategories} busy={busy} error={error}
        createCategory={(name) => new Promise<string | null>((resolve) => { void mutate("saveExpenseCategory", { name }, "Category created", (_snapshot, id) => resolve(id)).then((saved) => { if (!saved) resolve(null); }); })} onSave={(payload) => mutate("saveExpense", payload, modal.id ? "Expense updated" : "Expense recorded")} /></Modal> : null}
      {readyText && <Modal title="Pickup message" onClose={() => setReadyText(null)}><div className="space-y-3"><p className="text-sm text-slate-600">Copying was blocked by the browser. Select the message and copy it.</p>
        <textarea readOnly rows={9} className={inputClass} value={readyText} onFocus={event => event.currentTarget.select()} />
        <div className="flex justify-end"><button className={primaryButton} onClick={() => void copyText(readyText).then(ok => { if (ok) { setReadyText(null); setNotice("Pickup message copied."); window.setTimeout(() => setNotice(null), 3200); } })}>Copy</button></div></div></Modal>}
      {modal?.kind === "user" ? <Modal title={modal.id ? "Edit user" : "Add team member"} onClose={() => setModal(null)}><UserForm branches={data.branches} user={data.users.find((entry) => entry.id === modal.id)} busy={busy} onSave={(payload) => mutate("saveUser", payload, modal.id ? "User updated" : "Team member added")} /></Modal> : null}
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

// "Today" at a glance: pickups due (and late), cards being made, payments received today and low stock.
// Cards and inventory are not in the app snapshot, so they are fetched here; if either fails, its list stays hidden.
type TodayCard = { id: string; customerId: string; invoiceId: string | null; stage: string };
type TodayStock = { id: string; name: string; unit: string; quantity: number; lowStock: number };
function TodayPanel({ liveKey, data, todayKey, setView, onFocus }: { liveKey: number; data: AppSnapshot; todayKey: string; setView: (view: View) => void; onFocus: (label: string, ids: string[]) => void }) {
  const [cards, setCards] = useState<TodayCard[] | null>(null);
  const [stock, setStock] = useState<TodayStock[] | null>(null);
  useEffect(() => {
    let live = true;
    const load = <T,>(url: string, pick: (body: Record<string, unknown>) => T, set: (value: T) => void) =>
      fetch(url).then(response => response.ok ? response.json() : null).then(body => { if (live && body) set(pick(body)); }).catch(() => undefined);
    load("/api/production", body => (body.cards ?? []) as TodayCard[], setCards);
    load("/api/inventory", body => (body.items ?? []) as TodayStock[], setStock);
    return () => { live = false; };
  }, [liveKey]);
  const live = data.invoices.filter(invoice => invoice.status !== "void" && invoice.orderProgress !== "Picked up");
  const pickups = live.filter(invoice => invoice.pickupDate && String(invoice.pickupDate) <= todayKey)
    .sort((a, b) => String(a.pickupDate).localeCompare(String(b.pickupDate)));
  const making = (cards ?? []).filter(card => card.stage === "In production");
  const paidToday = data.payments.filter(payment => payment.paymentDate === todayKey);
  const low = (stock ?? []).filter(item => item.quantity <= 0 || item.quantity <= item.lowStock)
    .sort((a, b) => a.quantity - b.quantity);
  const invoiceOf = new Map(data.invoices.map(invoice => [invoice.id, invoice]));
  const who = (customerId?: string | null) => customerId ? customerName(data.customers, customerId) : "—";
  const shown = 4;
  const more = (count: number) => count > shown ? <li className="px-3 py-1.5 text-xs font-semibold text-slate-400">and {count - shown} more</li> : null;
  const box = (title: string, icon: ReactNode, count: number, total: string | null, action: () => void, body: ReactNode, empty: string, alert = false) =>
    <article className="flex min-w-0 flex-col rounded-2xl bg-white shadow-sm ring-1 ring-brand/12">
      <button type="button" onClick={action} className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 text-left hover:bg-slate-50">
        {icon}<span className="min-w-0 flex-1"><span className="block text-sm font-bold text-slate-900">{title}</span>{total && <span className="block text-xs font-semibold text-slate-500">{total}</span>}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${count ? (alert ? "bg-rose-50 text-rose-700" : "bg-brand-tint text-brand-strong") : "bg-slate-100 text-slate-400"}`}>{count}</span>
      </button>
      {count ? <ul className="py-1 text-sm">{body}</ul> : <p className="px-4 py-3 text-sm text-slate-400">{empty}</p>}
    </article>;
  const row = (key: string, main: string, side: ReactNode, onClick: () => void) => <li key={key}>
    <button type="button" onClick={onClick} className="flex w-full items-center justify-between gap-2 px-4 py-1.5 text-left hover:bg-slate-50">
      <span className="min-w-0 truncate font-semibold text-slate-700">{main}</span><span className="shrink-0 text-xs">{side}</span>
    </button></li>;
  const lateCount = pickups.filter(invoice => String(invoice.pickupDate) < todayKey).length;
  return <section aria-label="Today">
    <h2 className="mb-2 flex items-center gap-2 font-bold text-slate-900"><Sun size={17} className="text-amber-500" /> Today <span className="text-sm font-medium text-slate-400">{displayDate(todayKey)}</span></h2>
    <div className="stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {box("Pickups due", <CalendarDays size={17} className="text-amber-600" />, pickups.length, lateCount ? `${lateCount} late` : null,
        () => onFocus("Pickups due today or late", pickups.map(i => i.id)),
        <>{pickups.slice(0, shown).map(invoice => row(invoice.id, who(invoice.customerId),
          String(invoice.pickupDate) < todayKey ? <span className="font-bold text-rose-700">Late · {displayDate(String(invoice.pickupDate))}</span> : <span className="font-semibold text-amber-700">Today</span>,
          () => onFocus(invoice.number, [invoice.id])))}{more(pickups.length)}</>, "Nothing to hand over today.", lateCount > 0)}
      {box("In production", <Hammer size={17} className="text-brand-strong" />, making.length, null, () => setView("production"),
        <>{making.slice(0, shown).map(card => row(card.id, who(card.customerId), <span className="text-slate-500">{card.invoiceId ? invoiceOf.get(card.invoiceId)?.number ?? "" : ""}</span>, () => setView("production")))}{more(making.length)}</>,
        cards === null ? "Loading…" : "No cards in production.")}
      {box("Payments today", <ReceiptText size={17} className="text-emerald-600" />, paidToday.length, paidToday.length ? money(paidToday.reduce((sum, p) => sum + p.amount, 0)) : null, () => setView("payments"),
        <>{paidToday.slice(0, shown).map(payment => { const invoice = invoiceOf.get(payment.invoiceId);
          return row(payment.id, who(invoice?.customerId), <span className="font-semibold text-emerald-700">{money(payment.amount)} · {payment.method}</span>, () => invoice ? onFocus(invoice.number, [invoice.id]) : setView("payments")); })}{more(paidToday.length)}</>,
        "No payments yet today.")}
      {box("Low stock", <PackageX size={17} className="text-rose-600" />, low.length, null, () => setView("inventory"),
        <>{low.slice(0, shown).map(item => row(item.id, item.name, <span className="font-bold text-rose-700">{item.quantity <= 0 ? "Out" : `${Number(item.quantity.toFixed(2))} ${item.unit} left`}</span>, () => setView("inventory")))}{more(low.length)}</>,
        stock === null ? "Loading…" : "Everything is stocked.", true)}
    </div>
  </section>;
}

function Dashboard({ liveKey, data, period, setPeriod, setView, onFocus, onNewOrder, onNewExpense }: { liveKey: number; data: AppSnapshot; period: Period; setPeriod: (period: Period) => void; setView: (view: View) => void; onFocus: (label: string, ids: string[]) => void; onNewOrder: () => void; onNewExpense: () => void }) {
  const isAdmin = data.member.role === "admin";
  const now = new Date();
  const todayKey = now.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const dayKey = (offset: number) => {
    const date = new Date(`${todayKey}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  };
  const weekday = new Date(`${todayKey}T00:00:00Z`).getUTCDay();
  const rangeStart = period === "daily" ? todayKey : period === "weekly" ? dayKey(-((weekday + 6) % 7))
    : period === "monthly" ? `${todayKey.slice(0, 7)}-01` : `${todayKey.slice(0, 4)}-01-01`;
  const periodNames: Record<Period, string> = { daily: "Today", weekly: "This week", monthly: "This month", yearly: "This year" };
  const included = (value: string) => value.slice(0, 10) >= rangeStart && value.slice(0, 10) <= todayKey;
  const sales = isAdmin ? data.invoices.filter((invoice) => invoice.status !== "void" && included(invoice.invoiceDate)).reduce((sum, invoice) => sum + invoice.total, 0) : 0;
  const receipts = data.payments.filter((payment) => included(payment.paymentDate)).reduce((sum, payment) => sum + payment.amount, 0);
  const expenses = data.expenses.filter((expense) => included(expense.expenseDate)).reduce((sum, expense) => sum + expense.amount, 0);
  const cashOnHand = isAdmin ? 0 :
    data.payments.filter(handCash).reduce((sum, payment) => sum + payment.amount, 0) -
    data.expenses.reduce((sum, expense) => sum + expense.amount, 0) - (data.handedOver[data.member.id] ?? 0);
  // Same figure each staff member sees on their own dashboard: the cash payments they recorded minus all their expenses,
  // less what they handed over in weekly closings.
  const staffCash = isAdmin ? data.users.filter(user => user.role !== "admin").map(user => {
    const received = data.payments.filter(p => p.createdBy === user.id && handCash(p)).reduce((sum, p) => sum + p.amount, 0);
    const spent = data.expenses.filter(e => e.createdBy === user.id).reduce((sum, e) => sum + e.amount, 0);
    const handed = data.handedOver[user.id] ?? 0;
    return { id: user.id, name: user.name, branchId: user.branchId ?? "", inactive: user.status !== "active", received, spent, handed, onHand: received - spent - handed };
  }).filter(row => !row.inactive || row.onHand !== 0) : [];
  // Staff cash grouped by the branch each person works at; anyone without a branch is listed last.
  const branchCash = [...data.branches.map(branch => ({ id: branch.id, name: branch.name })), { id: "", name: "No branch" }]
    .map(branch => {
      const rows = staffCash.filter(row => row.branchId === branch.id || (!branch.id && !data.branches.some(b => b.id === row.branchId)));
      return { ...branch, rows, received: rows.reduce((sum, row) => sum + row.received, 0), spent: rows.reduce((sum, row) => sum + row.spent, 0), handed: rows.reduce((sum, row) => sum + row.handed, 0), onHand: rows.reduce((sum, row) => sum + row.onHand, 0) };
    })
    .filter(branch => branch.rows.length);
  const cards = [
    { label: isAdmin ? "Sales" : "Cash on hand", value: isAdmin ? sales : cashOnHand, periodLabel: isAdmin ? period : "All time", note: isAdmin ? "Issued invoices" : "Your cash receipts minus expenses and cash handed over", amountColor: "text-slate-900", color: "text-brand-strong bg-brand-tint", icon: CircleDollarSign },
    { label: "Receipts", value: receipts, note: "Payments received", amountColor: "text-sky-700", color: "text-sky-700 bg-sky-50", icon: ReceiptText },
    { label: "Expenses", value: expenses, note: "Money out", amountColor: "text-rose-700", color: "text-rose-700 bg-rose-50", icon: WalletCards },
  ];
  const year = Number(now.toLocaleDateString("en-US", { year: "numeric", timeZone: "Asia/Manila" }));
  const months = Array.from({ length: 12 }, (_, month) => {
    const date = new Date(year, month, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    return { key, label: new Intl.DateTimeFormat("en", { month: "short" }).format(date) };
  });
  const bars = months.map((month) => ({
    ...month,
    sales: isAdmin ? data.invoices.filter((entry) => entry.status !== "void" && entry.invoiceDate.startsWith(month.key)).reduce((sum, entry) => sum + entry.total, 0) : 0,
    receipts: data.payments.filter((entry) => entry.paymentDate.startsWith(month.key)).reduce((sum, entry) => sum + entry.amount, 0),
    expenses: data.expenses.filter((entry) => entry.expenseDate.startsWith(month.key)).reduce((sum, entry) => sum + entry.amount, 0),
  }));
  const graphMax = Math.max(1, ...bars.flatMap((entry) => [entry.sales, entry.receipts, entry.expenses]));
  const pendingQuotes = data.quotes.filter((entry) => ["draft", "sent"].includes(entry.status)).length;
  const balanceOf = (invoice: Invoice) => Math.max(0, invoice.total - invoice.paidAmount);
  const live = data.invoices.filter(invoice => invoice.status !== "void");
  const unpaid = live.filter(invoice => balanceOf(invoice) > 0);
  const waiting = live.filter(invoice => invoice.orderProgress !== "Picked up");
  const withPickup = waiting.filter(invoice => invoice.pickupDate)
    .sort((a, b) => String(a.pickupDate).localeCompare(String(b.pickupDate)));
  const overdue = unpaid.filter(invoice => invoice.status === "overdue" || (!!invoice.dueDate && invoice.dueDate < todayKey));
  const work = [
    { label: "Late pickups", list: withPickup.filter(i => String(i.pickupDate) < todayKey), alert: true },
    { label: "Pickup today", list: withPickup.filter(i => i.pickupDate === todayKey) },
    { label: "Pickup tomorrow", list: withPickup.filter(i => i.pickupDate === dayKey(1)) },
    ...orderStages.slice(0, -1).map(stage => ({ label: stage as string, list: live.filter(i => i.orderProgress === stage) })),
    { label: "Ready but unpaid", list: unpaid.filter(i => i.orderProgress === "Ready for pickup"), alert: true },
    ...(isAdmin ? [{ label: "Overdue payments", list: overdue, alert: true }] : []),
  ];
  const upcoming = withPickup.slice(0, 8);
  const moneyCards = [
    ...cards.map(card => ({ ...card, periodLabel: card.periodLabel === "All time" ? card.periodLabel : periodNames[period] })),
    ...(isAdmin ? [{ label: "Receivables", value: unpaid.reduce((sum, i) => sum + balanceOf(i), 0), note: `${unpaid.length} unpaid`, periodLabel: "All time", amountColor: "text-amber-700", color: "text-amber-700 bg-amber-50", icon: WalletCards }] : []),
  ];
  return <div className="space-y-5">
    <section className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
      <h1 className="text-2xl font-bold tracking-tight text-slate-900">Good day, {data.member.name.split(" ")[0]}.</h1>
      <div className="flex flex-wrap gap-2">
        <button onClick={onNewOrder} className={primaryButton}><Plus size={16} /> New order</button>
        <button onClick={() => onFocus("Unpaid invoices (open ⋯ then Add payment)", unpaid.map(i => i.id))} className={secondaryButton}>Record payment</button>
        <button onClick={onNewExpense} className={secondaryButton}>New expense</button>
      </div>
    </section>
    <TodayPanel liveKey={liveKey} data={data} todayKey={todayKey} setView={setView} onFocus={onFocus} />
    <section aria-label="Today's work">
      <h2 className="mb-2 font-bold text-slate-900">Today&apos;s work</h2>
      <div className="stagger grid grid-cols-2 gap-3 md:grid-cols-4">{work.map(tile => (
        <button key={tile.label} disabled={!tile.list.length} onClick={() => onFocus(tile.label, tile.list.map(i => i.id))}
          className="rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-brand/12 transition enabled:hover:-translate-y-0.5 enabled:hover:shadow-md enabled:hover:ring-slate-400 enabled:active:translate-y-0">
          <span className={`block text-2xl font-bold ${tile.alert && tile.list.length ? "text-rose-700" : tile.list.length ? "text-slate-900" : "text-slate-300"}`}>{tile.list.length}</span>
          <span className="text-sm font-semibold text-slate-600">{tile.label}</span>
        </button>))}
      </div>
      {isAdmin && pendingQuotes > 0 && <button onClick={() => setView("quotes")} className="mt-2 text-sm font-semibold text-brand hover:underline">{pendingQuotes} pending quote{pendingQuotes === 1 ? "" : "s"}</button>}
    </section>
    <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-brand/12">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3"><h2 className="font-bold text-slate-900">Upcoming pickups</h2><button onClick={() => setView("invoices")} className="text-sm font-bold text-brand-strong">All invoices</button></div>
      {upcoming.length ? <ul className="divide-y divide-slate-100">{upcoming.map(invoice => <li key={invoice.id}>
        <button onClick={() => onFocus(invoice.number, [invoice.id])} className="flex w-full flex-wrap items-center justify-between gap-2 px-5 py-3 text-left text-sm hover:bg-slate-50">
          <span className="min-w-0"><strong className="block truncate text-slate-800">{customerName(data.customers, invoice.customerId)}</strong><span className="text-xs text-slate-500">{invoice.number} · {invoice.orderProgress}</span></span>
          <span className="text-right"><strong className={String(invoice.pickupDate) < todayKey ? "block text-rose-700" : "block text-slate-800"}>{displayDate(String(invoice.pickupDate))}</strong><span className="text-xs text-slate-500">Balance {money(balanceOf(invoice))}</span></span>
        </button></li>)}</ul>
      : <p className="p-5 text-sm text-slate-500">No scheduled pickups. Set a pickup date on an order to see it here.</p>}
    </section>
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-slate-900">{isAdmin ? "Money" : "Your cash flow"}</h2>
        <div className="inline-flex rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200">{(["daily", "weekly", "monthly", "yearly"] as Period[]).map(option => <button key={option} onClick={() => setPeriod(option)} className={`rounded-lg px-3 py-1.5 text-xs font-bold ${period === option ? "bg-brand text-white" : "text-slate-500"}`}>{periodNames[option]}</button>)}</div>
      </div>
      <div className={`stagger grid grid-cols-2 gap-3 ${isAdmin ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>{moneyCards.map(card => <article key={card.label} className="min-w-0 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-brand/12">
        <p className="text-sm font-semibold text-slate-500">{card.label}</p>
        <p className={`mt-1 break-words text-xl font-bold ${card.amountColor}`}>{dashboardMoney(card.value)}</p>
        <p className="mt-1 text-xs text-slate-400">{card.note} · {card.periodLabel}</p>
      </article>)}</div>
    </section>
    {isAdmin && staffCash.length > 0 && <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-brand/12">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 px-5 py-3">
        <h2 className="font-bold text-slate-900">Cash on hand by branch</h2>
        <p className="text-xs text-slate-400">Cash payments minus expenses and cash handed over</p>
      </div>
      {branchCash.map(branch => <div key={branch.id || "none"} className="border-b border-slate-100 last:border-b-0">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-brand-tint/60 px-5 py-3">
          <span className="min-w-0"><strong className="block text-sm font-bold uppercase tracking-wide text-brand-strong">{branch.name}</strong>
            <span className="text-xs text-slate-500">Cash received {money(branch.received)} · Expenses {money(branch.spent)}{branch.handed > 0 && ` · Handed over ${money(branch.handed)}`}</span></span>
          <strong className={`text-lg tabular-nums ${branch.onHand < 0 ? "text-rose-700" : "text-slate-900"}`}>{money(branch.onHand)}</strong>
        </div>
        <ul className="divide-y divide-slate-100">{branch.rows.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 pl-8 pr-5 text-sm">
          <span className="min-w-0"><strong className="block truncate text-slate-700">{row.name}{row.inactive && <span className="ml-2 text-xs font-medium text-slate-400">Inactive</span>}</strong>
            <span className="text-xs text-slate-500">Cash received {money(row.received)} · Expenses {money(row.spent)}{row.handed > 0 && ` · Handed over ${money(row.handed)}`}</span></span>
          <span className={`tabular-nums ${row.onHand < 0 ? "text-rose-700" : "text-slate-600"}`}>{money(row.onHand)}</span>
        </li>)}</ul>
      </div>)}
      {branchCash.length > 1 && <div className="flex justify-between border-t border-slate-200 bg-slate-50 px-5 py-3 text-sm font-bold text-slate-900">
        <span>All branches</span><span className="tabular-nums">{money(staffCash.reduce((sum, row) => sum + row.onHand, 0))}</span>
      </div>}
    </section>}
    <section>
      <article className="min-w-0 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-brand/12 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-bold text-slate-900">Monthly cash flow</h2><p className="mt-1 text-sm text-slate-500">{isAdmin ? "Sales, receipts, and expenses" : "Your receipts and expenses"} for {year}.</p></div><div className="flex gap-3 text-[11px] font-semibold text-slate-500">{isAdmin && <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-brand" />Sales</span>}<span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-brand-cyan" />Receipts</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-brand-pink" />Expenses</span></div></div>
        <div className="mt-7 overflow-x-auto">
          <div className="grid min-w-[30rem] grid-cols-12 gap-2">
            {bars.map((entry, month) => (
              <div key={entry.key} className="min-w-0">
                <div className="group flex h-48 items-end justify-center gap-0.5 border-b border-slate-100">
                  {([
                    ["Sales", entry.sales, "bg-brand"],
                    ["Receipts", entry.receipts, "bg-brand-cyan"],
                    ["Expenses", entry.expenses, "bg-brand-pink"],
                  ] as const).filter(([label]) => isAdmin || label !== "Sales").map(([label, amount, color]) => (
                    <div key={label} title={`${entry.label} · ${label}: ${money(amount)}`}
                      className={`bar-grow w-1/3 max-w-5 rounded-t-sm ${color}`}
                      style={{ height: `${(amount / graphMax) * 100}%`, minHeight: amount > 0 ? 2 : 0, "--bar-delay": `${month * 35}ms` } as CSSProperties} />
                  ))}
                </div>
                <p className="mt-2 text-center text-xs font-medium text-slate-500">{entry.label}</p>
              </div>
            ))}
          </div>
        </div>
      </article>
    </section>
  </div>;
}

function CustomersView({ customers, invoices, onAdd, onEdit, onDelete }: { customers: Customer[]; invoices: Invoice[]; onAdd: () => void; onEdit: (id: string) => void; onDelete: (id: string) => void }) {
  const [search, setSearch] = useState("");
  const [historyId, setHistoryId] = useState("");
  if (!customers.length) return <EmptyState title="Build your customer list" detail="Add a customer or company before creating your first quote." action={<button onClick={onAdd} className={primaryButton}><Plus size={16} /> New customer</button>} />;
  const ordersOf = (id: string) => invoices.filter(i => i.customerId === id && i.status !== "void");
  const unpaidOf = (id: string) => ordersOf(id).reduce((sum, i) => sum + Math.max(0, i.total - i.paidAmount), 0);
  const term = search.trim().toLocaleLowerCase();
  const rows = customers.filter(c => !term || [c.name, c.contactName, c.phone, c.email].join(" ").toLocaleLowerCase().includes(term));
  const history = customers.find(c => c.id === historyId);
  return <div className="min-w-0 space-y-3">
    <label className="block text-xs font-semibold">Search customers<input type="search" className={inputClass} placeholder="Name, contact, phone or email" value={search} onChange={e => setSearch(e.target.value)} /></label>
    {rows.length ? <ListTable swipeable label="Customers" rows={rows} columns={[
      { label: "Customer", value: c => c.name, render: c => <button className="font-semibold text-blue-700 hover:underline" onClick={() => setHistoryId(c.id)}>{c.name}</button> },
      { label: "Contact", value: c => [c.contactName, c.phone || c.email].filter(Boolean).join(" · ") },
      { label: "Orders", value: c => ordersOf(c.id).length, numeric: true },
      { label: "Unpaid balance", value: c => unpaidOf(c.id), render: c => money(unpaidOf(c.id)), numeric: true },
      { label: "Status", value: c => c.isActive ? "Active" : "Archived" },
    ]} actions={c => <ListActions label={`Actions for ${c.name}`} options={[
      { label: "Order history", run: () => setHistoryId(c.id) },
      { label: "Edit customer", run: () => onEdit(c.id) },
      { label: "Delete customer", danger: true, run: () => { if (window.confirm(`Delete ${c.name}?`)) onDelete(c.id); } },
    ]} />} /> : <p role="status" className="text-sm">No customers match.</p>}
    {history && <EntryPopup title={`Orders · ${history.name}`} busy={false} onClose={() => setHistoryId("")} wide>
      <p className="mb-3 text-sm font-semibold">Unpaid balance · {money(unpaidOf(history.id))}</p>
      {ordersOf(history.id).length ? <ul className="divide-y divide-slate-200">{ordersOf(history.id).map(i => <li key={i.id} className="flex justify-between gap-3 py-3 text-sm">
        <span><strong className="block">{i.number}</strong><span className="text-xs text-slate-500">{displayDate(i.invoiceDate)} · {i.orderProgress} · {i.status.replace("_", " ")}</span></span>
        <span className="text-right"><strong className="block">{money(i.total)}</strong><span className="text-xs text-slate-500">Balance {money(Math.max(0, i.total - i.paidAmount))}</span></span>
      </li>)}</ul> : <p className="text-sm text-slate-600">No orders yet.</p>}
    </EntryPopup>}
  </div>;
}

function ItemsView({ items, onAdd, onEdit, onDelete }: { items: Item[]; onAdd: () => void; onEdit: (id: string) => void; onDelete: (id: string) => void }) {
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [type, setType] = useState("");
  const types = itemTypes(items);
  const term = search.trim().toLocaleLowerCase();
  const rows = items.filter(i => (showArchived || i.isActive) && (!type || i.itemType.trim() === type) && (!term || [i.name, i.itemType, i.description].join(" ").toLocaleLowerCase().includes(term)));
  if (!items.length) return <EmptyState title="Add your first item" detail="Items and services make quotes and invoices much faster to prepare." action={<button onClick={onAdd} className={primaryButton}><Plus size={16} /> New item</button>} />;
  return <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-end gap-3">
      <label className="min-w-[min(100%,18rem)] flex-[1_1_18rem] text-xs font-semibold">Search items<input type="search" className={inputClass} placeholder="Name, type or description" value={search} onChange={e => setSearch(e.target.value)} /></label>
      {types.length > 0 && <label className="text-xs font-semibold">Type<select className={inputClass} value={type} onChange={e => setType(e.target.value)}><option value="">All types</option>{types.map(entry => <option key={entry} value={entry}>{entry}</option>)}</select></label>}
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} />Show archived</label>
    </div>
    <ListTable swipeable label="Items" rows={rows} columns={[
    { label: "Item name", value: i => i.name, render: i => <button className="font-semibold text-blue-700 hover:underline" onClick={() => onEdit(i.id)}>{i.name}</button> },
    { label: "Type", value: i => i.itemType },
    { label: "Description", value: i => i.description },
    { label: "Stock", value: i => i.tracksStock ? i.stockQuantity : -1, render: i => i.tracksStock ? <span className={i.stockQuantity > 0 ? "font-semibold text-slate-900" : "font-semibold text-rose-600"}>{i.stockQuantity > 0 ? i.stockQuantity.toLocaleString("en-PH") : i.stockQuantity < 0 ? `Out of stock (${i.stockQuantity})` : "Out of stock"}</span> : <span className="text-slate-400">—</span>, numeric: true },
    { label: "Unit", value: i => i.unit },
    { label: "Selling price", value: i => i.sellingPrice, render: i => money(i.sellingPrice), numeric: true },
    { label: "Status", value: i => i.isActive ? "Active" : "Archived", render: i => <span className={i.isActive ? "text-emerald-700" : "text-slate-500"}>{i.isActive ? "Active" : "Archived"}</span> },
  ]} actions={i => <ListActions label={`Actions for ${i.name}`} options={[
    { label: "Edit item", run: () => onEdit(i.id) },
    { label: "Delete item", danger: true, run: () => { if (window.confirm(`Delete ${i.name}?`)) onDelete(i.id); } },
  ]} />} />
    {!rows.length && <p role="status" className="text-sm">No items match.</p>}
  </div>;
}

function QuotesView({ onView, onCopyLink, quotes, customers, onAdd, onEdit, onDelete, onApprove, onConvert, onPrint, onDownload }: { onView: (number: string) => void; onCopyLink: (quote: Quote) => Promise<boolean>; quotes: Quote[]; customers: Map<string, Customer>; onAdd: () => void; onEdit: (id: string) => void; onDelete: (id: string) => void; onApprove: (id: string) => void; onConvert: (id: string) => void; onPrint: (id: string) => void; onDownload: (id: string, format?: "pdf" | "png") => void }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const term = search.trim().toLocaleLowerCase();
  const statusOf = (q: Quote) => q.convertedInvoiceId ? "converted" : q.status;
  const rows = quotes.filter(q => (!status || statusOf(q) === status) && (!term || [q.number, q.subject, customers.get(q.customerId)?.name].join(" ").toLocaleLowerCase().includes(term)));
  if (!quotes.length) return <EmptyState title="No quotes yet" detail="Quotes can be marked approved by your team, then converted into an invoice." action={<button onClick={onAdd} className={primaryButton}><Plus size={16} /> New quote</button>} />;
  return <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-[min(100%,18rem)] flex-[1_1_18rem] text-xs font-semibold">Search quotes<input type="search" className={inputClass} placeholder="Customer, quote number or subject" value={search} onChange={e => setSearch(e.target.value)} /></label>
      <label className="text-xs font-semibold">Status<select className={inputClass} value={status} onChange={e => setStatus(e.target.value)}><option value="">All</option>{["draft", "sent", "approved", "declined", "converted"].map(v => <option key={v} value={v}>{v}</option>)}</select></label>
    </div>
    <ListTable swipeable label="Quotes" rows={rows} newestFirst columns={[
    { label: "Date", value: q => q.quoteDate, render: q => displayDate(q.quoteDate) },
    { label: "Quote #", value: q => q.number, render: q => <button className="whitespace-nowrap font-semibold text-blue-700 hover:underline" onClick={() => onView(q.number)}>{q.number}</button> },
    { label: "Customer name", value: q => customers.get(q.customerId)?.name || "Deleted customer" },
    { label: "Subject", value: q => q.subject },
    { label: "Status", value: q => q.convertedInvoiceId ? "converted" : q.status, render: q => <span className={`text-xs font-bold ${quoteStatusColor[statusOf(q)] ?? "text-slate-600"}`}>{statusLabel(statusOf(q))}</span> },
    { label: "Subtotal", value: q => q.subtotal, render: q => money(q.subtotal), numeric: true },
    { label: "Discount", value: q => documentTotals(q.subtotal, q.discountType, q.discountValue).discountAmount,
      render: q => money(documentTotals(q.subtotal, q.discountType, q.discountValue).discountAmount), numeric: true },
    { label: "Quote amount", value: q => q.total, render: q => money(q.total), numeric: true },
  ]} actions={q => <ListActions label={`Actions for ${q.number}`} onCopyLink={() => onCopyLink(q)} options={[
    { label: "View quote", run: () => onView(q.number) },
    { label: "Print quote", run: () => onPrint(q.id) },
    { label: "Download PDF", run: () => onDownload(q.id) },
      { label: "Download PNG", run: () => onDownload(q.id, "png") },
    ...(!q.convertedInvoiceId ? [
      ...(q.status !== "declined" ? [{ label: "Convert to invoice", run: () => onConvert(q.id) }] : []),
      ...(q.status !== "approved" ? [{ label: "Approve quote", run: () => onApprove(q.id) }] : []),
      { label: "Edit quote", run: () => onEdit(q.id) },
      { label: "Delete quote", danger: true, run: () => { if (window.confirm(`Delete ${q.number}?`)) onDelete(q.id); } },
    ] : []),
  ]} />} />
    {!rows.length && <p role="status" className="text-sm">No quotes match.</p>}
  </div>;
}

const orderStageColors: Record<(typeof orderStages)[number] | "Untracked", string> = {
  Untracked: "text-slate-500",
  Queued: "text-orange-600",
  Ready: "text-green-600",
  "In production": "text-blue-700",
  "Ready for pickup": "text-violet-700",
  "Picked up": "text-sky-600",
};

function orderStageColor(stage: string) {
  return Object.hasOwn(orderStageColors, stage)
    ? orderStageColors[stage as keyof typeof orderStageColors]
    : orderStageColors.Untracked;
}

const invoiceCollator = new Intl.Collator("en-PH", { sensitivity: "base", numeric: true });

const DEFAULT_INVOICE_SORT: { key: InvoiceColumn; ascending: boolean } = { key: "invoiceDate", ascending: false };
function invoiceSort(value: unknown) {
  const sort = value as { key?: unknown; ascending?: unknown } | null;
  return sort && allInvoiceColumns.includes(sort.key as InvoiceColumn) && typeof sort.ascending === "boolean"
    ? { key: sort.key as InvoiceColumn, ascending: sort.ascending } : undefined;
}
function knownColumns(value: unknown) {
  const columns = Array.isArray(value) ? allInvoiceColumns.filter(key => value.includes(key)) : [];
  return columns.length ? columns : undefined;
}

// Column lists saved before "Pickup location" existed get it added after the pickup date.
function withPickupLocation(columns: InvoiceColumn[] | null) {
  if (!columns || columns.includes("pickupBranch")) return columns;
  const at = columns.indexOf("pickupDate");
  return at < 0 ? [...columns, "pickupBranch" as const] : [...columns.slice(0, at + 1), "pickupBranch" as const, ...columns.slice(at + 1)];
}

function InvoicesView({ branches, onReadyMessage, onView, onCopyLink, focus, onClearFocus, savedColumns, archived, admin, busy, onArchive, onStage, onMarkSent, onDuplicate, onHistory, invoices, customers, onAdd, onEdit, onDelete, onVoid, onPayment, onPrint, onDownload }: {
  branches: string[];
  onReadyMessage: (id: string) => void;
  onView: (number: string) => void;
  onCopyLink: (invoice: Invoice) => Promise<boolean>;
  focus: { label: string; ids: string[] } | null; onClearFocus: () => void;
  savedColumns: InvoiceColumn[] | null;
  archived: number[]; admin: boolean; busy: boolean;
  onStage: (invoice: Invoice, stage: string) => void;
  onArchive: (year: number, close: boolean) => void;
  onMarkSent: (id: string) => void; onDuplicate: (id: string) => void; onHistory: (id: string) => void; invoices: Invoice[]; customers: Map<string, Customer>; onAdd: () => void; onEdit: (id: string) => void; onDelete: (id: string) => void; onVoid: (id: string) => void; onPayment: (id: string) => void; onPrint: (id: string) => void; onDownload: (id: string, format?: "pdf" | "png") => void }) {
  // Columns and sorting are remembered in this browser only. Columns saved to the account earlier are the
  // starting point until they are changed here. Columns that no longer exist are ignored.
  const [olderColumns] = useLocalSetting<InvoiceColumn[] | null>("teknolikha.invoices.columns", null, knownColumns);
  const [localColumns, setLocalColumns] = useLocalSetting<InvoiceColumn[] | null>("teknolikha.invoices.columns.v2", null, knownColumns);
  const known = (localColumns ?? withPickupLocation(olderColumns ?? savedColumns))?.filter(key => allInvoiceColumns.includes(key));
  const selected = validInvoiceColumns(known) ? known : allInvoiceColumns;
  const visibleColumns = invoiceColumns.filter(([key]) => selected.includes(key));
  const [draftColumns, setDraftColumns] = useState<InvoiceColumn[] | null>(null);
  // Opens on unpaid invoices; a list picked on the dashboard is shown in full.
  const [filter, setFilter] = useState(focus ? "all" : "unpaid");
  const [requestedSort, setSort] = useLocalSetting("teknolikha.invoices.sort", DEFAULT_INVOICE_SORT, invoiceSort);
  const sort = selected.includes(requestedSort.key) ? requestedSort : { key: visibleColumns[0][0], ascending: true };
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState("active");
  const [stage, setStage] = useState("");
  // "" = every location, "none" = invoices with no pickup location set.
  const [location, setLocation] = useState("");
  const locations = [...new Set([...branches, ...invoices.map(invoice => invoice.pickupBranch).filter(Boolean)])].sort();
  const years = [...new Set([...archived, ...invoices.map(i => Number(i.invoiceDate.slice(0, 4)))])].sort((a,b) => b-a);
  const selectedYear = Number(scope);
  const isArchived = archived.includes(selectedYear);
  const term = search.trim().toLocaleLowerCase();

  const nameOf = (invoice: Invoice) => customers.get(invoice.customerId)?.name || "Deleted customer";
  const balanceOf = (invoice: Invoice) => Math.max(0, invoice.total - invoice.paidAmount);
  const filtered = invoices.filter(invoice =>
    (!focus || focus.ids.includes(invoice.id)) &&
    (scope === "all" || (scope === "active" ? isActiveOrder(invoice, archived) : invoice.invoiceDate.slice(0, 4) === scope)) &&
    (!stage || (invoice.status !== "void" && stage === invoice.orderProgress)) &&
    (!location || (location === "none" ? !invoice.pickupBranch : invoice.pickupBranch === location)) &&
    (filter === "all" || (filter === "unpaid" ? invoice.status !== "void" && balanceOf(invoice) > 0 : invoice.status === filter)) &&
    (!term || nameOf(invoice).toLocaleLowerCase().includes(term) || invoice.number.toLocaleLowerCase().includes(term)));
  function sortValue(invoice: Invoice) {
    if (sort.key === "customer") return nameOf(invoice);
    if (sort.key === "balance") return balanceOf(invoice);
    return invoice[sort.key];
  }
  const visibleInvoices = [...filtered].sort((left, right) => {
    const a = sortValue(left), b = sortValue(right);
    const comparison = typeof a === "number" && typeof b === "number" ? a - b : invoiceCollator.compare(String(a), String(b));
    return sort.ascending ? comparison : -comparison;
  });
  const { pageRows: pageInvoices, pager } = usePaging(visibleInvoices, "Invoices");
  return <div className="min-w-0 space-y-3">
    {focus && <p className="flex flex-wrap items-center gap-3 rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900">Showing: {focus.label}<button className="font-bold underline" onClick={onClearFocus}>Show all</button></p>}
    <div className="flex flex-wrap items-end gap-2">
    <label className="min-w-[min(100%,18rem)] flex-[1_1_18rem] text-xs font-semibold">Search invoices<input type="search" placeholder="Customer name or invoice number" className={inputClass} value={search} onChange={e => setSearch(e.target.value)} /></label>
    <label className="text-xs font-semibold">Invoice year<select className={inputClass} value={scope} onChange={e => setScope(e.target.value)}>
      <option value="active">Active invoices</option><option value="all">All years</option>
      {years.map(year => <option key={year} value={year}>{year}{archived.includes(year) ? " · Archived" : ""}</option>)}
    </select></label>
    {admin && selectedYear > 0 && <button disabled={busy} className={secondaryButton} onClick={() => {
      if (window.confirm(isArchived ? `Reopen ${selectedYear} in the active invoice list?` : `Archive ${selectedYear}? Unpaid invoices and unfinished orders stay active. All records are kept.`)) onArchive(selectedYear, !isArchived);
    }}>{isArchived ? "Reopen year" : "Archive year"}</button>}
    <label className="text-xs font-semibold">Order progress<select className={stage ? `mt-1.5 block rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold ${orderStageColor(stage)}` : inputClass} value={stage} onChange={e => setStage(e.target.value)}>
      <option value="" className="bg-white text-slate-900">All stages</option>{["Untracked", ...orderStages].map(value => <option key={value} className={orderStageColor(value)}>{value}</option>)}
    </select></label>
    {locations.length > 0 && <label className="text-xs font-semibold">Pickup location<select className={inputClass} value={location} onChange={e => setLocation(e.target.value)}>
      <option value="">All locations</option>{locations.map(name => <option key={name} value={name}>{name}</option>)}<option value="none">Not set</option>
    </select></label>}
    <select aria-label="Filter invoices by status" value={filter}
      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus-visible:outline-2"
      onChange={(event) => setFilter(event.target.value)}>
      <option value="all">All invoices</option>
      <option value="unpaid">Unpaid</option>
      <option value="draft">Draft</option>
      <option value="sent">Sent</option>
      <option value="overdue">Overdue</option>
    </select>
    <ListActions label="More invoice list actions" options={[{ label: "Manage columns", run: () => setDraftColumns([...selected]) }]} />
    </div>
    {draftColumns && <EntryPopup title="Manage invoice columns" busy={false} onClose={() => setDraftColumns(null)}>
      <form onSubmit={e => {
        e.preventDefault();
        if (!draftColumns.length) return;
        // Kept in this browser only; keep the list's column order.
        setLocalColumns(allInvoiceColumns.filter(key => draftColumns.includes(key)));
        setDraftColumns(null);
      }}>
        <fieldset><legend className="mb-3 text-sm text-slate-600">Choose the columns shown on your invoice list. Remembered on this device.</legend>
          <div className="grid gap-1 sm:grid-cols-2">{invoiceColumns.map(([key, label]) => <label key={key} className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" checked={draftColumns.includes(key)} onChange={e => setDraftColumns(e.target.checked ? [...draftColumns, key] : draftColumns.filter(c => c !== key))} />{label}
          </label>)}</div>
        </fieldset>
        {!draftColumns.length && <p className="mt-2 text-sm">Select at least one column.</p>}
        <div className="mt-4 flex flex-wrap justify-end gap-2"><button type="button" className={secondaryButton} onClick={() => setDraftColumns([...allInvoiceColumns])}>Show all</button>
          <button disabled={!draftColumns.length} className={primaryButton}>Save columns</button></div>
      </form>
    </EntryPopup>}
    {!invoices.length ? (
      <EmptyState title="No invoices yet" detail="Create your first invoice directly, or turn an approved quote into one." action={<button onClick={onAdd} className={primaryButton}><Plus size={16} /> New invoice</button>} />
    ) : !visibleInvoices.length ? (
      <EmptyState title="No matching invoices" detail="Try another name, invoice number, year or status." action={<button onClick={() => { setSearch(""); setStage(""); setScope("all"); setFilter("all"); }} className={secondaryButton}>Show all invoices</button>} />
    ) : <div role="region" aria-label="Scrollable invoice list" tabIndex={0} className="list-table-scroll relative w-full min-w-0 max-w-full overflow-x-auto overscroll-x-contain rounded-xl border border-slate-200 bg-white">
      <table aria-label="Invoices" style={{ minWidth: visibleColumns.length * 106 + 60 }} className="w-full border-collapse text-left text-xs text-slate-700">
        <thead className="border-b border-slate-200 bg-slate-50 text-[10px] text-slate-600">
          <tr>{visibleColumns.map(([key, label]) => (
            <th key={key} scope="col" aria-sort={sort.key === key ? (sort.ascending ? "ascending" : "descending") : undefined}
              className={`px-3 py-1 ${key === "total" || key === "balance" ? "text-right" : ""}`}>
              <button className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap font-semibold uppercase hover:text-blue-700"
                onClick={() => setSort({ key, ascending: key === sort.key ? !sort.ascending : true })}>
                {label}<span aria-hidden="true" className="text-slate-400">{sort.key === key ? (sort.ascending ? "↑" : "↓") : "↕"}</span>
              </button>
            </th>
          ))}<th scope="col"><span className="sr-only">Actions</span></th></tr>
        </thead>
        <tbody className="row-stagger divide-y divide-slate-100">{pageInvoices.map((invoice) => {
    const canPay = !["paid", "void"].includes(invoice.status);
    const menuItem = "flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm outline-none data-[highlighted]:bg-slate-100";
    return (
      <tr key={invoice.id} className="hover:bg-slate-50">
        {selected.includes("invoiceDate") && <td data-label="Date" className="whitespace-nowrap px-3 py-3">{displayDate(invoice.invoiceDate)}</td>}
        {selected.includes("number") && <td data-label="Invoice #" className="whitespace-nowrap px-3 font-semibold"><button className="text-blue-700 hover:underline" title={invoice.subject || invoice.number} onClick={() => onView(invoice.number)}>{invoice.number}</button></td>}
        {selected.includes("customer") && <td data-label="Customer name" className="px-3 font-medium text-slate-900">{nameOf(invoice)}</td>}
        {selected.includes("status") && <td data-label="Status" className="whitespace-nowrap px-3"><span className={`text-xs font-bold ${invoiceColors[invoice.status]?.badge ?? "text-slate-600"}`}>{statusLabel(invoice.status)}</span></td>}
        {selected.includes("orderProgress") && <td className="whitespace-nowrap px-3">
          <select aria-label={`Order progress for ${invoice.number}`} value={invoice.orderProgress} disabled={busy || invoice.status === "void"}
            className={`min-h-9 cursor-pointer rounded-lg border border-transparent bg-transparent px-1 text-xs font-semibold hover:border-slate-200 hover:bg-white focus-visible:outline-2 disabled:cursor-not-allowed disabled:hover:border-transparent ${orderStageColor(invoice.orderProgress)}`} onChange={e => onStage(invoice, e.target.value)}>
            {invoice.orderProgress === "Untracked" && <option className={orderStageColors.Untracked}>Untracked</option>}{orderStages.map(value => <option key={value} className={orderStageColors[value]}>{value}</option>)}
          </select>
        </td>}
        {selected.includes("pickupDate") && <td className="whitespace-nowrap px-3">{invoice.pickupDate ? displayDate(invoice.pickupDate) : "—"}</td>}
        {selected.includes("pickupBranch") && <td className="whitespace-nowrap px-3 text-xs font-semibold text-slate-600">{invoice.pickupBranch || "—"}</td>}
        {selected.includes("dueDate") && <td data-label="Due date" className="whitespace-nowrap px-3">{displayDate(invoice.dueDate)}</td>}
        {selected.includes("total") && <td data-label="Invoice amount" className="whitespace-nowrap px-3 text-right tabular-nums">{money(invoice.total)}</td>}
        {selected.includes("balance") && <td data-label="Balance" className="whitespace-nowrap px-3 text-right font-semibold tabular-nums">{money(balanceOf(invoice))}</td>}
        <td className="whitespace-nowrap px-2 text-right">
        {invoice.status !== "void" && <CopyLinkButton disabled={busy} label={`Copy customer link for ${invoice.number}`} onCopy={() => onCopyLink(invoice)} />}
        <DropdownMenu.Root modal={false}>
          <DropdownMenu.Trigger aria-label={`Actions for ${invoice.number}`} className="inline-flex h-8 w-8 items-center justify-center rounded-md text-lg text-slate-500 hover:bg-slate-100">
            <span aria-hidden="true">⋯</span>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content align="end" sideOffset={4} collisionPadding={8} className="z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-44 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 text-slate-800 shadow-lg">
              <DropdownMenu.Item className={menuItem} onSelect={() => onView(invoice.number)}>View invoice</DropdownMenu.Item>
              {invoice.status === "draft" && <DropdownMenu.Item className={menuItem} onSelect={() => onMarkSent(invoice.id)}>Mark as sent</DropdownMenu.Item>}
              {canPay && <DropdownMenu.Item className={menuItem} onSelect={() => onPayment(invoice.id)}>Add payment</DropdownMenu.Item>}
              <DropdownMenu.Item className={menuItem} onSelect={() => onHistory(invoice.id)}>Payment history</DropdownMenu.Item>
              {invoice.status !== "void" && <DropdownMenu.Item className={menuItem} onSelect={() => onReadyMessage(invoice.id)}>Copy pickup message</DropdownMenu.Item>}
              <DropdownMenu.Separator className="my-1 h-px bg-slate-200" />
              <DropdownMenu.Item className={menuItem} onSelect={() => onPrint(invoice.id)}>Print invoice</DropdownMenu.Item>
              <DropdownMenu.Item className={menuItem} onSelect={() => onDownload(invoice.id)}>Download PDF</DropdownMenu.Item>
              <DropdownMenu.Item className={menuItem} onSelect={() => onDownload(invoice.id, "png")}>Download PNG</DropdownMenu.Item>
              <DropdownMenu.Item className={menuItem} onSelect={() => onDuplicate(invoice.id)}>Duplicate order</DropdownMenu.Item>
              {invoice.status !== "void" && <DropdownMenu.Item className={menuItem} onSelect={() => onEdit(invoice.id)}>Edit invoice</DropdownMenu.Item>}
              {invoice.status === "draft" && <DropdownMenu.Item className={`${menuItem} text-rose-700`} onSelect={() => {
                if (window.confirm(`Delete draft ${invoice.number}?`)) onDelete(invoice.id);
              }}>Delete draft</DropdownMenu.Item>}
              {canPay && invoice.status !== "draft" && <DropdownMenu.Item className={`${menuItem} text-rose-700`} onSelect={() => {
                if (window.confirm(`Void ${invoice.number}?`)) onVoid(invoice.id);
              }}>Void invoice</DropdownMenu.Item>}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
        </td>
      </tr>
    );
  })}</tbody></table></div>}
    {visibleInvoices.length > 0 && pager}
  </div>;
}

function ExpensesView({ team, expenses, categories, onAdd, onEdit, onDelete }: { team?: AppSnapshot["users"]; expenses: Expense[]; categories: Map<string, AppSnapshot["expenseCategories"][number]>; onAdd: () => void; onEdit: (id: string) => void; onDelete: (id: string) => void }) {
  const [category, setCategory] = useState("");
  const [creator, setCreator] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const reset = () => { setCategory(""); setCreator(""); setFrom(""); setTo(""); };
  const filtered = expenses.filter(expense =>
    (!category || expense.categoryId === category) && (!team || !creator || expense.createdBy === creator) &&
    (!from || expense.expenseDate >= from) && (!to || expense.expenseDate <= to));
  if (!expenses.length) return <EmptyState title="No expenses recorded" detail="Record costs such as electricity, salaries, supplies, or any expense category you need." action={<button onClick={onAdd} className={primaryButton}><Plus size={16} /> New expense</button>} />;
  return <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-xs font-semibold">Category<select className={inputClass} value={category} onChange={e => setCategory(e.target.value)}>
        <option value="">All categories</option>{Array.from(categories.values(), c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>
      {team && <label className="text-xs font-semibold">Recorded by<select className={inputClass} value={creator} onChange={e => setCreator(e.target.value)}>
        <option value="">All users</option>{team.map(user => <option key={user.id} value={user.id}>{user.name}</option>)}
      </select></label>}
      <label className="min-w-0 text-xs font-semibold">From<input type="date" className={inputClass} value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} /></label>
      <label className="min-w-0 text-xs font-semibold">To<input type="date" className={inputClass} value={to} min={from || undefined} onChange={e => setTo(e.target.value)} /></label>
      {(category || creator || from || to) && <button className={secondaryButton} onClick={reset}>Clear filters</button>}
    </div>
    {from && to && from > to ? <p role="alert" className="text-sm text-rose-700">Choose an end date on or after the start date.</p>
    : !filtered.length ? <p role="status" className="rounded-xl border border-slate-200 bg-white p-5 text-sm">No expenses match these filters.</p>
    : <><p className="text-sm font-semibold">Total · <span className="text-rose-700">{money(filtered.reduce((sum, e) => sum + e.amount, 0))}</span> ({filtered.length})</p><ListTable swipeable label="Expenses" rows={filtered} newestFirst columns={[
    { label: "Date", value: e => e.expenseDate, render: e => displayDate(e.expenseDate) },
    { label: "Category", value: e => categories.get(e.categoryId)?.name || "—" },
    { label: "Payment method", value: e => e.paymentMethod },
    { label: "Details", value: e => [e.payee, e.notes].filter(Boolean).join(" · ") },
    { label: "Amount", value: e => e.amount, render: e => <strong className="text-rose-700">{money(e.amount)}</strong>, numeric: true },
  ]} actions={e => <ListActions label={`Actions for expense on ${displayDate(e.expenseDate)}`} options={[
    { label: "Edit expense", run: () => onEdit(e.id) },
    { label: "Delete expense", danger: true, run: () => { if (window.confirm("Delete this expense?")) onDelete(e.id); } },
  ]} />} /></>}</div>;
}

function SettingsView({ onSaveTemplate, passwordError, data, busy, onChangePassword, onSaveOrganization, onSaveCategory, onDeleteCategory, onUser, onUpdateUser }: { onSaveTemplate: (kind: DocumentKind, template: PdfTemplate) => Promise<boolean>; passwordError: string | null; data: AppSnapshot; busy: boolean; onChangePassword: (payload: Record<string, unknown>) => Promise<boolean>; onSaveOrganization: (payload: Record<string, unknown>) => void; onSaveCategory: (payload: Record<string, unknown>) => void; onDeleteCategory: (id: string) => void; onUser: () => void; onUpdateUser: (id: string) => void }) {
  const isAdmin = data.member.role === "admin";
  const [organization, setOrganization] = useState({ ...data.organization });
  const [category, setCategory] = useState("");
  const [tab, setTab] = useState("Business");
  const tabs = ["Business", ...(isAdmin ? ["Team", "PDF templates"] : []), "Categories", "Appearance", "My account"];
  const show = (name: string) => tab === name ? "" : "hidden";
  return <div className="space-y-4"><div className="flex flex-wrap gap-1">{tabs.map(name => <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)} className={tab === name ? primaryButton : secondaryButton}>{name}</button>)}</div>
  <div className="max-w-4xl"><section className={show("Business") + " rounded-2xl bg-white p-5 shadow-sm ring-1 ring-brand/12 sm:p-6"}><div className="mb-6"><h2 className="font-bold text-slate-900">Organization profile</h2><p className="mt-1 text-sm text-slate-500">These details appear on every printable quote and invoice.</p></div><form onSubmit={(event) => { event.preventDefault(); if (isAdmin) onSaveOrganization(organization); }}><fieldset disabled={!isAdmin} className="space-y-4"><div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3"><div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white ring-1 ring-slate-200"><img src={organization.logoUrl || "/teknolikha-logo.svg"} alt="Organization logo" className="h-8 w-8 object-contain" /></div><span className="text-sm font-semibold text-slate-700">{data.organization.name}</span></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Organization name"><input required className={inputClass} value={organization.name} onChange={(event) => setOrganization({ ...organization, name: event.target.value })} /></Field><Field label="BIR TIN" optional><input className={inputClass} value={organization.tin} onChange={(event) => setOrganization({ ...organization, tin: event.target.value })} /></Field></div><Field label="Business address" optional><textarea className={inputClass} rows={2} value={organization.address} onChange={(event) => setOrganization({ ...organization, address: event.target.value })} /></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Email" optional><input type="email" className={inputClass} value={organization.email} onChange={(event) => setOrganization({ ...organization, email: event.target.value })} /></Field><Field label="Phone" optional><input className={inputClass} value={organization.phone} onChange={(event) => setOrganization({ ...organization, phone: event.target.value })} /></Field></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Invoice prefix"><input className={inputClass} value={organization.invoicePrefix} onChange={(event) => setOrganization({ ...organization, invoicePrefix: event.target.value })} /></Field><Field label="Quote prefix"><input className={inputClass} value={organization.quotePrefix} onChange={(event) => setOrganization({ ...organization, quotePrefix: event.target.value })} /></Field></div><Field label="Payment instructions" optional><textarea className={inputClass} rows={3} value={organization.paymentInstructions} onChange={(event) => setOrganization({ ...organization, paymentInstructions: event.target.value })} placeholder="Bank transfer or payment details" /></Field><GcashSettings value={organization} onChange={(patch) => setOrganization({ ...organization, ...patch })} />{isAdmin && <button disabled={busy} className={primaryButton}>Save organization profile</button>}</fieldset></form></section>
    <div className={show("Appearance")}><AppearanceSettings /></div>
    <div className={show("My account")}><PasswordSettings error={passwordError} busy={busy} onSave={onChangePassword} /></div>{isAdmin && <section className={show("Team") + " rounded-2xl bg-white p-5 shadow-sm ring-1 ring-brand/12 sm:p-6"}><div className="flex items-start justify-between gap-4"><div><h2 className="font-bold text-slate-900">Team access</h2><p className="mt-1 text-sm text-slate-500">Invite staff by email. Their account activates when they sign in.</p></div><button onClick={onUser} className={primaryButton}><UserPlus size={16} /> Add user</button></div><div className="mt-5 divide-y divide-slate-100">{data.users.map((user) => <div key={user.id} className="flex items-center gap-3 py-3"><div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-tint text-sm font-bold text-brand-strong">{user.name.slice(0, 1).toUpperCase()}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-slate-800">{user.name}</p><p className="truncate text-xs text-slate-400">{user.email}</p></div>{user.branchId && <span className="rounded-full bg-brand-tint px-2 py-1 text-[10px] font-bold text-brand-strong">{data.branches.find(branch => branch.id === user.branchId)?.name ?? "—"}</span>}<span className={`hidden rounded-full px-2 py-1 text-[10px] font-bold capitalize sm:block ${user.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{user.status}</span><button onClick={() => onUpdateUser(user.id)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-brand-strong" aria-label={`Edit ${user.name}`}><Pencil size={16} /></button></div>)}</div></section>}
      <section className={show("Categories") + " rounded-2xl bg-white p-5 shadow-sm ring-1 ring-brand/12 sm:p-6"}><h2 className="font-bold text-slate-900">Expense categories</h2><p className="mt-1 text-sm text-slate-500">Create the labels you use to organize business costs.</p><form onSubmit={(event) => { event.preventDefault(); if (category.trim()) { onSaveCategory({ name: category }); setCategory(""); } }} className="mt-4 flex gap-2"><input className={inputClass.replace("mt-1.5 ", "mt-0 ")} value={category} onChange={(event) => setCategory(event.target.value)} aria-label="New expense category" placeholder="e.g. Internet" /><button disabled={busy} aria-label="Add expense category" className={primaryButton}><Plus size={17} /></button></form><div className="mt-4 flex flex-wrap gap-2">{data.expenseCategories.map((entry) => <span key={entry.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-1 pl-2.5 pr-1 text-xs font-semibold text-slate-600">{entry.name}{isAdmin && <button onClick={() => { if (window.confirm(`Delete ${entry.name}?`)) onDeleteCategory(entry.id); }} className="rounded-full p-1 text-slate-400 hover:bg-white hover:text-rose-600" aria-label={`Delete ${entry.name}`}><X size={12} /></button>}</span>)}</div></section>{isAdmin && <div className={show("PDF templates")}><PdfTemplateSettings organization={data.organization} busy={busy} admin={isAdmin} onSave={onSaveTemplate} /></div>}</div></div>;
}

function PasswordSettings({ error, busy, onSave }: {
  error: string | null;
  busy: boolean;
  onSave: (payload: Record<string, unknown>) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-brand-soft sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-bold">My account</h2>
        <button type="button" aria-haspopup="dialog" className={secondaryButton} onClick={() => { setFailed(false); setOpen(true); }}>Change password</button>
      </div>
      {open && <EntryPopup title="Change password" busy={busy} onClose={() => setOpen(false)}>
      {failed && error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
      <form className="mt-4 space-y-4" onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        const confirm = form.elements.namedItem("confirmPassword") as HTMLInputElement;
        if (fields.get("newPassword") !== confirm.value) {
          confirm.setCustomValidity("Enter the same new password in both fields.");
          confirm.reportValidity();
          confirm.setCustomValidity("");
          return;
        }
        if (await onSave({ currentPassword: fields.get("currentPassword"), newPassword: fields.get("newPassword") })) {
          setOpen(false);
        } else setFailed(true);
      }}>
        <Field label="Current password"><input required type="password" name="currentPassword" autoComplete="current-password" className={inputClass} /></Field>
        <Field label="New password"><input required minLength={8} maxLength={128} type="password" name="newPassword" autoComplete="new-password" className={inputClass} /></Field>
        <Field label="Confirm new password"><input required type="password" name="confirmPassword" autoComplete="new-password" className={inputClass} /></Field>
        <button disabled={busy} className={primaryButton}>{busy ? "Saving…" : "Save new password"}</button>
      </form>
      </EntryPopup>}
    </section>
  );
}

function CustomerForm({ customer, busy, onSave }: { customer?: Customer; busy: boolean; onSave: (payload: Record<string, unknown>) => void }) {
  const [form, setForm] = useState({ id: customer?.id || "", name: customer?.name || "", contactName: customer?.contactName || "", email: customer?.email || "", phone: customer?.phone || "", billingAddress: customer?.billingAddress || "", tin: customer?.tin || "", rewardsActive: customer?.rewardsActive ?? false, paymentTerms: customer?.paymentTerms || "Due on receipt", isActive: customer?.isActive !== 0 });
  return <form onSubmit={(event) => { event.preventDefault(); onSave(form); }} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><Field label="Name or company name"><input autoFocus required className={inputClass} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field><Field label="Contact person" optional><input className={inputClass} value={form.contactName} onChange={(event) => setForm({ ...form, contactName: event.target.value })} /></Field></div>{/* A new customer only needs a name; these details can be filled in later with Edit customer. */}
    {customer && <><div className="grid gap-4 sm:grid-cols-2"><Field label="Email" optional><input type="email" className={inputClass} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></Field><Field label="Phone" optional><input className={inputClass} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></Field></div><Field label="Billing address" optional><textarea className={inputClass} rows={2} value={form.billingAddress} onChange={(event) => setForm({ ...form, billingAddress: event.target.value })} /></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="TIN" optional><input className={inputClass} value={form.tin} onChange={(event) => setForm({ ...form, tin: event.target.value })} /></Field><Field label="Payment terms"><input className={inputClass} value={form.paymentTerms} onChange={(event) => setForm({ ...form, paymentTerms: event.target.value })} /></Field></div></>}
    <fieldset><legend className="mb-2 text-sm font-semibold">TEKNOLIKHA Rewards</legend><div className="flex gap-5">{[false, true].map(active => <label key={String(active)} className="flex items-center gap-2 text-sm"><input type="radio" name="rewards" checked={form.rewardsActive === active} onChange={() => setForm({ ...form, rewardsActive: active })} />{active ? "Active" : "Inactive"}</label>)}</div></fieldset><label className="flex items-center gap-2 text-sm font-semibold text-slate-600"><input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} className="h-4 w-4 rounded border-slate-300 text-brand focus:ring-brand" />Active customer</label><div className="flex justify-end border-t border-slate-100 pt-5"><button disabled={busy} className={primaryButton}>{busy ? "Saving…" : customer ? "Save changes" : "Create customer"}</button></div></form>;
}

// Types already used, for the Type suggestions (e.g. T-shirt, Jersey, Service).
function itemTypes(items: Item[]) {
  return [...new Set(items.map(item => item.itemType.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function ItemForm({ item, catalog, busy, onSave }: { item?: Item; catalog: Item[]; busy: boolean; onSave: (payload: Record<string, unknown>) => void }) {
  const types = itemTypes(catalog);
  const [form, setForm] = useState({ id: item?.id || "", name: item?.name || "", description: item?.description || "", itemType: item?.itemType || "", tracksStock: item?.tracksStock === 1, stockQuantity: item?.stockQuantity ?? 0, unit: item?.unit || "pc", sellingPrice: item && item.sellingPrice > 0 ? String(item.sellingPrice / 100) : "", isActive: item?.isActive !== 0 });
  const nameKey = form.name.trim().toLocaleLowerCase();
  const duplicate = nameKey ? catalog.find(entry => entry.id !== form.id && entry.name.trim().toLocaleLowerCase() === nameKey) : undefined;
  const price = Number(form.sellingPrice);
  return <form onSubmit={(event) => { event.preventDefault(); if (!duplicate && price > 0) onSave({ ...form, sellingPrice: price }); }} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><Field label="Item name"><input autoFocus required aria-invalid={Boolean(duplicate)} className={inputClass + (duplicate ? " border-rose-400 focus:border-rose-500 focus:ring-rose-500/15" : "")} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />{duplicate && <span role="alert" className="mt-1 block text-xs font-semibold text-rose-600">An item named &quot;{duplicate.name}&quot; already exists{duplicate.isActive ? "" : " (archived)"}.</span>}</Field><Field label="Type" optional><input className={inputClass} list="item-types" value={form.itemType} onChange={(event) => setForm({ ...form, itemType: event.target.value })} placeholder="e.g. T-shirt, Jersey, Service" /><datalist id="item-types">{types.map(type => <option key={type} value={type} />)}</datalist></Field></div><Field label="Description" optional><textarea className={inputClass} rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Unit"><input required className={inputClass} value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} placeholder="pc, hour, box" /></Field><Field label="Selling price (PHP)"><input required min="0.01" step="0.01" type="number" inputMode="decimal" placeholder="0.00" className={inputClass} value={form.sellingPrice} onChange={(event) => setForm({ ...form, sellingPrice: event.target.value })} /></Field></div><label className="flex items-center gap-2 text-sm font-semibold text-slate-600"><input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} className="h-4 w-4 rounded border-slate-300 text-brand focus:ring-brand" />Available to use</label><div className="space-y-3 rounded-xl bg-slate-50 p-3"><label className="flex items-center gap-2 text-sm font-semibold text-slate-600"><input type="checkbox" checked={form.tracksStock} onChange={(event) => setForm({ ...form, tracksStock: event.target.checked })} className="h-4 w-4 rounded border-slate-300 text-brand focus:ring-brand" />Has stock <span className="font-normal text-slate-400">(ready-made items such as T-shirts)</span></label>{form.tracksStock && <Field label={`Available stock (${form.unit || "pc"})`}><input required min="0" step="1" type="number" inputMode="numeric" className={inputClass} value={form.stockQuantity} onChange={(event) => setForm({ ...form, stockQuantity: Math.max(0, Math.floor(Number(event.target.value) || 0)) })} /></Field>}</div><div className="flex justify-end border-t border-slate-100 pt-5"><button disabled={busy || Boolean(duplicate)} className={primaryButton}>{busy ? "Saving…" : item ? "Save changes" : "Create item"}</button></div></form>;
}

type CreateEntry = (
  kind: "customer" | "item", payload: Record<string, unknown>,
  select: (snapshot: AppSnapshot, id: string) => void
) => Promise<boolean>;

// Confirmation after saving an invoice, naming what was made with it.
function createdMessage(payload: Record<string, unknown>, base: string) {
  const also = (payload.alsoCreate ?? {}) as { card?: unknown; jobOrder?: unknown };
  const extras = [also.jobOrder && "job order", also.card && "Production Board card"].filter(Boolean);
  return extras.length ? base + " with a new " + extras.join(" and a ") : base;
}

type TeamMember = { id: string; name: string; role: string; status: string };

// What an edited invoice already has: its Production Board card and/or its job order.
type Existing = { card: string; cardId: string; jobOrder: string };
const joLabel = (number: number) => "JO-" + String(number).padStart(3, "0");
const columnLabel = (stage: string) => stage === "Picked up" ? "Done" : stage === "In production" ? "Production" : stage;

// New and edited invoices: also make a Production Board card and/or a job order, saved together with the invoice.
// Only what the invoice does not have yet is offered.
function AlsoCreate({ busy, onUploading, value, onChange, memberId, invoiceId, onOpenLinked }: { busy: boolean; onUploading: (uploading: boolean) => void; value: AlsoCreateDraft; onChange: (patch: Partial<AlsoCreateDraft>) => void; memberId: string; invoiceId?: string; onOpenLinked?: (view: "production" | "jobOrders", ref: string) => void }) {
  const [people, setPeople] = useState<TeamMember[]>([]);
  const [existing, setExisting] = useState<Existing | null>(invoiceId ? null : { card: "", cardId: "", jobOrder: "" });
  const needPeople = value.card && !people.length;
  useEffect(() => {
    if (existing && !needPeople) return;
    let live = true;
    fetch("/api/production", { cache: "no-store" }).then(res => res.ok ? res.json() : null).then(result => {
      if (!live) return;
      if (result?.people) setPeople(result.people);
      if (!invoiceId) return;
      const cards = (result?.cards ?? []) as { id: string; invoiceId: string | null; jobOrderId: string | null; stage: string }[];
      const orders = (result?.jobOrders ?? []) as { id: string; number: number; invoiceId: string | null }[];
      const card = cards.find(entry => entry.invoiceId === invoiceId);
      const order = orders.find(entry => entry.invoiceId === invoiceId) ?? (card?.jobOrderId ? orders.find(entry => entry.id === card.jobOrderId) : undefined);
      setExisting({ card: card ? columnLabel(card.stage) : "", cardId: card?.id ?? "", jobOrder: order ? joLabel(order.number) : "" });
    }).catch(() => { if (live) setExisting({ card: "", cardId: "", jobOrder: "" }); });
    return () => { live = false; };
  }, [existing, needPeople, invoiceId]);
  if (!existing) return null;

  const parsed = parseOrderList(value.paste);
  const active = people.filter(person => person.status === "active").sort((a, b) => a.name.localeCompare(b.name));
  const group = (role: string) => active.filter(person => person.role === role).map(person => <option key={person.id} value={person.id}>{person.name}{person.id === memberId ? " (you)" : ""}</option>);
  const box = (on: boolean) => `rounded-xl border p-3.5 transition ${on ? "border-brand/40 bg-brand-tint/40" : "border-slate-200"}`;
  // A linked card or job order, with a link that closes this form and opens it.
  const note = (icon: ReactNode, text: string, open?: { label: string; go: () => void }) => <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-slate-50 px-3.5 py-3 text-sm text-slate-600">{icon}<span className="min-w-0 flex-1">{text}</span>
    {open && onOpenLinked && <button type="button" onClick={open.go} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-strong ring-1 ring-brand/25 transition hover:bg-brand-tint">{open.label} <ArrowRight size={13} /></button>}</p>;
  const cardIcon = <SquareKanban size={15} className="shrink-0 text-brand" />;
  const orderIcon = <ClipboardList size={15} className="shrink-0 text-emerald-600" />;
  return <section className="space-y-2.5">
    <p className={labelClass}>{existing.card && existing.jobOrder ? "Linked to this invoice" : "Also create"}</p>
    {existing.card ? note(cardIcon, `On the Production Board (${existing.card}).`, existing.cardId ? { label: "Open card", go: () => onOpenLinked?.("production", existing.cardId) } : undefined) : <div className={box(value.card)}>
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={value.card} onChange={e => onChange({ card: e.target.checked })} />
        <span><span className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">{cardIcon} Production Board card</span>
          <span className="block text-xs text-slate-500">Starts in Queued and moves with this invoice&apos;s order progress.{existing.jobOrder ? ` Shows job order ${existing.jobOrder}.` : ""}</span></span>
      </label>
      {value.card && <label className="mt-3 block text-xs sm:pl-7 font-semibold text-slate-600">Assign to <span className="font-normal text-slate-400">optional</span>
        <select className={inputClass} value={value.assignedTo} onChange={e => onChange({ assignedTo: e.target.value })}>
          <option value="">Not assigned</option>
          {active.length > 0 && <optgroup label="Admins">{group("admin")}</optgroup>}
          {active.length > 0 && <optgroup label="Staff">{group("staff")}</optgroup>}
        </select></label>}
      {value.card && <div className="mt-3 sm:pl-7">
        <p className="mb-1.5 text-xs font-semibold text-slate-600">Description <span className="font-normal text-slate-400">optional</span></p>
        <RichTextEditor value={value.details} disabled={busy} onChange={details => onChange({ details })} onUploading={onUploading}
          placeholder="What to make: design, sizes, notes… Add photos with the picture button, or paste or drop them here." />
      </div>}
    </div>}
    {existing.jobOrder ? note(orderIcon, `Job order ${existing.jobOrder} was made for this invoice.`, { label: "Open job order", go: () => onOpenLinked?.("jobOrders", existing.jobOrder.toLowerCase()) }) : <div className={box(value.jobOrder)}>
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={value.jobOrder} onChange={e => onChange({ jobOrder: e.target.checked })} />
        <span><span className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">{orderIcon} Job order</span>
          <span className="block text-xs text-slate-500">Uses this invoice&apos;s customer, subject and pickup date. Status starts at For approval.{existing.card ? " It is added to the invoice's card." : ""}</span></span>
      </label>
      {value.jobOrder && <label className="mt-3 block pl-7 text-xs font-semibold text-slate-600">Order list
        <span className="block font-normal text-slate-500">Paste rows from Excel or Google Sheets, or type one row per line with commas between cells. Header row first (for example Name, Number, Size).</span>
        <textarea required rows={5} className={inputClass + " font-mono text-xs"} value={value.paste} onChange={e => onChange({ paste: e.target.value })}
          placeholder={"Name, Number, Size\nJUAN, 10, M\nMARIA, 7, S"} />
        {parsed.rows.length > 0 && <span className="mt-1 block font-normal text-emerald-700">{parsed.rows.length} {parsed.rows.length === 1 ? "row" : "rows"} · columns: {parsed.columns.join(", ")}</span>}
        {parsed.columns.length === 1 && parsed.rows.length > 0 && <span className="mt-1 block font-normal text-amber-700">Only one column was found. Put a comma between cells (Name, Number, Size), or paste straight from the spreadsheet.</span>}
      </label>}
    </div>}
  </section>;
}

type AlsoCreateDraft = { card: boolean; assignedTo: string; details: string; jobOrder: boolean; paste: string };

function DocumentForm({ onOpened, createEntry, error, kind, document, data, sourceLines, busy, onSave, onOpenLinked }: { onOpened?: () => void; createEntry: CreateEntry; error: string | null; kind: "quote" | "invoice"; document?: Quote | Invoice; data: AppSnapshot; sourceLines: { itemId: string | null; description: string; quantity: number; unit: string; unitPrice: number }[]; busy: boolean; onSave: (payload: Record<string, unknown>) => void; onOpenLinked?: (view: "production" | "jobOrders", ref: string) => void }) {
  const isQuote = kind === "quote";
  const quote = document as Quote | undefined;
  const invoice = document as Invoice | undefined;
  const initialDiscountType: DiscountType = document?.discountType === "percent" || document?.discountType === "amount" ? document.discountType : "none";
  const creatingInvoice = !isQuote && !document?.id;
  const [creationId] = useState(() => creatingInvoice ? crypto.randomUUID() : "");
  const [deposit, setDeposit] = useState({ amount: "", method: "Cash", reference: "", paymentDate: "" });
  const [also, setAlso] = useState<AlsoCreateDraft>({ card: false, assignedTo: "", details: "", jobOrder: false, paste: "" });
  const [uploading, setUploading] = useState(false);
  // The items as text while "Edit as text" is open (it replaces the item table); null when it is closed.
  const [itemsText, setItemsText] = useState<string | null>(null);
  const alsoCreate = () => ({ card: also.card ? { assignedTo: also.assignedTo, details: also.details } : null, jobOrder: also.jobOrder ? parseOrderList(also.paste) : null });
  const initialDiscountValue = (document?.discountValue ?? 0) / 100;
  const [form, setForm] = useState({
    id: document?.id || "",
    customerId: document?.customerId || (isQuote ? data.customers.find(customer => customer.isActive && customer.id !== WALK_IN_ID)?.id || "" : ""),
    quoteDate: isQuote ? quote?.quoteDate || today() : "",
    invoiceDate: !isQuote ? invoice?.invoiceDate || today() : "",
    dueDate: !isQuote ? invoice?.dueDate || dueInThirtyDays() : "",
    subject: document?.subject || "",
    terms: document?.terms ?? savedTemplate(isQuote ? "Quote" : "Invoice", data.organization.pdfTemplates).terms,
    status: creatingInvoice ? "sent" : document?.status || "draft",
    orderSource: invoice?.orderSource || "Unspecified",
    pickupDate: invoice?.pickupDate || "",
    // New invoices start at the creator's own branch.
    pickupBranch: invoice?.id ? invoice.pickupBranch || "" : invoice?.pickupBranch || data.branches.find(branch => branch.id === data.member.branchId)?.name || "",
    quoteId: !isQuote ? invoice?.quoteId || "" : "",
    discountType: initialDiscountType,
    discountValue: initialDiscountValue,
  });
  const [lines, setLines] = useState<DraftLine[]>(sourceLines.length ? sourceLines.map((line) => ({ customLine: !line.itemId, itemId: line.itemId || "", ...unpackDescription(line, data.items.find((item) => item.id === line.itemId)?.name), quantity: line.quantity, unit: pieceUnit(line.unit, line.quantity), unitPrice: line.unitPrice / 100 })) : [{ itemId: "", itemName: "", description: "", quantity: 1, unit: "pc", unitPrice: 0 }]);
  const subtotal = lines.reduce((sum, line) => sum + Math.round((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0) * 100), 0);
  const storedDiscountValue = form.discountType === "percent" ? Math.round(Math.min(100, Math.max(0, Number(form.discountValue) || 0)) * 100) : form.discountType === "amount" ? Math.round(Math.max(0, Number(form.discountValue) || 0) * 100) : 0;
  const regularTotals = documentTotals(subtotal, form.discountType, storedDiscountValue);
  const rewardDiscount = invoice?.rewardDiscount || 0;
  const totals = { ...regularTotals, total: Math.max(0, regularTotals.total - rewardDiscount) };
  // Invoices keep an empty line at the end for the next item. Untouched ones are not counted, checked or saved.
  const isBlank = (line: DraftLine) => !isQuote && !line.itemId && !line.customLine && !line.description.trim() && line.quantity === 1 && !line.unitPrice;
  const usedLines = lines.filter(line => !isBlank(line));
  const withNextLine = (list: DraftLine[]) => isQuote || isBlank(list[list.length - 1]) ? list : [...list, { itemId: "", itemName: "", description: "", quantity: 1, unit: "pc", unitPrice: 0 }];
  function updateLine(index: number, patch: Partial<DraftLine>) {
    setLines((previous) => previous.map((line, position) => position === index ? { ...line, ...patch } : line));
  }

  // Someone else may have sold stock since the page was loaded, so the counts are refreshed when the form opens.
  useEffect(() => { onOpened?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on opening
  }, []);
  const shortages = isQuote ? [] : stockShortages(lines, data.items, invoice?.id ? invoice.stockDeducted ?? {} : {});
  // Only a warning: the shop may still take the order and restock.
  const confirmStock = () => !shortages.length || window.confirm("Not enough stock:\n\n"
    + shortages.map(item => `• ${item.name}: ${item.available} in stock, ${item.wanted} on this invoice`).join("\n") + "\n\nSave the invoice anyway?");

  // The text holds the whole list, so it replaces the lines.
  function applyItemsText(items: TextItem[]) {
    setLines(withNextLine(items.map(item => ({ itemId: item.itemId, itemName: item.itemName, customLine: !item.itemId, description: item.description, quantity: item.quantity, unit: pieceUnit(item.unit, item.quantity), unitPrice: item.unitPrice }))));
    setItemsText(null);
  }

  const [entry, setEntry] = useState<"customer" | number | null>(null);
  const [showError, setShowError] = useState(false);
  function openEntry(target: "customer" | number) {
    setShowError(false);
    setEntry(target);
  }
  async function saveEntry(payload: Record<string, unknown>) {
    if (entry === null) return;
    const saved = await createEntry(entry === "customer" ? "customer" : "item", payload, (snapshot, id) => {
      if (entry === "customer") setForm(previous => ({ ...previous, customerId: id }));
      else selectItem(entry, id, snapshot.items);
    });
    if (saved) setEntry(null);
    else setShowError(true);
  }
  function selectItem(index: number, id: string, items = data.items) {
    if (id === "__new") return openEntry(index);
    const item = items.find((entry) => entry.id === id);
    if (!item) {
      updateLine(index, { customLine: true, itemId: "", itemName: "" });
      setLines(withNextLine);
      return;
    }
    updateLine(index, {
      itemId: item.id,
      itemName: item.name,
      description: item.description,
      unit: pieceUnit(item.unit, lines[index].quantity),
      unitPrice: item.sellingPrice / 100,
    });
    setLines(withNextLine);
  }

  return <><form onSubmit={(event) => { event.preventDefault(); if (itemsText !== null && (!usedLines.length || itemsText.trim() !== itemsToText(usedLines).trim())) { window.alert("The items text is not on the invoice yet. Choose Update items or Cancel there first."); return; } if (uploading) { window.alert("A picture is still being added to the production card. Please wait a moment, then save again."); return; } if (!confirmStock()) return; onSave({ ...form, lines: usedLines, ...(creatingInvoice ? { creationId, downPayment: deposit } : {}), ...(!isQuote ? { alsoCreate: alsoCreate() } : {}) }); }} className="space-y-5">
    {isQuote ? <>
    <div className="grid gap-4 sm:grid-cols-2"><Field label="Customer"><select required className={inputClass} value={form.customerId} onChange={(event) => event.target.value === "__new" ? openEntry("customer") : setForm({ ...form, customerId: event.target.value })}><option value="" disabled>Select customer</option><option value="__new">+ New customer</option>{!isQuote && <option value={WALK_IN_ID}>{WALK_IN_NAME}</option>}{data.customers.filter((entry) => entry.id !== WALK_IN_ID && (entry.isActive || entry.id === form.customerId)).sort(byName).map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></Field><Field label={isQuote ? "Quote date" : "Invoice date"}><input required type="date" className={inputClass} value={isQuote ? form.quoteDate : form.invoiceDate} onChange={(event) => setForm({ ...form, [isQuote ? "quoteDate" : "invoiceDate"]: event.target.value })} /></Field></div>
    <Field label="Quote status"><select className={inputClass} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="draft">Draft</option><option value="sent">Sent</option><option value="approved">Approved</option><option value="declined">Declined</option></select></Field>
    <Field label="Subject" optional><input className={inputClass} value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} placeholder="Project or service description" /></Field>
    </> : <Field label="Customer"><select required className={inputClass} value={form.customerId} onChange={(event) => event.target.value === "__new" ? openEntry("customer") : setForm({ ...form, customerId: event.target.value })}><option value="" disabled>Select customer</option><option value="__new">+ New customer</option>{!isQuote && <option value={WALK_IN_ID}>{WALK_IN_NAME}</option>}{data.customers.filter((entry) => entry.id !== WALK_IN_ID && (entry.isActive || entry.id === form.customerId)).sort(byName).map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></Field>}
    <section><div className="mb-3 flex items-center justify-between"><div><p className={labelClass}>Line items</p><p className="mt-1 text-xs text-slate-400">Choose an item or type a custom description.</p></div><div className="flex flex-wrap justify-end gap-2">{!isQuote && itemsText === null && <button type="button" onClick={() => setItemsText(itemsToText(usedLines))} className={secondaryButton}><Pencil size={15} /> Edit as text</button>}{itemsText === null && <button type="button" onClick={() => setLines([...lines, { itemId: "", itemName: "", description: "", quantity: 1, unit: "pc", unitPrice: 0 }])} className={secondaryButton}><Plus size={15} /> Add line</button>}</div></div>
      {itemsText !== null ? <ItemsAsText value={itemsText} onChange={setItemsText} catalog={data.items} current={usedLines} onApply={applyItemsText} onClose={() => setItemsText(null)} /> : <div className="overflow-x-auto rounded-xl border border-slate-200"><table className="document-lines min-w-[600px] w-full text-left"><thead className="bg-slate-50"><tr>{(isQuote ? ["Item / description", "Qty", "Unit", "Rate", "Amount", ""] : ["Item", "Qty", "Price", "Amount", ""]).map((heading) => <th key={heading} className="px-3 py-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{lines.map((line, index) => <tr key={index}><td data-label="Item" className="min-w-[220px] p-2">{!isQuote ? <><InvoiceItemPicker items={data.items} itemId={line.itemId} itemName={line.itemName} customLine={!!line.customLine && !line.itemId} optional={isBlank(line) && usedLines.length > 0} onSelect={id => selectItem(index, id)} />{shortages.filter(item => item.itemId === line.itemId).map(item => <p key={item.itemId} role="alert" className="mb-1.5 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2 py-1.5 text-xs font-semibold text-amber-900"><PackageX size={14} className="mt-px shrink-0" />{item.available ? `Not enough stock: only ${item.available} left, ${item.wanted} on this invoice.` : `Out of stock: ${item.wanted} on this invoice.`}</p>)}</> : <select aria-label="Line item" className="mb-1.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-brand" value={line.itemId} onChange={(event) => selectItem(index, event.target.value)}><option value="__new">+ New item</option><option value="">Custom line</option>{line.itemId && !data.items.some((item) => item.id === line.itemId) && <option value={line.itemId}>{line.itemName}</option>}{data.items.filter((item) => item.isActive || item.id === line.itemId).map((item) => <option key={item.id} value={item.id}>{item.id === line.itemId ? line.itemName : item.name}</option>)}</select>}{(isQuote || (line.customLine && !line.itemId) || ((line.itemId || line.customLine) && (line.description || line.showDetails))) && <label><textarea rows={2} required={!line.itemId} aria-label="Line description" className="w-full resize-y rounded-lg border border-brand-soft px-2 py-1.5 text-xs leading-4 outline-none focus:border-brand" value={line.description} onChange={(event) => updateLine(index, { description: event.target.value })} placeholder={line.itemId ? "Additional description (optional)" : "Description"} /></label>}{!isQuote && (line.itemId || line.customLine) && (line.showDetails
      ? <label className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">Unit<input aria-label="Unit" required className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-brand" value={line.unit} onChange={(event) => updateLine(index, { unit: event.target.value })} /></label>
      : <button type="button" className="mt-1 text-xs font-semibold text-blue-700 hover:underline" onClick={() => updateLine(index, { showDetails: true })}>{line.description || line.customLine ? "Change unit" : "Add description or unit"}</button>)}</td><td data-label="Quantity" className="w-20 p-2"><input aria-label="Quantity" required min="1" step="1" inputMode="numeric" type="number" className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-brand" value={line.quantity} onChange={(event) => { const quantity = Number(event.target.value); updateLine(index, { quantity, unit: pieceUnit(line.unit, quantity) }); }} /></td>{isQuote && <td data-label="Unit" className="w-24 p-2"><input aria-label="Unit" required className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-brand" value={line.unit} onChange={(event) => updateLine(index, { unit: event.target.value })} /></td>}<td data-label={isQuote ? "Rate" : "Price"} className="w-28 p-2"><input aria-label="Rate" required min="0" step="0.01" type="number" className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-right text-sm outline-none focus:border-brand" value={line.unitPrice} onChange={(event) => updateLine(index, { unitPrice: Number(event.target.value) })} /></td><td data-label="Amount" className="w-28 p-2 text-right text-sm font-bold text-slate-700">{money(Math.round(line.quantity * line.unitPrice * 100))}</td><td className="w-10 p-2"><button type="button" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, current) => current !== index))} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-30" aria-label="Remove line"><Trash2 size={15} /></button></td></tr>)}</tbody></table></div>}
      {!isQuote && itemsText === null && <p className="mt-2 text-right text-sm text-slate-600">Total items: <strong className="text-slate-900">{totalQuantity(usedLines) || "0"}</strong></p>}</section>
    {isQuote ? <>
    <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><div className="grid gap-4 sm:grid-cols-2"><Field label="Discount"><select className={inputClass} value={form.discountType} onChange={(event) => setForm({ ...form, discountType: event.target.value as DiscountType, discountValue: 0 })}><option value="none">No discount</option><option value="percent">Percentage (%)</option><option value="amount">Exact amount (PHP)</option></select></Field>{form.discountType !== "none" ? <Field label={form.discountType === "percent" ? "Discount percentage" : "Discount amount (PHP)"}><input min="0" max={form.discountType === "percent" ? 100 : undefined} step="0.01" type="number" className={inputClass} value={form.discountValue} onChange={(event) => setForm({ ...form, discountValue: Number(event.target.value) })} /></Field> : <div />}</div><div className="mt-4 ml-auto max-w-xs space-y-2 rounded-xl bg-white p-3 text-sm shadow-sm ring-1 ring-slate-200"><div className="flex justify-between text-slate-600"><span>Subtotal</span><strong>{money(subtotal)}</strong></div>{totals.discountAmount ? <div className="flex justify-between text-slate-600"><span>{discountLabel(form.discountType, storedDiscountValue)}</span><strong>-{money(totals.discountAmount)}</strong></div> : null}<div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-brand-strong">{rewardDiscount > 0 && <span>Rewards redeemed · −{money(rewardDiscount)}</span>}<span>Total</span><span>{money(totals.total)}</span></div></div></section>
    <Field label="Terms & conditions" optional><textarea className={inputClass} rows={3} value={form.terms} onChange={(event) => setForm({ ...form, terms: event.target.value })} /></Field>
    <div className="flex justify-end border-t border-slate-100 pt-5"><button disabled={busy || !form.customerId} className={primaryButton}>{busy ? "Saving…" : document?.id ? `Save ${kind}` : `Create ${kind}`}</button></div>
    </> : <>
    <div className="grid items-start gap-4 sm:grid-cols-2">
      <Field label="Scheduled pickup" optional><input className={inputClass} type="date" value={form.pickupDate} onChange={e => setForm({ ...form, pickupDate: e.target.value })} /></Field>
      {data.branches.length > 0 && <Field label="Pickup at"><select className={inputClass} value={form.pickupBranch} onChange={e => setForm({ ...form, pickupBranch: e.target.value })}>
        <option value="">Not set</option>{data.branches.map(branch => <option key={branch.id} value={branch.name}>{branch.name}</option>)}
        {form.pickupBranch && !data.branches.some(branch => branch.name === form.pickupBranch) && <option value={form.pickupBranch}>{form.pickupBranch}</option>}</select></Field>}
      {creatingInvoice && <Field label="Down payment (PHP)" optional><input type="number" min="0" max={totals.total / 100} step="0.01" placeholder="0.00" value={deposit.amount} className={inputClass} onChange={(event) => setDeposit({ ...deposit, amount: event.target.value })} /></Field>}
    </div>
    {creatingInvoice && Number(deposit.amount) > 0 && <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Payment date"><input required type="date" className={inputClass} value={deposit.paymentDate || form.invoiceDate} onChange={(event) => setDeposit({ ...deposit, paymentDate: event.target.value })} /></Field>
        <Field label="Payment method"><select className={inputClass} value={deposit.method} onChange={(event) => setDeposit({ ...deposit, method: event.target.value })}>{paymentMethods.map((method) => <option key={method}>{method}</option>)}</select></Field>
        <Field label="Reference" optional><input className={inputClass} value={deposit.reference} onChange={(event) => setDeposit({ ...deposit, reference: event.target.value })} /></Field>
      </div>}
    {!isQuote && <AlsoCreate busy={busy} onUploading={setUploading} value={also} onChange={patch => setAlso(old => ({ ...old, ...patch }))} memberId={data.member.id} invoiceId={document?.id || undefined} onOpenLinked={onOpenLinked} />}
    {/* A hidden required field would block saving silently, so open the section when one is invalid. */}
    <details className="rounded-xl border border-slate-200 p-4" onInvalid={(event) => { event.currentTarget.open = true; }}>
      <summary className="cursor-pointer text-sm font-semibold">More options <span className="font-normal text-slate-500">dates, discount, subject, terms</span></summary>
      <div className="mt-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2"><Field label={isQuote ? "Quote date" : "Invoice date"}><input required type="date" className={inputClass} value={isQuote ? form.quoteDate : form.invoiceDate} onChange={(event) => setForm({ ...form, [isQuote ? "quoteDate" : "invoiceDate"]: event.target.value })} /></Field><Field label="Due date"><input required type="date" className={inputClass} value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} /></Field></div>
        {!creatingInvoice && <Field label="Status"><select className={inputClass} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="draft">Draft</option><option value="sent">Sent</option><option value="overdue">Overdue</option></select></Field>}
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Discount"><select className={inputClass} value={form.discountType} onChange={(event) => setForm({ ...form, discountType: event.target.value as DiscountType, discountValue: 0 })}><option value="none">No discount</option><option value="percent">Percentage (%)</option><option value="amount">Exact amount (PHP)</option></select></Field>{form.discountType !== "none" ? <Field label={form.discountType === "percent" ? "Discount percentage" : "Discount amount (PHP)"}><input min="0" max={form.discountType === "percent" ? 100 : undefined} step="0.01" type="number" className={inputClass} value={form.discountValue} onChange={(event) => setForm({ ...form, discountValue: Number(event.target.value) })} /></Field> : <div />}</div>
        <Field label="Subject" optional><input className={inputClass} value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} placeholder="Project or service description" /></Field>
        <Field label="Terms & conditions" optional><textarea className={inputClass} rows={3} value={form.terms} onChange={(event) => setForm({ ...form, terms: event.target.value })} /></Field>
      </div>
    </details>
    <div className="sticky -bottom-4 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-3 sm:-bottom-5 sm:-mx-5 sm:px-5">
      <div className="text-sm text-slate-600">
        <p className="text-base font-bold text-slate-900">Total {money(totals.total)}</p>
        {totals.discountAmount ? <p>{discountLabel(form.discountType, storedDiscountValue)} · −{money(totals.discountAmount)}</p> : null}
        {rewardDiscount > 0 && <p>Rewards redeemed · −{money(rewardDiscount)}</p>}
        <p>Balance due · {money(Math.max(0, totals.total - (creatingInvoice ? Math.round(Number(deposit.amount) * 100) : invoice?.paidAmount || 0)))}</p>
      </div>
      <button disabled={busy || !form.customerId} className={primaryButton}>{busy ? "Saving…" : document?.id ? "Save invoice" : "Create invoice"}</button>
    </div>
    </>}
  </form>
    {entry !== null && <EntryPopup title={entry === "customer" ? "New customer" : "New item"} busy={busy} onClose={() => setEntry(null)}>
      {showError && error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
      {entry === "customer" ? <CustomerForm busy={busy} onSave={saveEntry} /> : <ItemForm catalog={data.items} busy={busy} onSave={saveEntry} />}
    </EntryPopup>}
  </>;
}

const paymentMethods = ["Cash", "Bank transfer", "GCash", "Cheque", "Other"];

function PaymentHistory({ invoice, payments }: { invoice: Invoice; payments: AppSnapshot["payments"] }) {
  return <div className="space-y-4">
    <p className="text-sm font-semibold">Total paid · {money(invoice.paidAmount)}　 Balance due · {money(Math.max(0, invoice.total - invoice.paidAmount))}</p>
    {payments.length === 0 ? <p className="text-sm text-slate-600">No payments recorded for this invoice.</p> :
      <ul className="divide-y divide-slate-200">{payments.map((payment) =>
        <li key={payment.id} className="py-3 text-sm">
          <div className="flex justify-between gap-4"><strong>{displayDate(payment.paymentDate)} · {payment.method}</strong><strong>{money(payment.amount)}</strong></div>
          {payment.reference && <p className="mt-1 break-words text-slate-600">Reference · {payment.reference}</p>}
          {payment.notes && <p className="mt-1 whitespace-pre-line text-slate-600">{payment.notes}</p>}
        </li>)}</ul>}
  </div>;
}

function PaymentForm({ invoice, customer, busy, onSave }: { invoice: Invoice; customer?: Customer; busy: boolean; onSave: (payload: Record<string, unknown>) => void }) {
  const balance = Math.max(0, invoice.total - invoice.paidAmount);
  const [form, setForm] = useState({ invoiceId: invoice.id, amount: balance / 100, paymentDate: today(), method: "Cash", reference: "", notes: "" });
  return <form onSubmit={(event) => { event.preventDefault(); onSave(form); }} className="space-y-4"><div className="rounded-xl bg-brand-tint p-4"><p className="text-sm font-bold text-night">{customer?.name || "Customer"}</p><p className="mt-1 text-xs text-brand-strong">{invoice.number} · Outstanding balance</p><p className="mt-2 text-2xl font-bold tracking-tight text-brand-strong">{money(balance)}</p></div><p className="rounded-xl bg-sky-50 px-3 py-2 text-xs leading-5 text-sky-800">Use this form for a down payment or any later payment. The invoice and exported PDF will show the remaining balance due.</p><div className="grid gap-4 sm:grid-cols-2"><Field label="Payment / down payment (PHP)"><input autoFocus required max={balance / 100} min="0.01" step="0.01" type="number" className={inputClass} value={form.amount} onChange={(event) => setForm({ ...form, amount: Number(event.target.value) })} /></Field><Field label="Payment date"><input required type="date" className={inputClass} value={form.paymentDate} onChange={(event) => setForm({ ...form, paymentDate: event.target.value })} /></Field></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Method"><select className={inputClass} value={form.method} onChange={(event) => setForm({ ...form, method: event.target.value })}>{paymentMethods.map((method) => <option key={method}>{method}</option>)}</select></Field><Field label="Reference" optional><input className={inputClass} value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} placeholder="Receipt or transaction number" /></Field></div><Field label="Notes" optional><textarea className={inputClass} rows={2} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></Field><div className="flex justify-end border-t border-slate-100 pt-5"><button disabled={busy} className={primaryButton}>{busy ? "Saving…" : "Record payment"}</button></div></form>;
}

function ExpenseForm({ expense, categories, busy, error, createCategory, onSave }: { expense?: Expense; categories: AppSnapshot["expenseCategories"]; busy: boolean; error: string | null; createCategory: (name: string) => Promise<string | null>; onSave: (payload: Record<string, unknown>) => void }) {
  const [form, setForm] = useState({ id: expense?.id || "", categoryId: expense?.categoryId || categories[0]?.id || "", expenseDate: expense?.expenseDate || today(), amount: expense ? expense.amount / 100 : 0, payee: expense?.payee || "", paymentMethod: expense?.paymentMethod || "Cash", notes: expense?.notes || "" });
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [categoryFailed, setCategoryFailed] = useState(false);
  async function addCategory() {
    if (!newCategory?.trim()) return;
    setCategoryFailed(false);
    const id = await createCategory(newCategory.trim());
    if (id) {
      setForm((current) => ({ ...current, categoryId: id }));
      setNewCategory(null);
    } else setCategoryFailed(true);
  }
  return <><form onSubmit={(event) => { event.preventDefault(); onSave(form); }} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><Field label="Expense category"><select required className={inputClass} value={form.categoryId} onChange={(event) => { if (event.target.value === "__new") { setCategoryFailed(false); setNewCategory(""); } else setForm({ ...form, categoryId: event.target.value }); }}><option value="">Select category</option><option value="__new">+ New category</option>{categories.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></Field><Field label="Date"><input required type="date" className={inputClass} value={form.expenseDate} onChange={(event) => setForm({ ...form, expenseDate: event.target.value })} /></Field></div><div className="grid gap-4 sm:grid-cols-2"><Field label="Amount (PHP)"><input required min="0.01" step="0.01" type="number" className={inputClass} value={form.amount} onChange={(event) => setForm({ ...form, amount: Number(event.target.value) })} /></Field>{expense && <Field label="Payee" optional><input className={inputClass} value={form.payee} onChange={(event) => setForm({ ...form, payee: event.target.value })} placeholder="Supplier, utility, employee" /></Field>}</div><Field label="Payment method"><select className={inputClass} value={form.paymentMethod} onChange={(event) => setForm({ ...form, paymentMethod: event.target.value })}><option>Cash</option><option>Bank transfer</option><option>GCash</option><option>Card</option><option>Other</option></select></Field><Field label="Notes" optional><textarea className={inputClass} rows={3} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></Field><div className="flex justify-end border-t border-slate-100 pt-5"><button disabled={busy || !categories.length} className={primaryButton}>{busy ? "Saving…" : expense ? "Save changes" : "Record expense"}</button></div></form>
    {newCategory !== null && <EntryPopup title="New category" busy={busy} onClose={() => setNewCategory(null)}>
      <form onSubmit={(event) => { event.preventDefault(); void addCategory(); }} className="space-y-4">
        {categoryFailed && error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <Field label="Category name"><input autoFocus required maxLength={120} className={inputClass} value={newCategory} onChange={(event) => setNewCategory(event.target.value)} placeholder="Electricity, supplies, salaries" /></Field>
        <div className="flex justify-end border-t border-slate-100 pt-5"><button disabled={busy || !newCategory.trim()} className={primaryButton}>{busy ? "Saving…" : "Create category"}</button></div>
      </form>
    </EntryPopup>}
  </>;
}

const NEW_BRANCH = "__new";
function UserForm({ user, branches, busy, onSave }: { user?: AppSnapshot["users"][number]; branches: AppSnapshot["branches"]; busy: boolean; onSave: (payload: Record<string, unknown>) => void }) {
  const [form, setForm] = useState({ id: user?.id || "", name: user?.name || "", email: user?.email || "", role: user?.role || "staff", status: user?.status || "active", password: "",
    branchId: user?.branchId || branches[0]?.id || NEW_BRANCH, newBranch: "" });
  const branchField = <div className="grid gap-4 sm:grid-cols-2"><Field label="Branch"><select required className={inputClass} value={form.branchId} onChange={(event) => setForm({ ...form, branchId: event.target.value })}>
    {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}<option value={NEW_BRANCH}>+ New branch</option></select></Field>
    {form.branchId === NEW_BRANCH && <Field label="New branch name"><input required className={inputClass} value={form.newBranch} placeholder="e.g. TALISAY" onChange={(event) => setForm({ ...form, newBranch: event.target.value })} /></Field>}</div>;
  const payload = () => ({ ...form, branchId: form.branchId === NEW_BRANCH ? "" : form.branchId, newBranch: form.branchId === NEW_BRANCH ? form.newBranch : "" });
  return <form onSubmit={(event) => { event.preventDefault(); onSave(payload()); }} className="space-y-4"><p className="rounded-xl bg-sky-50 p-3 text-sm leading-6 text-sky-800">Each team member signs in with their email address and a password you set. Share a new user&apos;s temporary password securely; they can be given a replacement password later in this form.</p><div className="grid gap-4 sm:grid-cols-2"><Field label="Name"><input autoFocus required className={inputClass} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field><Field label="Email"><input required disabled={Boolean(user)} type="email" className={`${inputClass} disabled:bg-slate-50 disabled:text-slate-400`} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></Field></div><Field label={user ? "Replacement password" : "Temporary password"} optional={Boolean(user)}><input required={!user} minLength={8} autoComplete="new-password" type="password" className={inputClass} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder={user ? "Leave blank to keep the current password" : "At least 8 characters"} /></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Role"><select className={inputClass} value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}><option value="staff">Staff</option><option value="admin">Admin</option></select></Field><Field label="Status"><select className={inputClass} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="active">Active</option><option value="inactive">Inactive</option></select></Field></div>{branchField}<div className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500"><strong className="text-slate-700">Staff:</strong> manage customers, items, quotes, invoices, payments, and expenses, and add expense categories. <strong className="text-slate-700">Admin:</strong> also manages organization settings and team access.</div><div className="flex justify-end border-t border-slate-100 pt-5"><button disabled={busy} className={primaryButton}>{busy ? "Saving…" : user ? "Save user" : "Add team member"}</button></div></form>;
}

// A–Z by name, ignoring case; numbers in names sort by value (size 2 before size 10).
function byName(a: { name: string }, b: { name: string }) {
  return a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" });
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
    discountValue: quote.discountValue / 100,
    status,
    lines: data.quoteItems.filter((line) => line.quoteId === id).map((line) => ({ customLine: !line.itemId, itemId: line.itemId || "", ...unpackDescription(line, data.items.find((item) => item.id === line.itemId)?.name), quantity: line.quantity, unit: line.unit, unitPrice: line.unitPrice / 100 })),
  };
}
