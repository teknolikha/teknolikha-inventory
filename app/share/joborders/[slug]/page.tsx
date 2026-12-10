import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { previewMetadata } from "../../preview";
import { CustomerJobOrder } from "../../customer-document";
import { loadSharedJobOrder } from "../../load";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

// Public, read-only job order for the customer to check (see load.ts for how the link is checked).
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return previewMetadata("joborders", (await params).slug);
}

export default async function SharedJobOrderPage({ params }: Props) {
  const data = await loadSharedJobOrder((await params).slug);
  if (!data) notFound();
  return <CustomerJobOrder {...data} />;
}
