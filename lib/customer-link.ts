// Customer links: /<kind>/<reference>-<secret code>, e.g. /invoices/tkn-inv-2026-0016-k3x9q2m7p4w8z1d5
// or /joborders/jo-003-k3x9q2m7p4w8z1d5. This app serves them under /share; NEXT_PUBLIC_CUSTOMER_LINK_BASE
// can point them at another site (for example https://teknolikha.vercel.app) once that site forwards them here.

export type SharedKind = "invoices" | "quotes" | "joborders";

export function customerLinkBase(origin: string) {
  const base = process.env.NEXT_PUBLIC_CUSTOMER_LINK_BASE?.trim().replace(/\/+$/, "");
  return base || origin + "/share";
}

export function customerLink(origin: string, kind: SharedKind, reference: string, token: string) {
  return customerLinkBase(origin) + "/" + kind + "/" + reference.toLowerCase() + "-" + token;
}

// Splits "tkn-inv-2026-0016-k3x9q2m7p4w8z1d5" into the reference and the secret code.
export function parseCustomerSlug(slug: string) {
  const match = /^([a-z0-9][a-z0-9-]{0,39})-([a-z0-9]{16})$/.exec(slug.toLowerCase());
  return match ? { number: match[1], token: match[2] } : null;
}

// 16 random lowercase letters and digits (about 82 bits), so customer links cannot be guessed.
export function newShareToken() {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join("");
}

// Copies text; false when the browser blocks the clipboard.
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// Asks for the link's preview picture in the background, so it is drawn and cached before the link is
// pasted in Messenger (Facebook gives up if the picture is slow). Failures are ignored.
export function warmPreview(link: string) {
  void fetch(link, { credentials: "omit" })
    .then(response => response.text())
    .then(html => {
      const image = /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1];
      if (image) return fetch(image.replaceAll("&amp;", "&"), { credentials: "omit" });
    })
    .catch(() => undefined);
}
