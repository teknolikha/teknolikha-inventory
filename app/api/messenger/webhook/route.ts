import { getDb } from "@/db";
import { messengerMessages } from "@/db/schema";
import { incoming, matchesSecret, verified } from "@/lib/messenger";

export async function GET(request: Request) {
  const p = new URL(request.url).searchParams, token = process.env.META_WEBHOOK_VERIFY_TOKEN;
  if (!token || p.get("hub.mode") !== "subscribe" || !matchesSecret(p.get("hub.verify_token") ?? "", token))
    return new Response(null, { status: 403 });
  return new Response(p.get("hub.challenge"), { headers: { "Content-Type": "text/plain" } });
}
export async function POST(request: Request) {
  const page = process.env.META_PAGE_ID, secret = process.env.META_APP_SECRET;
  if (!page || !secret) return new Response(null, { status: 503 });
  const raw = Buffer.from(await request.arrayBuffer());
  if (!verified(raw, request.headers.get("x-hub-signature-256") ?? "", secret)) return new Response(null, { status: 403 });
  let rows;
  try { rows = incoming(JSON.parse(raw.toString()), page); }
  catch { return new Response(null, { status: 400 }); }
  if (rows.length) await getDb().insert(messengerMessages).values(rows).onConflictDoNothing();
  return new Response("OK");
}
