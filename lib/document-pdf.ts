import { jsPDF } from "jspdf";
import autoTable, { type CellInput } from "jspdf-autotable";
import type { AppSnapshot } from "./invoice-data";
import { discountLabel, displayDate, documentTotals, pdfMoney } from "./document-format";
import { savedTemplate } from "./pdf-template";
import currencyFonts from "../vendor/pdf-currency-fonts.json";
import { pieceUnit } from "./document-lines";

type Customer = Pick<AppSnapshot["customers"][number], "name" | "contactName" | "billingAddress" | "tin">;

export function buildDocumentPdf(
  type: "Quote" | "Invoice",
  document: { number: string; date: string; dueDate?: string; subject: string; terms: string; subtotal: number; discountType: string; discountValue: number; total: number; rewardDiscount?: number; paidAmount?: number; status?: string; pickupDate?: string | null; payments?: { paymentDate: string; method: string; amount: number }[] },
  organization: AppSnapshot["organization"],
  customer: Customer | undefined,
  lines: { itemName: string; description: string; quantity: number; unit: string; unitPrice: number; amount: number }[],
  logo?: string,
  template = savedTemplate(type, organization.pdfTemplates),
) {
  const pdf = new jsPDF({ unit: "mm", format: template.paper });
  // The built-in PDF fonts lack U+20B1. These currency-only subsets match each template family.
  const currencyFont = "Currency-" + template.font;
  for (const style of ["normal", "bold"] as const) {
    const filename = currencyFont + "-" + style + ".ttf";
    pdf.addFileToVFS(filename, currencyFonts[template.font][style]);
    pdf.addFont(filename, currencyFont, style);
  }
  const pageWidth = pdf.internal.pageSize.getWidth();
  const totals = documentTotals(document.subtotal, document.discountType, document.discountValue);
  const customerLines = [customer?.name, customer?.contactName, customer?.billingAddress, customer?.tin ? `TIN: ${customer.tin}` : ""].filter(Boolean) as string[];

  const margin = { top: template.top * 10, bottom: template.bottom * 10, left: template.left * 10, right: template.right * 10 };
  const width = pageWidth - margin.left - margin.right;
  const base = { font: template.font, fontSize: template.size, textColor: template.textColor };
  const label = { textColor: template.labelColor, fontStyle: "bold" as const };
  const end = () => (pdf as typeof pdf & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const hasLogo = Boolean(logo && template.showLogo);
  const brandWidth = width * 0.63;
  const organizationText = [organization.address, organization.tin ? `TIN: ${organization.tin}` : "", organization.email, organization.phone].filter(Boolean).join("  |  ");
  autoTable(pdf, {
    startY: margin.top, margin, theme: "plain", styles: { ...base, cellPadding: 0.8 },
    body: [
      [{ content: organization.name || "Teknolikha", styles: { ...label, fontSize: template.size + 7, minCellHeight: hasLogo ? 15 : 0, valign: "middle",
        cellPadding: { left: hasLogo ? 17 : 0.8, right: 1, top: 1, bottom: 1 } } },
       { content: type.toUpperCase(), styles: { ...label, fontSize: template.size + 6, valign: "middle" } }],
      [organizationText, document.number],
      ...(type === "Invoice" ? [["", { content: document.status === "void" ? "VOID" : (document.paidAmount ?? 0) >= document.total ? "PAID" : document.paidAmount ? "PARTIALLY PAID" : "UNPAID",
        styles: { ...label, fontSize: template.size + 4 } }]] : []),
    ],
    columnStyles: { 0: { cellWidth: brandWidth }, 1: { halign: "right" } },
    didDrawCell: ({ row, column, cell }) => {
      if (hasLogo && logo && row.index === 0 && column.index === 0) pdf.addImage(logo, "PNG", cell.x + 1, cell.y + 1, 13, 13);
    },
  });
  const dividerY = end();
  pdf.setDrawColor(190);
  pdf.line(margin.left, dividerY, pageWidth - margin.right, dividerY);

  const details = [`Date: ${displayDate(document.date)}`, ...(document.dueDate ? [`Due date: ${displayDate(document.dueDate)}`] : []), ...(document.subject ? [`Subject: ${document.subject}`] : [])];
  if (document.pickupDate) details.unshift(`PICKUP DATE: ${displayDate(document.pickupDate)}`);
  autoTable(pdf, {
    startY: dividerY + 5, margin, theme: "plain",
    head: [["BILL TO", "DOCUMENT DETAILS"]],
    body: [[customerLines.join("\n") || "—", details.join("\n")]],
    styles: { ...base, cellPadding: 1 },
    headStyles: label, bodyStyles: { fontSize: template.size + 1 },
    columnStyles: { 0: { cellWidth: width / 2 } },
  });
  const headerEnd = (pdf as typeof pdf & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  const pad = width < 140 ? 1 : 1.7;
  const itemRows: CellInput[][] = [];
  for (const [index, line] of lines.entries()) {
    const secondary = line.itemName.trim() && line.description.trim();
    const values = [String(index + 1), line.itemName || line.description, String(line.quantity),
      pieceUnit(line.unit, line.quantity), pdfMoney(line.unitPrice), pdfMoney(line.amount)];
    if (!secondary) {
      itemRows.push(values);
      continue;
    }
    // Two adjoining rows let AutoTable wrap and paginate the smaller description independently.
    itemRows.push(values.map(content => ({ content, styles: {
      cellPadding: { top: pad, bottom: 0, left: pad, right: pad },
      lineWidth: { top: 0.1, bottom: 0, left: 0.1, right: 0.1 },
    } })));
    itemRows.push(values.map((_, column) => ({ content: column === 1 ? line.description : "", styles: {
      fontSize: Math.max(6, template.size * 0.8),
      cellPadding: { top: 0.2, bottom: pad, left: pad, right: pad },
      lineWidth: { top: 0, bottom: 0.1, left: 0.1, right: 0.1 },
    } })));
  }
  autoTable(pdf, {
    startY: headerEnd + 5,
    head: [["#", "Item / description", "Qty", "Unit", "Rate", "Amount"]],
    body: itemRows,
    didParseCell: ({ section, column, cell }) => {
      if (section === "body" && column.index >= 4) cell.styles.font = currencyFont;
    },
    theme: "grid",
    styles: { ...base, cellPadding: pad },
    headStyles: { ...label, fillColor: template.tableFill, lineColor: 190, lineWidth: 0.15 },

    columnStyles: { 0: { halign: "center", cellWidth: width * 0.06 }, 2: { halign: "right", cellWidth: width * 0.09 }, 3: { cellWidth: width * 0.09 }, 4: { halign: "right", cellWidth: width * 0.20 }, 5: { halign: "right", cellWidth: width * 0.21 } },
    margin,
  });

  let y = (pdf as typeof pdf & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 100;
  const totalsRows = [
    ["Subtotal", pdfMoney(document.subtotal)],
    ...(totals.discountAmount ? [[discountLabel(totals.discountType, document.discountValue), `-${pdfMoney(totals.discountAmount)}`]] : []),
    ...(document.rewardDiscount ? [["Rewards redeemed", `-${pdfMoney(document.rewardDiscount)}`]] : []),
    ["Total", pdfMoney(document.total)],
    ...(typeof document.paidAmount === "number" ? [["Down payment / payments", `-${pdfMoney(document.paidAmount)}`], ["Balance due", pdfMoney(Math.max(0, document.total - document.paidAmount))]] : []),
  ];
  y += 2;
  autoTable(pdf, {
    startY: y,
    body: totalsRows,
    theme: "plain",
    tableWidth: Math.min(width, 82),
    pageBreak: "avoid",
    margin: { ...margin, left: pageWidth - margin.right - Math.min(width, 82) },
    styles: { ...base, cellPadding: { top: 0.55, bottom: 0.55, left: 2, right: 2 } },
    columnStyles: { 0: label, 1: { halign: "right" } },
    didParseCell: (hook) => {
      if (hook.column.index === 1) hook.cell.styles.font = currencyFont;
      if (["Total", "Balance due"].includes(totalsRows[hook.row.index][0])) {
        hook.cell.styles.fontStyle = "bold";
        hook.cell.styles.textColor = template.labelColor;
      }
      if (totalsRows[hook.row.index][0] === "Balance due") hook.cell.styles.fontSize = template.size + 4;
    },
  });

  y = (pdf as typeof pdf & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;
  if (type === "Invoice" && document.paidAmount) {
    const paid = document.payments ?? [];
    // Staff only receive their own payment records, so show any remainder as one line.
    const other = document.paidAmount - paid.reduce((sum, p) => sum + p.amount, 0);
    autoTable(pdf, {
      startY: y + 6, margin, theme: "plain", styles: { ...base, cellPadding: 0.8 }, headStyles: label,
      head: [["PAYMENT DATE", "METHOD", "AMOUNT"]],
      body: [
        ...[...paid].sort((a, b) => a.paymentDate.localeCompare(b.paymentDate)).map(p => [displayDate(p.paymentDate), p.method, pdfMoney(p.amount)]),
        ...(other > 0 ? [["-", "Other payments", pdfMoney(other)]] : []),
      ],
      didParseCell: ({ section, column, cell }) => {
        if (column.index === 2) {
          cell.styles.halign = "right";
          if (section === "body") cell.styles.font = currencyFont;
        }
      },
    });
    y = end();
  }
  const sections = [
    ...(document.terms ? [["TERMS & CONDITIONS", document.terms]] : []),
    ...(organization.paymentInstructions ? [["PAYMENT INSTRUCTIONS", organization.paymentInstructions]] : []),
  ];
  for (const [heading, content] of sections) {
    autoTable(pdf, {
      startY: y + 8, margin, theme: "plain",
      head: [[heading]], body: [[content]], styles: base, headStyles: label,

    });
    y = (pdf as typeof pdf & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  }
  if (type === "Invoice" && document.status !== "void") {
    autoTable(pdf, {
      startY: y + 12, margin, theme: "plain", styles: base, pageBreak: "avoid",
      body: [["______________________\nReceived by (name and signature)", "______________________\nDate received"]],
    });
  }
  pdf.setProperties({ title: `${type} ${document.number}` });
  return pdf;
}
