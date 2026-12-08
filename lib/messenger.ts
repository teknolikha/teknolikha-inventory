import { createHmac, timingSafeEqual } from "node:crypto";
import { messengerFileUrl } from "./inbox-attachments";
import { z } from "zod";

export const pageIdentifier = /^\d{1,32}$/;
export function canSendReplies() {
  return pageIdentifier.test(process.env.META_PAGE_ID ?? "") &&
    /^v\d{1,3}\.0$/.test(process.env.META_GRAPH_VERSION ?? "") &&
    Boolean(process.env.META_PAGE_ACCESS_TOKEN);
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
    attachments: z.array(z.object({ type: z.string(), name: z.string().nullish(), payload: z.object({ url: z.string().nullish() }).nullish() })).optional(),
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
    const files = message.attachments?.map(a => ({ type: a.type, name: a.name || (a.type === "image" ? "Photo" : "Attachment"), url: messengerFileUrl(a.payload?.url) }));
    const attachments = message.attachments?.map(a => "[" + a.type + " attachment]").join(" ");
    return [{ id: "meta:" + page + ":" + message.mid, pageId: page, contactId: sender.id,
      sentAt: new Date(Math.min(timestamp, Date.now())).toISOString(), body: [message.text, attachments].filter(Boolean).join("\n") || "[Messenger message]",
      media: files?.length ? { files, messageId: message.mid } : null,
      direction: "in", state: "received" }];
  }));
}
export function replyAllowed(lastIncoming: string | undefined, now = Date.now()) {
  return !!lastIncoming && Date.parse(lastIncoming) > now - 86400000;
}
type SendResult = { state: "sent" | "failed" | "unknown"; messageId?: string };
export async function sendManualReply(contact: string, text: string, file?: File): Promise<SendResult> {
  const page = "https://graph.facebook.com/" + process.env.META_GRAPH_VERSION + "/" + process.env.META_PAGE_ID;
  const headers = { Authorization: "Bearer " + process.env.META_PAGE_ACCESS_TOKEN };
  let message: object = { text };
  if (file) {
    const type = /^image\/(jpeg|png|gif|webp)$/i.test(file.type) ? "image" : "file";
    const form = new FormData();
    form.set("message", JSON.stringify({ attachment: { type, payload: { is_reusable: true } } }));
    form.set("filedata", file, file.name);
    try {
      const response = await fetch(page + "/message_attachments", { method: "POST", headers, body: form, signal: AbortSignal.timeout(30000) });
      const uploaded = await response.json();
      if (!response.ok || typeof uploaded.attachment_id !== "string") return { state: "failed" };
      message = { attachment: { type, payload: { attachment_id: uploaded.attachment_id } } };
    } catch { return { state: "failed" }; }
  }
  try {
    const response = await fetch(page + "/messages", {
      method: "POST", headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_type: "RESPONSE", recipient: { id: contact }, message }),
      signal: AbortSignal.timeout(15000), cache: "no-store",
    });
    const data = await response.json();
    if (response.ok && typeof data?.message_id === "string") return { state: "sent", messageId: data.message_id };
    return { state: response.status >= 400 && response.status < 500 && data?.error ? "failed" : "unknown" };
  } catch { return { state: "unknown" }; }
}
