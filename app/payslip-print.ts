import { displayDate } from "../lib/document-format";
import { SCHEDULES, type Payslip } from "../lib/payroll";
import type { PrintCompany } from "./inventory-print";

// Printable payslips, two to an A4 page with a cutting line between them: earnings beside deductions, the net pay,
// and lines to sign.

const escape = (text: string) => text.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const amount = (cents: number) => (cents / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function payslip(slip: Payslip, company: PrintCompany, origin: string) {
  const fact = (label: string, value: string) => value ? `<div><dt>${label}</dt><dd>${escape(value)}</dd></div>` : "";
  const line = (label: string, cents: number, hint = "") => `<tr><td>${escape(label)}${hint ? `<small>${escape(hint)}</small>` : ""}</td><td>${amount(cents)}</td></tr>`;
  const side = (title: string, rows: string, total: number) => `<table><thead><tr><th>${title}</th><th>Amount</th></tr></thead><tbody>${rows}<tr class="fill"><td></td><td></td></tr></tbody><tfoot><tr><td>Total</td><td>${amount(total)}</td></tr></tfoot></table>`;
  const earnings = line("Basic salary", slip.basic, slip.payType === "daily" ? `${slip.days} ${slip.days === 1 ? "day" : "days"} × ${amount(slip.rate)}` : "")
    + (slip.overtime ? line("Overtime", slip.overtime) : "") + (slip.bonus ? line("Bonus and other pay", slip.bonus) : "");
  const deductions = (slip.deductions ? line("Absences, late and others", slip.deductions) : "") + (slip.advance ? line("Cash advance", slip.advance) : "");
  const period = displayDate(slip.periodStart) + (slip.periodEnd === slip.periodStart ? "" : " – " + displayDate(slip.periodEnd));
  return `<article>
  <header><img src="${escape(new URL(company.logoUrl || "/teknolikha-logo.svg", origin).href)}" alt="">
    <div class="company"><strong>${escape(company.name)}</strong><span>${escape([company.address, company.phone].filter(Boolean).join("  ·  "))}</span></div><h1>Payslip</h1></header>
  <dl><div class="who"><dt>Employee</dt><dd>${escape(slip.staffName)}</dd></div>${fact("Position", slip.position)}${fact(slip.schedule === "oncall" ? "Dates worked" : "Pay period", period)}${fact("Date paid", displayDate(slip.paidOn))}${slip.schedule === "oncall" ? "" : fact("Payday", SCHEDULES[slip.schedule])}</dl>
  <div class="sides">${side("Earnings", earnings, slip.basic + slip.overtime + slip.bonus)}${side("Deductions", deductions || `<tr class="none"><td>None</td><td></td></tr>`, slip.deductions + slip.advance)}</div>
  <div class="net"><span>Net pay</span><strong>₱${amount(slip.net)}</strong></div>
  ${slip.note ? `<p class="note"><b>Note</b> ${escape(slip.note)}</p>` : ""}
  <div class="signatures"><div><strong>${escape(slip.createdBy)}</strong><span>Prepared by</span></div><div><strong>${escape(slip.staffName)}</strong><span>Received by · signature and date</span></div></div>
  </article>`;
}

export function payslipHtml(slips: Payslip[], company: PrintCompany, origin: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><base href="${escape(origin)}/"><title>${escape(slips.length === 1 ? "Payslip · " + slips[0].staffName : "Payslips")}</title><style>
  @page { size: A4; margin: 11mm 14mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0 auto; max-width: 182mm; font: 11.5px/1.45 "Segoe UI", system-ui, -apple-system, sans-serif; color: #1e1b2e; overflow-wrap: anywhere; }
  article { display: flex; flex-direction: column; min-height: 128mm; padding: 5mm 0; break-inside: avoid; } article:nth-child(even) { border-top: 1px dashed #b9b4c9; }
  article:nth-child(even) { break-after: page; } article:last-child { break-after: auto; }
  header { display: flex; align-items: center; gap: 12px; padding-bottom: 12px; border-bottom: 1.5px solid #1e1b2e; }
  header img { width: 40px; height: 34px; object-fit: contain; } .company { flex: 1; } .company strong { display: block; font-size: 14px; letter-spacing: .01em; } .company span { color: #6b6680; font-size: 10px; white-space: pre-wrap; }
  h1 { margin: 0; font: 400 27px/1 Georgia, "Times New Roman", serif; color: #5b34d6; }
  dl { display: grid; grid-template-columns: repeat(4, minmax(max-content, 1fr)); gap: 10px 14px; margin: 14px 0 16px; } .who { grid-column: 1 / -1; }
  dt { color: #6b6680; font-size: 10px; } dd { margin: 1px 0 0; font-weight: 600; } .who dd { font: 400 21px/1.25 Georgia, "Times New Roman", serif; }
  .sides { display: grid; grid-template-columns: 1fr 1fr; gap: 10mm; } table { width: 100%; height: 100%; border-collapse: collapse; } tbody { vertical-align: top; }
  th { padding: 0 0 5px; border-bottom: 1px solid #cfcadd; color: #6b6680; font-size: 10px; font-weight: 600; text-align: left; } th:last-child, td:last-child { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  td { padding: 6px 0 0; } td small { display: block; color: #6b6680; font-size: 10px; } .none td { color: #8b869c; } .fill { height: 100%; } .fill td { padding: 7px 0 0; } tfoot td { padding: 6px 0 0; border-top: 1px solid #cfcadd; font-weight: 600; }
  .net { display: flex; align-items: baseline; justify-content: space-between; margin-top: 14px; padding: 11px 16px; border-radius: 6px; background: #f3effd; } .net span { font-weight: 600; } .net strong { font: 400 25px/1.1 Georgia, "Times New Roman", serif; color: #3f1fa8; font-variant-numeric: lining-nums tabular-nums; }
  .note { margin: 10px 0 0; color: #4a4560; white-space: pre-wrap; } .note b { color: #1e1b2e; }
  .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 10mm; margin-top: auto; padding-top: 34px; } .signatures div { border-top: 1px solid #1e1b2e; padding-top: 5px; } .signatures strong { display: block; } .signatures span { color: #6b6680; font-size: 10px; }
  </style></head><body>${slips.map(slip => payslip(slip, company, origin)).join("")}</body></html>`;
}

// Opens the payslips in a new tab and prints them. False when pop-ups are blocked.
export function printPayslips(slips: Payslip[], company: PrintCompany) {
  const html = payslipHtml(slips, company, window.location.origin)
    .replace("</body>", `<script>window.addEventListener("load", () => setTimeout(() => { window.focus(); window.print(); }, 250));</script></body>`);
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const sheet = window.open(url, "_blank");
  if (!sheet) { URL.revokeObjectURL(url); return false; }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}
