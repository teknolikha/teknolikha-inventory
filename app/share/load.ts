import { cache } from "react";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb } from "../../db";
import { customers, invoiceItems, invoices, items, jobOrders, organizations, payments, quoteItems, quotes } from "../../db/schema";
import { parseCustomerSlug } from "../../lib/customer-link";
import { jobOrderReference, type JobOrderRecord } from "../../lib/job-orders";
import type { PublicCustomer, PublicOrganization } from "./customer-document";

// Loaders for the public customer pages. No sign-in: the secret code in the link is the key, and the
// reference (invoice number, quote number or JO-001) must match it too. Only what the customer needs
// is returned; staff names and the code itself are blanked.

const ORGANIZATION_ID = "teknolikha";

async function organizationAndCustomer(customerId: string) {
  const db = getDb();
  const [[organization], [customer]] = await Promise.all([
    db.select().from(organizations).where(eq(organizations.id, ORGANIZATION_ID)).limit(1),
    db.select().from(customers).where(and(eq(customers.id, customerId), eq(customers.organizationId, ORGANIZATION_ID))).limit(1),
  ]);
  if (!organization) return null;
  const publicOrganization: PublicOrganization = {
    name: organization.name, address: organization.address, phone: organization.phone, email: organization.email, tin: organization.tin,
    logoUrl: organization.logoUrl, paymentInstructions: organization.paymentInstructions, pdfTemplates: organization.pdfTemplates,
    gcashName: organization.gcashName, gcashNumber: organization.gcashNumber, gcashQr: organization.gcashQr,
  };
  const publicCustomer: PublicCustomer = {
    name: customer?.name || "Customer", contactName: customer?.contactName || "", billingAddress: customer?.billingAddress || "",
    tin: customer?.tin || "", phone: customer?.phone || "",
  };
  return { organization: publicOrganization, customer: publicCustomer };
}

async function itemNamesFor(lines: { itemId: string | null }[]) {
  const ids = lines.map(line => line.itemId).filter((id): id is string => Boolean(id));
  if (!ids.length) return {};
  const names = await getDb().select({ id: items.id, name: items.name }).from(items).where(inArray(items.id, ids));
  return Object.fromEntries(names.map(item => [item.id, item.name]));
}

export const loadSharedInvoice = cache(async (slug: string) => {
  const parsed = parseCustomerSlug(slug);
  if (!parsed) return null;
  const db = getDb();
  const [invoice] = await db.select().from(invoices)
    .where(and(eq(invoices.shareToken, parsed.token), eq(invoices.organizationId, ORGANIZATION_ID))).limit(1);
  if (!invoice || invoice.number.toLowerCase() !== parsed.number) return null;
  const [base, lines, paid] = await Promise.all([
    organizationAndCustomer(invoice.customerId),
    db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, invoice.id)).orderBy(asc(invoiceItems.sortOrder)),
    db.select({ paymentDate: payments.paymentDate, method: payments.method, amount: payments.amount })
      .from(payments).where(eq(payments.invoiceId, invoice.id)).orderBy(asc(payments.paymentDate)),
  ]);
  if (!base) return null;
  return { ...base, kind: "invoice" as const, doc: { ...invoice, shareToken: null, createdBy: "" }, lines, payments: paid, itemNames: await itemNamesFor(lines) };
});

export const loadSharedQuote = cache(async (slug: string) => {
  const parsed = parseCustomerSlug(slug);
  if (!parsed) return null;
  const db = getDb();
  const [quote] = await db.select().from(quotes)
    .where(and(eq(quotes.shareToken, parsed.token), eq(quotes.organizationId, ORGANIZATION_ID))).limit(1);
  if (!quote || quote.number.toLowerCase() !== parsed.number) return null;
  const [base, lines] = await Promise.all([
    organizationAndCustomer(quote.customerId),
    db.select().from(quoteItems).where(eq(quoteItems.quoteId, quote.id)).orderBy(asc(quoteItems.sortOrder)),
  ]);
  if (!base) return null;
  return { ...base, kind: "quote" as const, doc: { ...quote, shareToken: null, createdBy: "" }, lines, itemNames: await itemNamesFor(lines) };
});

export const loadSharedJobOrder = cache(async (slug: string) => {
  const parsed = parseCustomerSlug(slug);
  if (!parsed) return null;
  const [order] = await getDb().select().from(jobOrders)
    .where(and(eq(jobOrders.shareToken, parsed.token), eq(jobOrders.organizationId, ORGANIZATION_ID))).limit(1);
  if (!order || jobOrderReference(order).toLowerCase() !== parsed.number) return null;
  const base = await organizationAndCustomer(order.customerId);
  if (!base) return null;
  const publicOrder: JobOrderRecord = {
    id: order.id, number: order.number, customerId: order.customerId, subject: order.subject, pickupDate: order.pickupDate,
    notes: order.notes, status: order.status, columns: order.columns, rows: order.rows, shareToken: null, createdBy: "",
    createdAt: String(order.createdAt),
  };
  return { ...base, order: publicOrder };
});
