import { previewImage, previewSize } from "../../preview";

// The picture in the link preview card.
export const size = previewSize;
export const contentType = "image/png";
export const alt = "Customer link preview";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  return previewImage("joborders", (await params).slug);
}
