import { and, eq, sql } from "drizzle-orm";
import { getDb } from "../db";
import { invoiceItems, invoices, items } from "../db/schema";

const ORGANIZATION_ID = "teknolikha";

// Brings item stock in line with an invoice. Issued invoices (not Draft or Void) take their pieces from
// stocked items; the invoice remembers what it took, so edits apply only the difference and voiding or
// deleting gives it all back. Stock may go below zero when more is sold than recorded.
export async function syncInvoiceStock(invoiceId: string, release = false) {
  const db = getDb();
  const [invoice] = await db.select({ status: invoices.status, stockDeducted: invoices.stockDeducted })
    .from(invoices).where(and(eq(invoices.id, invoiceId), eq(invoices.organizationId, ORGANIZATION_ID))).limit(1);
  if (!invoice) return;
  const wanted: Record<string, number> = {};
  if (!release && invoice.status !== "draft" && invoice.status !== "void") {
    const lines = await db.select({ itemId: invoiceItems.itemId, quantity: invoiceItems.quantity })
      .from(invoiceItems).where(eq(invoiceItems.invoiceId, invoiceId));
    for (const line of lines) if (line.itemId) wanted[line.itemId] = (wanted[line.itemId] ?? 0) + line.quantity;
    for (const id of Object.keys(wanted)) wanted[id] = Math.round(wanted[id]);
  }
  const taken = invoice.stockDeducted ?? {};
  for (const itemId of new Set([...Object.keys(wanted), ...Object.keys(taken)])) {
    const change = (wanted[itemId] ?? 0) - (taken[itemId] ?? 0);
    if (!change) continue;
    await db.update(items).set({ stockQuantity: sql`${items.stockQuantity} - ${change}` })
      .where(and(eq(items.id, itemId), eq(items.organizationId, ORGANIZATION_ID), eq(items.tracksStock, 1)));
  }
  await db.update(invoices).set({ stockDeducted: Object.fromEntries(Object.entries(wanted).filter(([, pieces]) => pieces)) })
    .where(eq(invoices.id, invoiceId));
}
