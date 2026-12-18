// Printable inventory stock report (A4): company header, summary, items needing restock,
// every item grouped by category with a stock bar and a blank "Actual count" column for stock checks, and sign-off lines.

export type PrintStock = { name: string; category: string; unit: string; quantity: number; lowStock: number };
export type PrintCompany = { name: string; address: string; phone: string; email: string; tin: string; logoUrl: string };

const escape = (text: string) => text.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const amount = (value: number) => value.toLocaleString("en-PH", { maximumFractionDigits: 2 });
const statusOf = (s: PrintStock) => s.quantity <= 0 ? "out" : s.quantity <= s.lowStock ? "low" : "ok";
const LABEL = { out: "Out of stock", low: "Low stock", ok: "In stock" } as const;

// How full the item is, against twice its alert level (so the alert line sits in the middle).
function bar(s: PrintStock) {
  const full = Math.max(s.lowStock * 2, s.quantity, 1);
  const width = Math.max(0, Math.min(100, (s.quantity / full) * 100));
  const mark = s.lowStock > 0 ? `<i style="left:${(s.lowStock / full) * 100}%"></i>` : "";
  return `<span class="bar ${statusOf(s)}"><b style="width:${width}%"></b>${mark}</span>`;
}

export function printInventory(items: PrintStock[], company: PrintCompany, scope: string, printedBy: string) {
  const byName = (a: PrintStock, b: PrintStock) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
  const categories = [...new Set(items.map(s => s.category.trim() || "Uncategorized"))].sort((a, b) => a === "Uncategorized" ? 1 : b === "Uncategorized" ? -1 : a.localeCompare(b));
  const out = items.filter(s => statusOf(s) === "out").sort(byName);
  const low = items.filter(s => statusOf(s) === "low").sort(byName);
  const now = new Date();
  const printed = new Intl.DateTimeFormat("en-PH", { dateStyle: "long", timeZone: "Asia/Manila" }).format(now);
  const time = new Intl.DateTimeFormat("en-PH", { timeStyle: "short", timeZone: "Asia/Manila" }).format(now);
  const reference = "SR-" + now.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }).replaceAll("-", "");
  const logo = new URL(company.logoUrl || "/teknolikha-logo.svg", window.location.origin).href;
  const contact = [company.phone, company.email].filter(Boolean).map(escape).join(" · ");

  let number = 0;
  const body = categories.map(category => {
    const group = items.filter(s => (s.category.trim() || "Uncategorized") === category).sort(byName);
    const flagged = group.filter(s => statusOf(s) !== "ok").length;
    return `<tbody class="group"><tr class="category"><td colspan="7">${escape(category)} <span>${group.length} ${group.length === 1 ? "item" : "items"}${flagged ? ` · ${flagged} need${flagged === 1 ? "s" : ""} restock` : ""}</span></td></tr>
      ${group.map(s => `<tr class="${statusOf(s)}">
        <td class="n">${++number}</td>
        <td class="name">${escape(s.name)}</td>
        <td class="num"><strong>${amount(s.quantity)}</strong> <small>${escape(s.unit)}</small></td>
        <td class="num muted">${amount(s.lowStock)} <small>${escape(s.unit)}</small></td>
        <td>${bar(s)}</td>
        <td><span class="pill ${statusOf(s)}">${LABEL[statusOf(s)]}</span></td>
        <td class="count"></td></tr>`).join("")}</tbody>`;
  }).join("");

  const attention = out.length || low.length ? `<section class="attention">
      <h2>Needs restocking <span>${out.length + low.length}</span></h2>
      <div class="chips">${[...out, ...low].map(s => `<span class="chip ${statusOf(s)}"><b>${escape(s.name)}</b> ${amount(s.quantity)} ${escape(s.unit)} left${s.category ? ` <em>${escape(s.category)}</em>` : ""}</span>`).join("")}</div>
    </section>` : `<section class="attention good"><h2>All items are above their alert level</h2></section>`;

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Stock report · ${escape(printed)}</title><style>
  @page { size: A4; margin: 14mm 13mm 16mm; @bottom-left { content: "${escape(company.name)} · Stock report ${reference}"; font: 8px system-ui, sans-serif; color: #94a3b8; } @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8px system-ui, sans-serif; color: #94a3b8; } }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; font: 11px/1.45 "Segoe UI", system-ui, -apple-system, sans-serif; color: #0f172a; }
  .page { max-width: 190mm; margin: 0 auto; padding: 8mm 0; }
  @media print { .page { padding: 0; } }
  header { display: flex; justify-content: space-between; gap: 16px; padding-bottom: 12px; border-bottom: 3px solid #7c4dff; }
  .brand { display: flex; gap: 12px; align-items: center; }
  .brand img { width: 52px; height: 52px; object-fit: contain; }
  .brand h1 { margin: 0; font-size: 18px; letter-spacing: .02em; }
  .brand p { margin: 1px 0 0; color: #64748b; font-size: 10px; }
  .title { text-align: right; }
  .title h2 { margin: 0; font-size: 20px; letter-spacing: .14em; color: #7c4dff; }
  .title dl { margin: 6px 0 0; display: grid; grid-template-columns: auto auto; gap: 1px 10px; justify-content: end; font-size: 10px; }
  .title dt { color: #94a3b8; } .title dd { margin: 0; font-weight: 600; text-align: right; }
  .summary { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 14px 0; }
  .summary div { border: 1px solid #e2e8f0; border-left-width: 4px; border-radius: 8px; padding: 7px 10px; }
  .summary span { display: block; color: #64748b; font-size: 9px; text-transform: uppercase; letter-spacing: .08em; font-weight: 600; }
  .summary strong { font-size: 20px; line-height: 1.2; }
  .summary .all { border-left-color: #7c4dff; } .summary .ok { border-left-color: #10b981; } .summary .low { border-left-color: #f59e0b; } .summary .out { border-left-color: #e11d48; }
  .attention { border: 1px solid #fecdd3; background: #fff1f2; border-radius: 10px; padding: 9px 12px; margin-bottom: 14px; break-inside: avoid; }
  .attention.good { border-color: #a7f3d0; background: #ecfdf5; } .attention.good h2 { color: #047857; margin: 0; }
  .attention h2 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: #be123c; }
  .attention h2 span { background: #be123c; color: #fff; border-radius: 99px; padding: 0 6px; margin-left: 4px; }
  .chips { display: flex; flex-wrap: wrap; gap: 5px; }
  .chip { background: #fff; border: 1px solid #fecdd3; border-radius: 6px; padding: 2px 7px; font-size: 10px; }
  .chip.low { border-color: #fde68a; } .chip em { color: #94a3b8; font-style: normal; }
  table { width: 100%; border-collapse: collapse; }
  thead th { background: #1e1b4b; color: #fff; font-size: 9px; text-transform: uppercase; letter-spacing: .08em; text-align: left; padding: 7px 8px; }
  thead th:first-child { border-radius: 6px 0 0 0; } thead th:last-child { border-radius: 0 6px 0 0; }
  thead { display: table-header-group; }
  td { padding: 6px 8px; border-bottom: 1px solid #eef2f7; vertical-align: middle; }
  tr { break-inside: avoid; }
  .category td { background: #f4efff; color: #4c1d95; font-weight: 700; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; border-bottom: 1px solid #ddd6fe; padding-top: 7px; }
  .category span { color: #7c3aed; font-weight: 500; text-transform: none; letter-spacing: 0; font-size: 10px; margin-left: 6px; }
  tbody.group tr:not(.category):nth-child(odd) td { background: #fafbfd; }
  tr.out td.name, tr.low td.name { font-weight: 700; }
  .n { color: #94a3b8; width: 22px; } .num { text-align: right; white-space: nowrap; } .muted { color: #64748b; } small { color: #94a3b8; }
  .bar { position: relative; display: block; width: 70px; height: 7px; border-radius: 99px; background: #e2e8f0; overflow: hidden; }
  .bar b { display: block; height: 100%; border-radius: 99px; background: #10b981; } .bar.low b { background: #f59e0b; } .bar.out b { background: #e11d48; }
  .bar i { position: absolute; top: 0; bottom: 0; width: 1.5px; background: #0f172a; opacity: .45; }
  .pill { display: inline-block; white-space: nowrap; border-radius: 99px; padding: 1px 8px; font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; }
  .pill.ok { background: #d1fae5; color: #047857; } .pill.low { background: #fef3c7; color: #92400e; } .pill.out { background: #e11d48; color: #fff; }
  td.count { width: 70px; } td.count::after { content: ""; display: block; height: 16px; border-bottom: 1px solid #94a3b8; }
  .legend { margin-top: 8px; color: #64748b; font-size: 9px; display: flex; gap: 14px; align-items: center; }
  .legend .bar { display: inline-block; vertical-align: middle; width: 40px; }
  .signatures { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; margin-top: 30px; break-inside: avoid; }
  .signatures div { border-top: 1px solid #0f172a; padding-top: 4px; font-size: 10px; color: #475569; }
  .signatures b { display: block; color: #0f172a; font-size: 10px; }
  .empty { text-align: center; color: #94a3b8; padding: 30px; }
  </style></head><body><div class="page">
  <header>
    <div class="brand"><img src="${escape(logo)}" alt=""><div><h1>${escape(company.name)}</h1>
      ${company.address ? `<p>${escape(company.address)}</p>` : ""}${contact ? `<p>${contact}</p>` : ""}${company.tin ? `<p>TIN ${escape(company.tin)}</p>` : ""}</div></div>
    <div class="title"><h2>STOCK REPORT</h2><dl>
      <dt>Report no.</dt><dd>${reference}</dd><dt>Date</dt><dd>${escape(printed)}, ${escape(time)}</dd>
      <dt>Printed by</dt><dd>${escape(printedBy)}</dd><dt>Showing</dt><dd>${escape(scope)}</dd></dl></div>
  </header>
  <div class="summary">
    <div class="all"><span>Total items</span><strong>${items.length}</strong></div>
    <div class="ok"><span>In stock</span><strong>${items.length - out.length - low.length}</strong></div>
    <div class="low"><span>Low stock</span><strong>${low.length}</strong></div>
    <div class="out"><span>Out of stock</span><strong>${out.length}</strong></div>
  </div>
  ${items.length ? attention : ""}
  <table><thead><tr><th>#</th><th>Item</th><th style="text-align:right">Remaining</th><th style="text-align:right">Alert at</th><th>Level</th><th>Status</th><th>Actual count</th></tr></thead>
  ${body || `<tbody><tr><td colspan="7" class="empty">No stock items.</td></tr></tbody>`}</table>
  <p class="legend"><span><span class="bar"><b style="width:60%"></b><i style="left:50%"></i></span> Stock level · the line marks the alert level</span><span>Write the counted quantity under "Actual count" during stock checks.</span></p>
  <div class="signatures"><div><b>Prepared by</b>${escape(printedBy)}</div><div><b>Counted by</b>Name and signature</div><div><b>Checked by</b>Name, signature and date</div></div>
  </div>
  <script>window.addEventListener("load", () => setTimeout(() => { window.focus(); window.print(); }, 250));<\/script>
  </body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const sheet = window.open(url, "_blank");
  if (!sheet) { URL.revokeObjectURL(url); return false; }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}
