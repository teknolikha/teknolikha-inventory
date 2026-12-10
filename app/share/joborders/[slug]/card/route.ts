import { previewCard } from "../../../preview-card";

// The link preview picture for this customer link.
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return previewCard("joborders", (await params).slug);
}
