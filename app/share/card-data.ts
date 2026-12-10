import { createHmac, timingSafeEqual } from "node:crypto";

// What a link preview card shows. It travels inside the card's own address, signed, so drawing the card
// never waits on the database: a cold database plus a cold server took ~8-10 seconds, longer than
// Facebook waits for a picture. The signature stops anyone making other cards on this site.

export type CardData = {
  kindLabel: string;
  reference: string;
  business: string;
  customer: string;
  amountLabel: string;
  amount: string;
  detail: string;
  // What the white box lists (job order sizes, e.g. "S-4, M-9"), shown with the total beside it.
  list?: { label: string; text: string };
};

function sign(payload: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is needed to sign link preview cards.");
  return createHmac("sha256", secret).update("share-card:" + payload).digest("base64url").slice(0, 22);
}

// "/share/card?d=…&s=…" for this card. The address changes whenever the card would.
export function cardAddress(data: CardData) {
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `/share/card?d=${payload}&s=${sign(payload)}`;
}

// The card in an address, or null when it was changed or made elsewhere.
export function readCard(payload: string | null, signature: string | null): CardData | null {
  if (!payload || !signature || payload.length > 4000) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as CardData;
  } catch {
    return null;
  }
}
