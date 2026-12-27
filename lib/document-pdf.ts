import { jsPDF } from "jspdf";
import autoTable, { type CellInput, type RowInput } from "jspdf-autotable";
import type { AppSnapshot } from "./invoice-data";
import { discountLabel, displayDate, documentTotals } from "./document-format";
import { savedTemplate } from "./pdf-template";
import { pieceUnit, totalQuantity } from "./document-lines";
import currencyFonts from "../vendor/pdf-currency-fonts.json";

type Customer = Pick<AppSnapshot["customers"][number], "name" | "contactName" | "billingAddress" | "tin">;

// Zoho-style invoice layout: logo and title band, company block, bill-to with dates,
// brand-headed item table, right-aligned totals with a shaded balance bar.
const MUTED = "#7f7f7f";
const RULE = 205;
const DEFAULT_HEAD_FILL = "#7c4dff"; // Teknolikha brand purple
const BALANCE_FILL = "#f4efff"; // brand tint
const PAYMENT_RED = "#d93838";
const PT = 0.3528; // millimetres per point

const amount = (cents: number) => (Math.max(0, cents || 0) / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const currency = (cents: number) => "₱" + amount(cents);
const quantity = (value: number) => value.toLocaleString("en-PH", { maximumFractionDigits: 2 });

function readableOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#262626" : "#ffffff";
}

