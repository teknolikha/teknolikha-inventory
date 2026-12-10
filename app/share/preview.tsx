import type { Metadata } from "next";
import { headers } from "next/headers";
import { ImageResponse } from "next/og";
import { jobOrderReference, jobOrderStatusLabel, sizeSummary } from "../../lib/job-orders";
import { loadSharedInvoice, loadSharedJobOrder, loadSharedQuote } from "./load";

// Link previews (the card Messenger, Facebook and Viber show when a customer link is pasted):
// a title, a short line and a branded picture made from the document.

type Kind = "invoices" | "quotes" | "joborders";
type Preview = { kindLabel: string; reference: string; business: string; customer: string; amountLabel: string; amount: string; detail: string };

const peso = (cents: number) => "₱" + (cents / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function preview(kind: Kind, slug: string): Promise<Preview | null> {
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
      amountLabel: "Total", amount: peso(data.doc.total), detail: data.lines.length === 1 ? "1 item" : `${data.lines.length} items` };
  }
  const data = await loadSharedJobOrder(slug);
  if (!data) return null;
  const pieces = sizeSummary(data.order.columns, data.order.rows).total;
  return { kindLabel: "Job order", reference: jobOrderReference(data.order), business: data.organization.name, customer: data.customer.name,
    amountLabel: "Pieces", amount: `${pieces} pcs`, detail: jobOrderStatusLabel[data.order.status] + (data.order.subject ? " · " + data.order.subject : "") };
}

// The address the page was opened on, so preview links point back to the same site.
async function siteBase() {
  const list = await headers();
  const host = list.get("x-forwarded-host") || list.get("host") || "localhost:3000";
  const protocol = list.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  return new URL(`${protocol}://${host}`);
}

export async function previewMetadata(kind: Kind, slug: string): Promise<Metadata> {
  const data = await preview(kind, slug);
  const robots = { index: false, follow: false };
  if (!data) return { title: "Not found", robots };
  const title = `${data.kindLabel} ${data.reference} · ${data.business}`;
  const description = `For ${data.customer} · ${data.amountLabel} ${data.amount} · ${data.detail}. Tap to view and download.`;
  return {
    metadataBase: await siteBase(),
    title,
    description,
    robots,
    openGraph: { type: "website", title, description, siteName: data.business, url: `/share/${kind}/${slug}` },
    twitter: { card: "summary_large_image", title, description },
  };
}

export const previewSize = { width: 1200, height: 630 };

export async function previewImage(kind: Kind, slug: string) {
  const data = await preview(kind, slug);
  // The default font has no peso sign, so the picture spells it PHP.
  const amount = data?.amount.replace("₱", "PHP ") ?? "";
  return new ImageResponse(
    data ? (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 64,
        background: "linear-gradient(115deg, #5b2be0 0%, #7c4dff 55%, #c04de8 100%)", color: "white", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontSize: 40, fontWeight: 800, letterSpacing: 1 }}>{data.business}</div>
          <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: 6, textTransform: "uppercase", opacity: 0.85 }}>{data.kindLabel}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 72, fontWeight: 800 }}>{data.reference}</div>
          <div style={{ fontSize: 38, marginTop: 8, opacity: 0.9 }}>{"For " + data.customer}</div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", background: "white", color: "#1e1b4b", borderRadius: 28, padding: "28px 40px" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 26, color: "#6d28d9", fontWeight: 700 }}>{data.amountLabel}</div>
            <div style={{ fontSize: 56, fontWeight: 800 }}>{amount}</div>
          </div>
          <div style={{ fontSize: 28, color: "#475569", maxWidth: 520, textAlign: "right" }}>{data.detail.replace(/₱/g, "PHP ")}</div>
        </div>
      </div>
    ) : (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#7c4dff", color: "white", fontSize: 48 }}>Link not found</div>
    ),
    previewSize,
  );
}
