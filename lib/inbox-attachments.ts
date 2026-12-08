export type InboxFile = { type: string; name: string; url?: string };
export type InboxMedia = { files: InboxFile[]; messageId?: string; digest?: string };
export const maxUploadSize = 4 * 1024 * 1024;

export function messengerFileUrl(value: unknown) {
  if (typeof value !== "string") return;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password && !url.searchParams.has("access_token")
      && /(^|\.)(fbcdn\.net|fbsbx\.com|facebook\.com)$/.test(url.hostname)) return url.href;
  } catch { /* Some Messenger events only contain an attachment type. */ }
}

// Older webhook versions appended a final line containing one or more attachment labels.
export function legacyFiles(body: string): InboxFile[] {
  const line = body.trimEnd().split("\n").pop()?.trim() ?? "";
  if (!/^(?:\[(?:image|file|audio|video) attachment\]\s*)+$/.test(line)) return [];
  return Array.from(line.matchAll(/\[(image|file|audio|video) attachment\]/g), match => ({
    type: match[1], name: match[1] === "image" ? "Photo" : "Attachment",
  }));
}
