import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { previewMetadata } from "../../preview";
import { CustomerDocument } from "../../customer-document";
import { loadSharedInvoice } from "../../load";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

// Public, read-only invoice for the customer (see load.ts for how the link is checked).
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return previewMetadata("invoices", (await params).slug);
}

export default async function SharedInvoicePage({ params }: Props) {
  const data = await loadSharedInvoice((await params).slug);
  if (!data) notFound();
  return <CustomerDocument {...data} />;
}
