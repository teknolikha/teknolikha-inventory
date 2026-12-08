import { and, desc, eq, isNull, isNotNull } from "drizzle-orm";
import { getDb } from "@/db";
import { messengerMessages as messages } from "@/db/schema";
import { activeInboxAdmin } from "@/lib/inbox-member";
import { canSendReplies, pageIdentifier } from "@/lib/messenger";

export async function GET(request: Request) {
  if (!await activeInboxAdmin()) return new Response(null, { status: 403 });
  const page = process.env.META_PAGE_ID, contact = new URL(request.url).searchParams.get("contact");
  if (!page || !contact || !pageIdentifier.test(contact)) return new Response(null, { status: 400 });
  const inbound = and(eq(messages.pageId, page), eq(messages.contactId, contact), eq(messages.direction, "in"));
  const db = getDb();
  const [known] = await db.select({ name: messages.actorName }).from(messages)
    .where(and(inbound, isNotNull(messages.actorName))).limit(1);

  const [latest] = await db.select({ id: messages.id }).from(messages)
    .where(inbound).orderBy(desc(messages.sentAt)).limit(1);
  if (!latest) return new Response(null, { status: 404 });
  if (!canSendReplies()) return Response.json({ name: known?.name ?? null, photo: null });
  const graph = "https://graph.facebook.com/" + process.env.META_GRAPH_VERSION + "/";
  const read = async (path: string) => {
    const response = await fetch(graph + path, {
      headers: { Authorization: "Bearer " + process.env.META_PAGE_ACCESS_TOKEN }, cache: "no-store", signal: AbortSignal.timeout(5000),
    });
    return response.ok ? response.json() : null;
  };
  let name = known?.name || "";
  let photo: string | null = null;
  try {
    const profile = await read(contact + "?fields=first_name,last_name,profile_pic");
    const candidate = profile?.profile_pic || (await read(contact + "/picture?redirect=false&type=normal"))?.data?.url;
    if (typeof candidate === "string") {
      const url = new URL(candidate);
      if (url.protocol === "https:" && /(^|\.)(fbcdn\.net|facebook\.com|fbsbx\.com)$/.test(url.hostname) && !url.searchParams.has("access_token")) photo = url.href;
    }
    name = [profile?.first_name, profile?.last_name].filter(s => typeof s === "string" && s.trim()).join(" ").trim() || name;
    if (!name) {
      const conversation = await read(page + "/conversations?platform=messenger&user_id=" + contact + "&fields=participants&limit=1");
      const people: { id: string; name?: string }[] = conversation?.data?.[0]?.participants?.data ?? [];
      name = people.find(person => person.id === contact)?.name?.trim() || "";
    }
    name = name.slice(0, 200);
  } catch { /* Leave the conversation accessible when Messenger cannot return a profile. */ }
  if (name && !known) await db.update(messages).set({ actorName: name }).where(and(eq(messages.id, latest.id), isNull(messages.actorName)));
  return Response.json({ name: name || null, photo });
}
