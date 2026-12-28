import { auth } from "@/auth";
import { liveVersion } from "../../../lib/live-version";

// Asked every few seconds by each open app: has anything changed? Kept to one tiny query; it returns no business data.
export async function GET() {
  try {
    if (!(await auth())?.user?.id) return Response.json({ error: "Please sign in." }, { status: 401 });
    return Response.json(await liveVersion(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Live check failed", error);
    return Response.json({ error: "Live updates are unavailable right now." }, { status: 500 });
  }
}
