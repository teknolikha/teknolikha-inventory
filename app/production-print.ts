import { sizeSummary } from "../lib/job-orders";
import type { PrintCompany } from "./inventory-print";

// Printable production card (A4) to hand to the people making the order: pickup details, items, description with
// pictures and the job order list, with boxes to tick and sign-off lines. No prices or balance.

export type PrintCard = {
  customer: string; column: string; assignee: string; invoice: string; jobOrder: string; subject: string; pickup: string; pickupAt: string;
  items: { name: string; description: string; quantity: string }[]; totalItems: string;
  // Already-safe HTML from the description editor.
  descriptionHtml: string;
  order: { columns: string[]; rows: string[][]; notes: string } | null;
};

const escape = (text: string) => text.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function productionCardHtml(card: PrintCard, company: PrintCompany, printedBy: string, origin: string) {
  const printed = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" }).format(new Date());
  const fact = (label: string, value: string, strong = false) => value ? `<div class="${strong ? "key" : ""}"><span>${label}</span><strong>${escape(value)}</strong></div>` : "";
  const box = `<td class="box"><i></i></td>`;
  const items = card.items.length ? `<section><h2>Items to make <em>${escape(card.totalItems)}</em></h2>
    <table><thead><tr><th class="n">#</th><th>Item</th><th class="qty">Quantity</th><th class="box">Done</th></tr></thead><tbody>
    ${card.items.map((item, i) => `<tr><td class="n">${i + 1}</td><td><b>${escape(item.name || item.description)}</b>${item.name && item.description ? `<p>${escape(item.description)}</p>` : ""}</td><td class="qty"><b>${escape(item.quantity)}</b></td>${box}</tr>`).join("")}
    </tbody></table></section>` : "";
  const sizes = card.order ? sizeSummary(card.order.columns, card.order.rows) : null;
  const order = card.order && sizes ? `<section><h2>Job order ${escape(card.jobOrder)} <em>${sizes.total} pcs</em></h2>
    ${card.order.notes ? `<p class="notes">${escape(card.order.notes)}</p>` : ""}
    ${sizes.sizes.length ? `<p class="sizes">${sizes.sizes.map(([size, count]) => `<span><b>${escape(size)}</b> ${count}</span>`).join("")}</p>` : ""}
    <table class="list"><thead><tr><th class="n">#</th>${card.order.columns.map(c => `<th>${escape(c)}</th>`).join("")}<th class="box">Done</th></tr></thead><tbody>
    ${card.order.rows.map((row, i) => `<tr><td class="n">${i + 1}</td>${card.order!.columns.map((_, c) => `<td>${escape(row[c] ?? "")}</td>`).join("")}${box}</tr>`).join("")}
    </tbody></table></section>` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><base href="${escape(origin)}/"><title>${escape(["Production card", card.customer, card.invoice].filter(Boolean).join(" · "))}</title><style>
  @page { size: A4; margin: 12mm; @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8px system-ui, sans-serif; color: #64748b; } }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; font: 12px/1.45 "Segoe UI", system-ui, -apple-system, sans-serif; color: #0f172a; overflow-wrap: anywhere; }
  .page { max-width: 186mm; margin: 0 auto; padding: 8mm 0; } @media print { .page { padding: 0; } }
  header { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding-bottom: 10px; border-bottom: 3px solid #7c4dff; }
  .brand { display: flex; gap: 10px; align-items: center; font-size: 16px; font-weight: 700; } .brand img { width: 44px; height: 44px; object-fit: contain; }
  .title { text-align: right; } .title b { display: block; font-size: 17px; letter-spacing: .1em; color: #7c4dff; } .title span { color: #64748b; font-size: 10px; }
  h1 { margin: 14px 0 0; font-size: 26px; line-height: 1.2; } .subject { margin: 2px 0 0; color: #475569; font-size: 14px; }
  .facts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px; margin: 12px 0 0; }
  .facts div { border: 1px solid #cbd5e1; border-radius: 7px; padding: 6px 10px; } .facts .key { border: 2px solid #7c4dff; background: #f4efff; }
  .facts span { display: block; color: #64748b; font-size: 9px; font-weight: 600; text-transform: uppercase; letter-spacing: .07em; } .facts strong { font-size: 14px; }
  section { margin-top: 18px; } h2 { margin: 0 0 7px; font-size: 13px; text-transform: uppercase; letter-spacing: .06em; break-after: avoid; } h2 em { float: right; font-style: normal; color: #4c1d95; text-transform: none; letter-spacing: 0; }
  table { width: 100%; border-collapse: collapse; } thead { display: table-header-group; } tr { break-inside: avoid; }
  th { background: #1e1b4b; color: #fff; font-size: 10px; text-align: left; padding: 6px 8px; } td { border: 1px solid #cbd5e1; padding: 6px 8px; vertical-align: top; } td p { margin: 2px 0 0; color: #475569; white-space: pre-wrap; }
  .list td { padding: 4px 8px; } .n { width: 30px; color: #64748b; } th.n { color: #fff; } .qty { width: 90px; text-align: right; white-space: nowrap; } td.qty { font-size: 14px; }
  .box { width: 50px; text-align: center; } .box i { display: inline-block; width: 14px; height: 14px; border: 1.5px solid #0f172a; border-radius: 3px; vertical-align: middle; }
  .notes { white-space: pre-wrap; margin: 0 0 7px; color: #475569; } .sizes { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 8px; } .sizes span { border: 1px solid #cbd5e1; border-radius: 6px; padding: 2px 9px; }
  .details { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 14px; } .details > :first-child { margin-top: 0; } .details > :last-child { margin-bottom: 0; } .details p { margin: 6px 0; } .details h1, .details h2, .details h3 { font-size: 15px; margin: 10px 0 4px; text-transform: none; letter-spacing: 0; }
  .details img { display: block; max-width: 100%; max-height: 100mm; margin: 6px auto; break-inside: avoid; } .details ul[data-type="taskList"] { list-style: none; padding-left: 0; } .details ul[data-type="taskList"] li { display: flex; gap: 7px; } .details li p { margin: 0; }
  .details blockquote { margin: 6px 0; padding-left: 10px; border-left: 3px solid #cbd5e1; } .details pre { white-space: pre-wrap; }
  .signatures { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; margin-top: 44px; break-inside: avoid; } .signatures div { border-top: 1px solid #0f172a; padding-top: 4px; font-size: 10px; color: #475569; } .signatures b { display: block; color: #0f172a; font-size: 11px; }
  </style></head><body><div class="page">
  <header><div class="brand"><img src="${escape(new URL(company.logoUrl || "/teknolikha-logo.svg", origin).href)}" alt="">${escape(company.name)}</div>
    <div class="title"><b>PRODUCTION CARD</b><span>Printed ${escape(printed)}</span></div></header>
  <h1>${escape(card.customer)}</h1>${card.subject && card.subject !== card.invoice ? `<p class="subject">${escape(card.subject)}</p>` : ""}
  <div class="facts">${fact("Pickup date", card.pickup || "Not set", true)}${fact("Pickup at", card.pickupAt, true)}${fact("Assigned to", card.assignee || "Not assigned")}${fact("Invoice", card.invoice)}${fact("Job order", card.jobOrder)}${fact("Stage", card.column)}</div>
  ${items}
  ${card.descriptionHtml ? `<section><h2>Description</h2><div class="details">${card.descriptionHtml}</div></section>` : ""}
  ${order}
  <div class="signatures"><div><b>Handed over by</b>${escape(printedBy)}</div><div><b>Received by</b>Name and signature</div><div><b>Finished on</b>Date and signature</div></div>
  </div></body></html>`;
}

// Opens the sheet in a new tab and prints it once its pictures have loaded. False when pop-ups are blocked.
export function printProductionCard(card: PrintCard, company: PrintCompany, printedBy: string) {
  const html = productionCardHtml(card, company, printedBy, window.location.origin)
    .replace("</body>", `<script>window.addEventListener("load", () => setTimeout(() => { window.focus(); window.print(); }, 250));</script></body>`);
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const sheet = window.open(url, "_blank");
  if (!sheet) { URL.revokeObjectURL(url); return false; }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}
