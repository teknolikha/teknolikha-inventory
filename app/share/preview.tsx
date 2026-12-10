import type { Metadata } from "next";
import { headers } from "next/headers";
import { jobOrderReference, jobOrderStatusLabel, sizeSummary } from "../../lib/job-orders";
import { loadSharedInvoice, loadSharedJobOrder, loadSharedQuote } from "./load";

// Link previews (the card Messenger, Facebook and Viber show when a customer link is pasted):
// a title, a short line and a picture showing the number, customer and amount.
// The picture is drawn on request from the document (nothing is stored). Drawing it after the site has been
// idle can take ~10 seconds, longer than Facebook waits, so: the picture address carries a version of its
// contents and is cached for a year (a new balance gives a new address), and the app asks for it as soon
// as a link is copied, so it is ready before the link is pasted in Messenger.

export type Kind = "invoices" | "quotes" | "joborders";
export type Preview = { kindLabel: string; reference: string; business: string; customer: string; amountLabel: string; amount: string; detail: string;
  // What the white box lists (job order sizes, e.g. "S-4, M-9"), shown with the total beside it.
  list?: { label: string; text: string } };

const peso = (cents: number) => "₱" + (cents / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Smallest to largest: kids' number sizes first, then XXS…5XL; anything else keeps its place at the end.
const LETTER_SIZES = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "2XL", "XXXL", "3XL", "4XL", "5XL"];
function sizeRank(size: string) {
  const label = size.trim().toUpperCase();
  if (/^\d+$/.test(label)) return Number(label);
  const index = LETTER_SIZES.indexOf(label);
  return index >= 0 ? 1000 + index : 2000;
}

export async function preview(kind: Kind, slug: string): Promise<Preview | null> {
  if (kind === "invoices") {
    const data = await loadSharedInvoice(slug);
    if (!data) return null;
    const balance = Math.max(0, data.doc.total - data.doc.paidAmount);
    const status = data.doc.status === "void" ? "Cancelled" : balance === 0 ? "Paid in full" : `Total ${peso(data.doc.total)}`;
    return { kindLabel: "Invoice", reference: data.doc.number, business: data.organization.name, customer: data.customer.name,
      amountLabel: balance === 0 ? "Total" : "Balance due", amount: peso(balance === 0 ? data.doc.total : balance), detail: status };
  }
  if (kind === "quotes") {
    const data = await loadSharedQuote(slug);
    if (!data) return null;
    return { kindLabel: "Quotation", reference: data.doc.number, business: data.organization.name, customer: data.customer.name,
      amountLabel: "Total", amount: peso(data.doc.total), detail: "" };
  }
  const data = await loadSharedJobOrder(slug);
  if (!data) return null;
  const { total: pieces, sizes } = sizeSummary(data.order.columns, data.order.rows);
  return { kindLabel: "Job order", reference: jobOrderReference(data.order), business: data.organization.name, customer: data.customer.name,
    amountLabel: "Pieces", amount: `${pieces} pcs`, detail: jobOrderStatusLabel[data.order.status] + (data.order.subject ? " · " + data.order.subject : ""),
    // Pieces per size for the card, e.g. "XS-1, S-2, M-7"; none when the list has no Size column.
    list: sizes.length ? { label: "Sizes", text: [...sizes].sort((x, y) => sizeRank(x[0]) - sizeRank(y[0])).map(([size, count]) => `${size}-${count}`).join(", ") } : undefined };
}

// The address the page was opened on, so preview links point back to the same site.
async function siteBase() {
  const list = await headers();
  const host = list.get("x-forwarded-host") || list.get("host") || "localhost:3000";
  const protocol = list.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  return new URL(`${protocol}://${host}`);
}

// Short fingerprint of what the picture shows, so its address changes whenever the picture would.
function version(data: Preview) {
  let hash = 2166136261;
  for (const char of JSON.stringify(data)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(36);
}

export async function previewMetadata(kind: Kind, slug: string): Promise<Metadata> {
  const data = await preview(kind, slug);
  const robots = { index: false, follow: false };
  if (!data) return { title: "Not found", robots };
  const title = `${data.kindLabel} ${data.reference} · ${data.business}`;
  const description = [`For ${data.customer}`, `${data.amountLabel} ${data.amount}`, data.detail].filter(Boolean).join(" · ") + ". Tap to view and download.";
  const card = { url: `/share/${kind}/${slug}/card?v=${version(data)}`, width: 1200, height: 630, type: "image/png", alt: title };
  return {
    metadataBase: await siteBase(),
    title,
    description,
    robots,
    openGraph: { type: "website", title, description, siteName: data.business, url: `/share/${kind}/${slug}`, images: [card] },
    twitter: { card: "summary_large_image", title, description, images: [card.url] },
  };
}