export function buildDocumentPdf(
  type: "Quote" | "Invoice",
  document: { number: string; date: string; dueDate?: string; subject: string; terms: string; subtotal: number; discountType: string; discountValue: number; total: number; rewardDiscount?: number; paidAmount?: number; status?: string; pickupDate?: string | null; pickupBranch?: string | null; payments?: { paymentDate: string; method: string; amount: number }[] },
  organization: AppSnapshot["organization"],
  customer: Customer | undefined,
  lines: { itemName: string; description: string; quantity: number; unit: string; unitPrice: number; amount: number }[],
  logo?: string,
  template = savedTemplate(type, organization.pdfTemplates),
) {
  const pdf = new jsPDF({ unit: "mm", format: template.paper });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const margin = { top: template.top * 10, bottom: template.bottom * 10, left: template.left * 10, right: template.right * 10 };
  const width = pageWidth - margin.left - margin.right;
  const right = pageWidth - margin.right;
  const size = template.size;
  // Small paper (A5) keeps the Zoho look with tighter vertical spacing.
  const k = width < 140 ? 0.6 : 1;
  const lineHeight = (pt: number) => pt * PT * 1.4;
  const end = () => (pdf as typeof pdf & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const totals = documentTotals(document.subtotal, document.discountType, document.discountValue);
  const isInvoice = type === "Invoice";
  const paid = isInvoice ? document.paidAmount ?? 0 : 0;
  // The built-in PDF fonts lack the peso sign; these subsets add it in the template's font family.
  const currencyFont = "Currency-" + template.font;
  for (const style of ["normal", "bold"] as const) {
    const filename = currencyFont + "-" + style + ".ttf";
    pdf.addFileToVFS(filename, currencyFonts[template.font][style]);
    pdf.addFont(filename, currencyFont, style);
  }

  function write(text: string | string[], x: number, y: number, opts: { pt?: number; bold?: boolean; color?: string; align?: "left" | "right" } = {}) {
    const pt = opts.pt ?? size;
    pdf.setFont(template.font, opts.bold ? "bold" : "normal");
    pdf.setFontSize(pt);
    pdf.setTextColor(opts.color ?? template.textColor);
    pdf.text(text, x, y, { align: opts.align ?? "left", baseline: "top" });
    return y + lineHeight(pt) * (Array.isArray(text) ? text.length : 1);
  }
  function wrap(text: string, maxWidth: number, pt = size, bold = false) {
    pdf.setFont(template.font, bold ? "bold" : "normal");
    pdf.setFontSize(pt);
    return pdf.splitTextToSize(text, maxWidth) as string[];
  }

  // Logo (left) and title with document number (right).
  let logoBottom = margin.top;
  if (logo && template.showLogo) {
    const box = Math.min(28, width * (k < 1 ? 0.12 : 0.2));
    const { width: w, height: h } = pdf.getImageProperties(logo);
    const scale = Math.min((box * 1.6) / w, box / h);
    pdf.addImage(logo, "PNG", margin.left, margin.top, w * scale, h * scale, undefined, "FAST");
    logoBottom = margin.top + h * scale;
  }
  const titlePt = size * (k < 1 ? 2.2 : 2.6);
  let titleBottom = write(isInvoice ? "Sales Invoice" : "Quotation", right, margin.top, { pt: titlePt, color: MUTED, align: "right" });
  titleBottom = write("# " + document.number, right, titleBottom - lineHeight(titlePt) * 0.15, { pt: size + 0.5, bold: true, color: template.labelColor, align: "right" });

  // Company block.
  let y = Math.max(logoBottom, titleBottom) + 8 * k;
  y = write(organization.name || "Teknolikha", margin.left, y, { pt: size + 1.5, bold: true, color: template.labelColor });
  for (const text of [organization.address, organization.phone, organization.email, organization.tin ? "TIN: " + organization.tin : ""].filter(Boolean)) {
    y = write(wrap(text, width * (k < 1 ? 0.8 : 0.6)), margin.left, y);
  }

  // Bill to (left) and document dates (right).
  const rowTop = y + 7 * k;
  const labelRight = right - width * 0.22;
  const dates: [string, string][] = [
    [isInvoice ? "Invoice Date :" : "Quote Date :", displayDate(document.date)],
    ...(document.dueDate ? [["Due Date :", displayDate(document.dueDate)] as [string, string]] : []),
    ...(document.pickupDate ? [["Pickup Date :", displayDate(document.pickupDate)] as [string, string]] : []),
    ...(document.pickupBranch ? [["Pickup At :", document.pickupBranch] as [string, string]] : []),
    ...(isInvoice ? [["Status :", document.status === "void" ? "Void" : paid >= document.total ? "Paid" : paid ? "Partially Paid" : "Unpaid"] as [string, string]] : []),
  ];
  let rightY = rowTop;
  for (const [label, value] of dates) {
    write(label, labelRight, rightY, { pt: size + 0.5, align: "right" });
    rightY = write(value, right, rightY, { pt: size + 0.5, color: MUTED, align: "right" }) + 1.6 * k;
  }
  let leftY = write("Bill To", margin.left, rowTop, { pt: size, color: MUTED });
  const billWidth = labelRight - margin.left - 30;
  if (customer?.name) leftY = write(wrap(customer.name, billWidth, size + 1, true), margin.left, leftY + 0.6, { pt: size + 1, bold: true, color: template.labelColor });
  for (const text of [customer?.contactName, customer?.billingAddress, customer?.tin ? "TIN: " + customer.tin : ""].filter(Boolean) as string[]) {
    leftY = write(wrap(text, billWidth), margin.left, leftY);
  }
  if (!customer?.name) leftY = write("—", margin.left, leftY);
  y = Math.max(leftY, rightY) + 5 * k;

  if (document.subject) {
    y = write("Subject :", margin.left, y, { pt: size + 0.5 });
    y = write(wrap(document.subject, width, size + 0.5), margin.left, y + 0.8, { pt: size + 0.5, color: MUTED }) + 3 * k;
  }

  // Items.
  const headFill = template.tableFill.toLowerCase() === "#ffffff" ? DEFAULT_HEAD_FILL : template.tableFill;
  const pad = k < 1 ? 1.6 : 2.8;
  const small = Math.max(6, size * 0.78);
  const rows: RowInput[] = [];
  const ruled = { lineWidth: { top: 0, right: 0, left: 0, bottom: 0.2 }, lineColor: RULE };
  for (const [index, line] of lines.entries()) {
    const name = line.itemName.trim() || line.description.trim();
    const detail = line.itemName.trim() ? line.description.trim() : "";
    const unit = pieceUnit(line.unit, line.quantity);
    const values = [String(index + 1), name, quantity(line.quantity), amount(line.unitPrice), amount(line.amount)];
    if (!detail && !unit) {
      rows.push(values.map(content => ({ content, styles: ruled })));
      continue;
    }
    // A second, smaller row holds the description and unit so long text wraps on its own.
    rows.push(values.map(content => ({ content, styles: { cellPadding: { top: pad, bottom: 0.3, left: pad, right: pad } } })));
    rows.push(["", detail, unit, "", ""].map(content => ({ content, styles: {
      ...ruled, fontSize: small, textColor: MUTED, cellPadding: { top: 0, bottom: pad, left: pad, right: pad },
    } }) as CellInput));
  }
  autoTable(pdf, {
    startY: y + 2, margin, theme: "plain",
    head: [["#", "Description", "Qty", "Rate", "Amount"]],
    body: rows,
    styles: { font: template.font, fontSize: size, textColor: template.textColor, cellPadding: pad, valign: "top" },
    headStyles: { fillColor: headFill, textColor: readableOn(headFill), fontStyle: "normal", fontSize: size + 0.5, cellPadding: { top: pad * 0.9, bottom: pad * 0.9, left: pad, right: pad } },
    columnStyles: {
      0: { cellWidth: width * 0.06 },
      2: { halign: "right", cellWidth: width * 0.15 },
      3: { halign: "right", cellWidth: width * 0.15 },
      4: { halign: "right", cellWidth: width * 0.17 },
    },
    didParseCell: ({ section, column, cell }) => {
      if (section === "head" && column.index >= 2) cell.styles.halign = "right";
    },
  });

  // Totals, right-aligned; Balance Due sits on a shaded bar.
  type Total = { label: string; value: string; bold?: boolean; red?: boolean; bar?: boolean };
  const totalRows: Total[] = [
    ...(isInvoice && lines.length ? [{ label: "Total Items", value: totalQuantity(lines) }] : []),
    { label: "Sub Total", value: amount(document.subtotal) },
    ...(totals.discountAmount ? [{ label: discountLabel(totals.discountType, document.discountValue), value: "(-) " + amount(totals.discountAmount) }] : []),
    ...(document.rewardDiscount ? [{ label: "Rewards Redeemed", value: "(-) " + amount(document.rewardDiscount) }] : []),
    { label: "Total", value: currency(document.total), bold: true },
    ...(paid ? [{ label: "Payment Made", value: "(-) " + amount(paid), red: true }] : []),
    ...(isInvoice ? [{ label: "Balance Due", value: currency(Math.max(0, document.total - paid)), bold: true, bar: true }] : []),
  ];
  const totalsWidth = width * 0.5;
  autoTable(pdf, {
    startY: end() + 1, theme: "plain", pageBreak: "avoid",
    tableWidth: totalsWidth, margin: { ...margin, left: right - totalsWidth },
    body: totalRows.map(row => [row.label, row.value]),
    styles: { font: template.font, fontSize: size + 0.5, textColor: template.textColor, halign: "right", cellPadding: { top: 2.4 * k * k, bottom: 2.4 * k * k, left: pad, right: pad } },
    columnStyles: { 1: { cellWidth: totalsWidth * 0.48 } },
    didParseCell: ({ row, column, cell }) => {
      const total = totalRows[row.index];
      if (total.bold) { cell.styles.fontStyle = "bold"; cell.styles.textColor = template.labelColor; }
      // The peso subset only covers the sign and digits, so it is used only on peso amounts.
      if (column.index === 1 && total.value.startsWith("₱")) cell.styles.font = currencyFont;
      if (total.red && column.index === 1) cell.styles.textColor = PAYMENT_RED;
      if (total.bar) { cell.styles.fillColor = BALANCE_FILL; cell.styles.cellPadding = { top: 3.4 * k * k, bottom: 3.4 * k * k, left: pad, right: pad }; }
    },
  });
  y = end();

  // Payments received against this invoice.
  if (isInvoice && paid) {
    const records = [...(document.payments ?? [])].sort((a, b) => a.paymentDate.localeCompare(b.paymentDate));
    // Staff only receive their own payment records, so show any remainder as one line.
    const other = paid - records.reduce((sum, p) => sum + p.amount, 0);
    // The heading is a head row, so it always moves to a new page together with the table.
    autoTable(pdf, {
      startY: y + 7 * k, margin, theme: "plain", pageBreak: "avoid",
      head: [
        [{ content: "Payments Received :", colSpan: 3, styles: { fillColor: false, textColor: template.textColor, fontSize: size + 0.5, lineWidth: 0, cellPadding: { top: 0, bottom: 1.5, left: 0, right: 0 } } }],
        ["Payment Date", "Method", "Amount"],
      ],
      body: [
        ...records.map(p => [displayDate(p.paymentDate), p.method, amount(p.amount)]),
        ...(other > 0 ? [["—", "Other payments", amount(other)]] : []),
      ],
      styles: { font: template.font, fontSize: size, textColor: template.textColor, cellPadding: { top: 1.8 * k, bottom: 1.8 * k, left: pad, right: pad }, lineWidth: { bottom: 0.2, top: 0, left: 0, right: 0 }, lineColor: RULE },
      headStyles: { fillColor: "#f2f2f2", textColor: template.labelColor, fontStyle: "normal" },
      columnStyles: { 2: { halign: "right", cellWidth: width * 0.25 } },
      didParseCell: ({ section, row, column, cell }) => {
        if (section === "head" && row.index === 1 && column.index === 2) cell.styles.halign = "right";
      },
    });
    y = end();
  }

  // Notes, in the "Label :" then muted text style.
  const notes = [
    ...(document.terms ? [["Terms & Conditions :", document.terms]] : []),
    ...(organization.paymentInstructions ? [["Payment Instructions :", organization.paymentInstructions]] : []),
  ];
  for (const [heading, content] of notes) {
    autoTable(pdf, {
      startY: y + 7 * k, margin, theme: "plain", pageBreak: "avoid", showHead: "firstPage",
      head: [[heading]], body: [[content]],
      styles: { font: template.font, fontSize: size, textColor: MUTED, cellPadding: { top: 0.8, bottom: 0.8, left: 0, right: 0 } },
      headStyles: { textColor: template.textColor, fontStyle: "normal", fontSize: size + 0.5 },
    });
    y = end();
  }

  if (isInvoice && document.status !== "void") {
    // Signature lines are drawn, not typed, so they never wrap on narrow paper.
    autoTable(pdf, {
      startY: y + (k < 1 ? 6 : 16), margin, theme: "plain", pageBreak: "avoid",
      styles: { font: template.font, fontSize: size, textColor: MUTED, cellPadding: { top: 1.2, bottom: 0, left: 0, right: 0 } },
      columnStyles: { 0: { cellWidth: width * 0.5 } },
      body: [["Received by (name and signature)", "Date received"]],
      didDrawCell: ({ cell }) => {
        pdf.setDrawColor(150);
        pdf.setLineWidth(0.2);
        pdf.line(cell.x, cell.y, cell.x + Math.min(cell.width - 6, width * 0.42), cell.y);
      },
    });
  }
  pdf.setProperties({ title: `${type} ${document.number}` });
  return pdf;
}
