import { and, desc, eq, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { legacyFiles, maxUploadSize } from "@/lib/inbox-attachments";
import { z } from "zod";
import { activeInboxAdmin } from "@/lib/inbox-member";
import { getDb, withWriteTransaction } from "@/db";
import { activityLogs, messengerMessages as m } from "@/db/schema";

import { canSendReplies, pageIdentifier, replyAllowed, sendManualReply } from "@/lib/messenger";

export const dynamic = "force-dynamic";
function error(message: string, status: number) { return Response.json({ error: message }, { status }); }
function thread(page: string, contact: string) { return and(eq(m.pageId, page), eq(m.contactId, contact)); }
async function lastIncoming(page: string, contact: string) {
  const [row] = await getDb().select({ time: m.sentAt }).from(m)
    .where(and(thread(page, contact), eq(m.direction, "in"))).orderBy(desc(m.sentAt)).limit(1);
  return row?.time;
}
export async function GET(request: Request) {
  if (!await activeInboxAdmin()) return error("An active administrator account is required to use Inbox.", 403);
  if (!pageIdentifier.test(process.env.META_PAGE_ID ?? "")) return Response.json({ configured: false });
  const page = process.env.META_PAGE_ID!, contact = new URL(request.url).searchParams.get("contact");
  const db = getDb();
  if (contact !== null) {
    if (!pageIdentifier.test(contact)) return error("Invalid conversation.", 400);
    const [rows, last] = await Promise.all([
      db.select({ id: m.id, body: m.body, time: m.sentAt, direction: m.direction, state: m.state, actor: m.actorName, media: m.media })
        .from(m).where(thread(page, contact)).orderBy(desc(m.sentAt), desc(m.id)).limit(100), lastIncoming(page, contact),
    ]);
    return Response.json({ configured: true, messages: rows.reverse().map(({ media, ...row }) => ({ ...row, files: media?.files ?? (row.direction === "in" ? legacyFiles(row.body) : []) })), sendingEnabled: canSendReplies(), canReply: canSendReplies() && replyAllowed(last) });
  }
  const rows = await db.selectDistinctOn([m.contactId], { contact: m.contactId, body: m.body, time: m.sentAt,
    name: sql<string | null>`(select known.actor_name from messenger_messages known where known.page_id = ${m.pageId} and known.contact_id = ${m.contactId} and known.direction = 'in' and known.actor_name is not null order by known.sent_at desc limit 1)`,
  })
    .from(m).where(eq(m.pageId, page)).orderBy(m.contactId, desc(m.sentAt), desc(m.id));
  return Response.json({ configured: true, profilesEnabled: canSendReplies(), conversations: rows.sort((a,b) => Date.parse(b.time) - Date.parse(a.time)) });
}
const reply = z.object({ contact: z.string().regex(pageIdentifier), text: z.string().trim().min(1).max(2000), requestId: z.string().uuid() });
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return error("Invalid request origin.", 403);
  const actor = await activeInboxAdmin();
  if (!actor) return error("An active administrator account is required to use Inbox.", 403);
  if (!canSendReplies()) return error("Facebook Page setup is required.", 503);
  let input: unknown;
  let file: File | undefined;
  if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
    if (Number(request.headers.get("content-length")) > maxUploadSize + 65536) return error("Choose a file up to 4 MiB.", 413);
    const form = await request.formData().catch(() => null);
    const entry = form?.get("file");
    if (!(entry instanceof File) || !entry.name || entry.name.length > 240 || !entry.size || entry.size > maxUploadSize)
      return error("Choose a nonempty file up to 4 MiB.", 400);
    file = entry;
    input = { contact: form?.get("contact"), requestId: form?.get("requestId"), text: entry.name };
  } else input = await request.json().catch(() => null);
  const parsed = reply.safeParse(input);
  if (!parsed.success) return error("Choose a conversation and enter up to 2,000 characters.", 400);
  const { contact, text, requestId } = parsed.data, page = process.env.META_PAGE_ID!;
  const id = "reply:" + requestId;
  const media = file ? {
    files: [{ type: /^image\/(jpeg|png|gif|webp)$/i.test(file.type) ? "image" : "file", name: file.name }],
    digest: createHash("sha256").update(Buffer.from(await file.arrayBuffer())).digest("hex"),
  } : null;
  const existing = async () => {
    const [row] = await getDb().select().from(m).where(eq(m.id,id));
    if (row?.actorId !== actor.id || row.pageId !== page || row.contactId !== contact || row.body !== text || row.media?.digest !== media?.digest)
      return error("This reply reference is already used.", 409);
    return Response.json({ state: row.state });
  };
  if (!replyAllowed(await lastIncoming(page, contact))) return error("The reply window has closed. Wait for another customer message.", 409);
  const inserted = await getDb().insert(m).values({ id, pageId: page, contactId: contact, direction: "out",
    body: text, media, state: "sending", actorId: actor.id, actorName: actor.name }).onConflictDoNothing().returning();
  if (!inserted.length) return existing();
  const { state, messageId } = await sendManualReply(contact, text, file);
  await withWriteTransaction(async () => {
    await getDb().update(m).set({ state, ...(media && messageId ? { media: { ...media, messageId } } : {}) }).where(eq(m.id, id));
    if (state === "sent") await getDb().insert(activityLogs).values({ id: crypto.randomUUID(), organizationId: "teknolikha",
      actorId: actor.id, actorName: actor.name, action: "Reply on Messenger", reference: "Messenger contact " + contact });
  });
  return Response.json({ state });
}
