import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb } from "../../../../db";
import { customers, invoiceItems, invoices, items, organizations, payments } from "../../../../db/schema";
import { parseCustomerSlug } from "../../../../lib/customer-link";
import { CustomerInvoice } from "../../customer-invoice";

export const dynamic = "force-dynamic";

const ORGANIZATION_ID = "teknolikha";

// Public, read-only invoice for the customer. No sign-in: the secret code in the link is the key,
// and the invoice number must match it too. Only what the customer needs is sent to the page.
const load = cache(async (slug: string) => {
  const parsed = parseCustomerSlug(slug);
  if (!parsed) return null;
  const db = getDb();
  const [invoice] = await db.select().from(invoices)
    .where(and(eq(invoices.shareToken, parsed.token), eq(invoices.organizationId, ORGANIZATION_ID))).limit(1);
  if (!invoice || invoice.number.toLowerCase() !== parsed.number) return null;
  const [[organization], [customer], lines, paid] = await Promise.all([
    db.select().from(organizations).where(eq(organizations.id, ORGANIZATION_ID)).limit(1),
    db.select().from(customers).where(eq(customers.id, invoice.customerId)).limit(1),
    db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, invoice.id)).orderBy(asc(invoiceItems.sortOrder)),
    db.select({ paymentDate: payments.paymentDate, method: payments.method, amount: payments.amount })
      .from(payments).where(eq(payments.invoiceId, invoice.id)).orderBy(asc(payments.paymentDate)),
  ]);
  if (!organization) return null;
  const itemIds = lines.map(line => line.itemId).filter((id): id is string => Boolean(id));
  const names = itemIds.length ? await db.select({ id: items.id, name: items.name }).from(items).where(inArray(items.id, itemIds)) : [];
  return {
    invoice: { ...invoice, shareToken: null, createdBy: "" },
    lines,
    payments: paid,
    itemNames: Object.fromEntries(names.map(item => [item.id, item.name])),
    customer: { name: customer?.name || "Customer", contactName: customer?.contactName || "", billingAddress: customer?.billingAddress || "", tin: customer?.tin || "" },
    organization: {
      name: organization.name, address: organization.address, phone: organization.phone, email: organization.email, tin: organization.tin,
      logoUrl: organization.logoUrl, paymentInstructions: organization.paymentInstructions, pdfTemplates: organization.pdfTemplates,
    },
  };
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const data = await load((await params).slug);
  return {
    title: data ? `Invoice ${data.invoice.number} · ${data.organization.name}` : "Invoice not found",
    robots: { index: false, follow: false },
  };
}

export default async function CustomerInvoicePage({ params }: { params: Promise<{ slug: string }> }) {
  const data = await load((await params).slug);
  if (!data) notFound();
  return <CustomerInvoice {...data} />;
}
