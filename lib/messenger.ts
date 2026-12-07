import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const pageIdentifier = /^\d{1,32}$/;
export function configured() {
  return pageIdentifier.test(process.env.META_PAGE_ID ?? "") &&
    /^v\d{1,3}\.0$/.test(process.env.META_GRAPH_VERSION ?? "") &&
    Boolean(process.env.META_APP_SECRET && process.env.META_PAGE_ACCESS_TOKEN && process.env.META_WEBHOOK_VERIFY_TOKEN);
}
export function matchesSecret(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function verified(body: Buffer, signature: string, secret: string) {
  return !!secret && matchesSecret(signature, "sha256=" + createHmac("sha256", secret).update(body).digest("hex"));
}
const eventSchema = z.object({
  sender: z.object({ id: z.string().regex(pageIdentifier) }),
  recipient: z.object({ id: z.string() }),
  timestamp: z.number().int().positive().max(8640000000000000),
  message: z.object({
    mid: z.string().min(1), text: z.string().optional(), is_echo: z.boolean().optional(),
    attachments: z.array(z.object({ type: z.string() })).optional(),
  }),
});
const notification = z.object({
  object: z.string(),
  entry: z.array(z.object({ id: z.string(), messaging: z.array(z.unknown()).optional() })),
});
export function incoming(payload: unknown, page: string) {
  const data = notification.parse(payload);
  if (data.object !== "page") return [];
  return data.entry.filter(e => e.id === page).flatMap(entry => (entry.messaging ?? []).flatMap(raw => {
    const result = eventSchema.safeParse(raw);
    if (!result.success) return [];
    const { message, sender, recipient, timestamp } = result.data;
    if (message.is_echo || recipient.id !== page || sender.id === page) return [];
    const attachments = message.attachments?.map(a => "[" + a.type + " attachment]").join(" ");
    return [{ id: "meta:" + page + ":" + message.mid, pageId: page, contactId: sender.id,
      sentAt: new Date(Math.min(timestamp, Date.now())).toISOString(), body: [message.text, attachments].filter(Boolean).join("\n") || "[Messenger message]",
      direction: "in", state: "received" }];
  }));
}
export function replyAllowed(lastIncoming: string | undefined, now = Date.now()) {
  return !!lastIncoming && Date.parse(lastIncoming) > now - 86400000;
}
export async function sendManualReply(contact: string, text: string): Promise<"sent" | "failed" | "unknown"> {
  try {
    const result = await fetch("https://graph.facebook.com/" + process.env.META_GRAPH_VERSION + "/" + process.env.META_PAGE_ID + "/messages", {
      method: "POST", headers: { Authorization: "Bearer " + process.env.META_PAGE_ACCESS_TOKEN, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_type: "RESPONSE", recipient: { id: contact }, message: { text } }),
      signal: AbortSignal.timeout(15000), cache: "no-store",
    });
    const data = await result.json();
    if (result.ok && typeof data?.message_id === "string") return "sent";
    return result.status >= 400 && result.status < 500 && data?.error ? "failed" : "unknown";
  } catch { return "unknown"; }
}
