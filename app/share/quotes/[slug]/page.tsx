import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { previewMetadata } from "../../preview";
import { CustomerDocument } from "../../customer-document";
import { loadSharedQuote } from "../../load";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

// Public, read-only quote for the customer (see load.ts for how the link is checked).
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return previewMetadata("quotes", (await params).slug);
}

export default async function SharedQuotePage({ params }: Props) {
  const data = await loadSharedQuote((await params).slug);
  if (!data) notFound();
  return <CustomerDocument {...data} />;
}
