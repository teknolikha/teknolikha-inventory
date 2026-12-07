import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/auth";
import { getDb, withWriteTransaction } from "@/db";
import { activityLogs, messengerMessages as m } from "@/db/schema";
import { AppAccessError, ensureMember } from "@/lib/invoice-data";
import { configured, pageIdentifier, replyAllowed, sendManualReply } from "@/lib/messenger";

export const dynamic = "force-dynamic";
async function activeMember() {
  const user = (await auth())?.user;
  if (!user?.id || !user.email) return null;
  try { return await ensureMember({ userId: user.id, email: user.email, displayName: user.name || user.email }); }
  catch (e) { if (e instanceof AppAccessError) return null; throw e; }
}
function error(message: string, status: number) { return Response.json({ error: message }, { status }); }
function thread(page: string, contact: string) { return and(eq(m.pageId, page), eq(m.contactId, contact)); }
async function lastIncoming(page: string, contact: string) {
  const [row] = await getDb().select({ time: m.sentAt }).from(m)
    .where(and(thread(page, contact), eq(m.direction, "in"))).orderBy(desc(m.sentAt)).limit(1);
  return row?.time;
}
export async function GET(request: Request) {
  if (!await activeMember()) return error("Please sign in with an active team account.", 403);
  if (!configured()) return Response.json({ configured: false });
  const page = process.env.META_PAGE_ID!, contact = new URL(request.url).searchParams.get("contact");
  const db = getDb();
  if (contact !== null) {
    if (!pageIdentifier.test(contact)) return error("Invalid conversation.", 400);
    const [rows, last] = await Promise.all([
      db.select({ id: m.id, body: m.body, time: m.sentAt, direction: m.direction, state: m.state, actor: m.actorName })
        .from(m).where(thread(page, contact)).orderBy(desc(m.sentAt), desc(m.id)).limit(100), lastIncoming(page, contact),
    ]);
    return Response.json({ configured: true, messages: rows.reverse(), canReply: replyAllowed(last) });
  }
  const rows = await db.selectDistinctOn([m.contactId], { contact: m.contactId, body: m.body, time: m.sentAt })
    .from(m).where(eq(m.pageId, page)).orderBy(m.contactId, desc(m.sentAt), desc(m.id));
  return Response.json({ configured: true, conversations: rows.sort((a,b) => Date.parse(b.time) - Date.parse(a.time)) });
}
const reply = z.object({ contact: z.string().regex(pageIdentifier), text: z.string().trim().min(1).max(2000), requestId: z.string().uuid() });
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return error("Invalid request origin.", 403);
  const actor = await activeMember();
  if (!actor) return error("Please sign in with an active team account.", 403);
  if (!configured()) return error("Facebook Page setup is required.", 503);
  const parsed = reply.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return error("Choose a conversation and enter up to 2,000 characters.", 400);
  const { contact, text, requestId } = parsed.data, page = process.env.META_PAGE_ID!;
  const id = "reply:" + requestId;
  const existing = async () => {
    const [row] = await getDb().select().from(m).where(eq(m.id,id));
    if (row?.actorId !== actor.id || row.pageId !== page || row.contactId !== contact || row.body !== text)
      return error("This reply reference is already used.", 409);
    return Response.json({ state: row.state });
  };
  if (!replyAllowed(await lastIncoming(page, contact))) return error("The reply window has closed. Wait for another customer message.", 409);
  const inserted = await getDb().insert(m).values({ id, pageId: page, contactId: contact, direction: "out",
    body: text, state: "sending", actorId: actor.id, actorName: actor.name }).onConflictDoNothing().returning();
  if (!inserted.length) return existing();
  const state = await sendManualReply(contact, text);
  await withWriteTransaction(async () => {
    await getDb().update(m).set({ state }).where(eq(m.id, id));
    if (state === "sent") await getDb().insert(activityLogs).values({ id: crypto.randomUUID(), organizationId: "teknolikha",
      actorId: actor.id, actorName: actor.name, action: "Reply on Messenger", reference: "Messenger contact " + contact });
  });
  return Response.json({ state });
}
