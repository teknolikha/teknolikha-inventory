import { readCard } from "../card-data";
import { previewCard } from "../preview-card";

// The link preview picture. Its details come signed in the address, so no database lookup is needed.
export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const data = readCard(params.get("d"), params.get("s"));
  return data ? previewCard(data) : new Response("Not found", { status: 404 });
}
