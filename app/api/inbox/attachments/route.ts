import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { messengerMessages as messages } from "@/db/schema";
import { activeInboxAdmin } from "@/lib/inbox-member";
import { legacyFiles, messengerFileUrl, type InboxFile } from "@/lib/inbox-attachments";
import { canSendReplies } from "@/lib/messenger";

export async function GET(request: Request) {
  if (!await activeInboxAdmin()) return new Response(null, { status: 403 });
  const id = new URL(request.url).searchParams.get("id"), page = process.env.META_PAGE_ID;
  if (!id || !page) return new Response(null, { status: 400 });
  const [row] = await getDb().select({ media: messages.media, body: messages.body, direction: messages.direction })
    .from(messages).where(and(eq(messages.id, id), eq(messages.pageId, page))).limit(1);
  if (!row) return new Response(null, { status: 404 });
  let files = row.media?.files ?? (row.direction === "in" ? legacyFiles(row.body) : []);
  const prefix = "meta:" + page + ":";
  const mid = row.media?.messageId || (id.startsWith(prefix) ? id.slice(prefix.length) : null);
  if (files.length && mid && canSendReplies()) {
    try {
      const response = await fetch("https://graph.facebook.com/" + process.env.META_GRAPH_VERSION + "/" + encodeURIComponent(mid) + "?fields=attachments.limit(100)", {
        headers: { Authorization: "Bearer " + process.env.META_PAGE_ACCESS_TOKEN }, cache: "no-store", signal: AbortSignal.timeout(6000),
      });
      if (response.ok) {
        const remote = (await response.json()).attachments?.data;
        if (Array.isArray(remote) && remote.length) files = remote.map((a, i): InboxFile => ({
          type: a.image_data ? "image" : files[i]?.type || "file",
          name: a.name || files[i]?.name || "Attachment",
          url: messengerFileUrl(a.image_data?.url || a.image_data?.preview_url || a.file_url || a.video_data?.url || a.audio_data?.url) || files[i]?.url,
        }));
      }
    } catch { /* A saved webhook link may still be usable. */ }
  }
  return Response.json({ files }, { headers: { "Cache-Control": "private, no-store" } });
}
