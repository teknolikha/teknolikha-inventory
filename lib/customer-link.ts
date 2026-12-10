// Customer links: /invoices/<invoice number>-<secret code>, e.g. /invoices/tkn-inv-2026-0016-k3x9q2m7p4w8z1d5.
// This app serves them under /share; NEXT_PUBLIC_CUSTOMER_LINK_BASE can point them at another site
// (for example https://teknolikha.vercel.app) once that site forwards /invoices/* here.

export function customerInvoicePath(number: string, token: string) {
  return "/invoices/" + number.toLowerCase() + "-" + token;
}

export function customerLinkBase(origin: string) {
  const base = process.env.NEXT_PUBLIC_CUSTOMER_LINK_BASE?.trim().replace(/\/+$/, "");
  return base || origin + "/share";
}

// Splits "tkn-inv-2026-0016-k3x9q2m7p4w8z1d5" into the invoice number and the secret code.
export function parseCustomerSlug(slug: string) {
  const match = /^([a-z0-9][a-z0-9-]{0,39})-([a-z0-9]{16})$/.exec(slug.toLowerCase());
  return match ? { number: match[1], token: match[2] } : null;
}
