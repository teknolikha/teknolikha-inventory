import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { AppSnapshot } from "./invoice-data";
import { displayDate } from "./document-format";
import { savedTemplate } from "./pdf-template";
import { jobOrderStatusLabel, sizeSummary, type JobOrderRecord } from "./job-orders";

// A job order for the customer to check and sign, in the same style as the invoice PDF:
// logo and title, company block, customer with dates, brand-headed list, size summary.
const MUTED = "#7f7f7f";
const RULE = 205;
const DEFAULT_HEAD_FILL = "#7c4dff";
const SUMMARY_FILL = "#f4efff";
const PT = 0.3528;

function readableOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#262626" : "#ffffff";
}

export function jobOrderReference(order: Pick<JobOrderRecord, "id">) {
  return "JO-" + order.id.replace(/-/g, "").slice(0, 6).toUpperCase();
}

export function buildJobOrderPdf(
  order: JobOrderRecord,
  organization: AppSnapshot["organization"],
  customer: Pick<AppSnapshot["customers"][number], "name" | "contactName" | "phone"> | undefined,
  logo?: string,
) {
  // Job orders follow the invoice template's paper, font, colours and margins.
  const template = savedTemplate("Invoice", organization.pdfTemplates);
  const pdf = new jsPDF({ unit: "mm", format: template.paper });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const margin = { top: template.top * 10, bottom: template.bottom * 10, left: template.left * 10, right: template.right * 10 };
  const width = pageWidth - margin.left - margin.right;
  const right = pageWidth - margin.right;
  const size = template.size;
  const k = width < 140 ? 0.6 : 1;
  const pad = k < 1 ? 1.4 : 2.4;
  const lineHeight = (pt: number) => pt * PT * 1.4;
  const end = () => (pdf as typeof pdf & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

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

  // Logo and title.
  let logoBottom = margin.top;
  if (logo && template.showLogo) {
    const box = Math.min(28, width * (k < 1 ? 0.12 : 0.2));
    const { width: w, height: h } = pdf.getImageProperties(logo);
    const scale = Math.min((box * 1.6) / w, box / h);
    pdf.addImage(logo, "PNG", margin.left, margin.top, w * scale, h * scale, undefined, "FAST");
    logoBottom = margin.top + h * scale;
  }
  const titlePt = size * (k < 1 ? 2.2 : 2.6);
  let titleBottom = write("Job Order", right, margin.top, { pt: titlePt, color: MUTED, align: "right" });
  titleBottom = write("# " + jobOrderReference(order), right, titleBottom - lineHeight(titlePt) * 0.15, { pt: size + 0.5, bold: true, color: template.labelColor, align: "right" });

  // Company block.
  let y = Math.max(logoBottom, titleBottom) + 8 * k;
  y = write(organization.name || "Teknolikha", margin.left, y, { pt: size + 1.5, bold: true, color: template.labelColor });
  for (const text of [organization.address, organization.phone, organization.email].filter(Boolean)) {
    y = write(wrap(text, width * (k < 1 ? 0.8 : 0.6)), margin.left, y);
  }

  // Customer (left) and dates (right).
  const rowTop = y + 7 * k;
  const labelRight = right - width * 0.22;
  const details: [string, string][] = [
    ["Date :", displayDate(order.createdAt.slice(0, 10))],
    ...(order.pickupDate ? [["Pickup Date :", displayDate(order.pickupDate)] as [string, string]] : []),
    ["Status :", jobOrderStatusLabel[order.status]],
  ];
  let rightY = rowTop;
  for (const [label, value] of details) {
    write(label, labelRight, rightY, { pt: size + 0.5, align: "right" });
    rightY = write(value, right, rightY, { pt: size + 0.5, color: MUTED, align: "right" }) + 1.6 * k;
  }
  const customerWidth = labelRight - margin.left - 30;
  let leftY = write("Customer", margin.left, rowTop, { color: MUTED });
  leftY = write(wrap(customer?.name || "—", customerWidth, size + 1, true), margin.left, leftY + 0.6, { pt: size + 1, bold: true, color: template.labelColor });
  for (const text of [customer?.contactName, customer?.phone].filter(Boolean) as string[]) leftY = write(wrap(text, customerWidth), margin.left, leftY);
  y = Math.max(leftY, rightY) + 5 * k;

  for (const [label, text] of [["Subject :", order.subject], ["Notes :", order.notes]]) {
    if (!text) continue;
    y = write(label, margin.left, y, { pt: size + 0.5 });
    y = write(wrap(text, width, size + 0.5), margin.left, y + 0.8, { pt: size + 0.5, color: MUTED }) + 3 * k;
  }

  // The order list.
  const headFill = template.tableFill.toLowerCase() === "#ffffff" ? DEFAULT_HEAD_FILL : template.tableFill;
  autoTable(pdf, {
    startY: y + 2, margin, theme: "plain",
    head: [["#", ...order.columns]],
    body: order.rows.map((row, i) => [String(i + 1), ...row]),
    styles: { font: template.font, fontSize: size, textColor: template.textColor, cellPadding: pad, valign: "top", lineWidth: { top: 0, right: 0, left: 0, bottom: 0.2 }, lineColor: RULE },
    headStyles: { fillColor: headFill, textColor: readableOn(headFill), fontStyle: "normal", fontSize: size + 0.5, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: width * 0.07, textColor: MUTED } },
  });
  y = end();

  // Summary: total pieces and pieces per size, so the customer can check the count.
  const summary = sizeSummary(order.columns, order.rows);
  const summaryRows = [...summary.sizes.map(([label, count]) => [label, String(count)]), ["Total", String(summary.total) + " pcs"]];
  const summaryWidth = width * 0.45;
  autoTable(pdf, {
    startY: y + 2 * k, theme: "plain", pageBreak: "avoid",
    tableWidth: summaryWidth, margin: { ...margin, left: right - summaryWidth },
    head: summary.sizes.length ? [["Size", "Pieces"]] : undefined,
    body: summaryRows,
    styles: { font: template.font, fontSize: size, textColor: template.textColor, cellPadding: { top: 1.4 * k, bottom: 1.4 * k, left: pad, right: pad } },
    headStyles: { textColor: MUTED, fontStyle: "normal" },
    columnStyles: { 1: { halign: "right" } },
    didParseCell: ({ section, row, column, cell }) => {
      if (section === "head" && column.index === 1) cell.styles.halign = "right";
      if (section === "body" && row.index === summaryRows.length - 1) {
        cell.styles.fontStyle = "bold";
        cell.styles.fillColor = SUMMARY_FILL;
        cell.styles.textColor = template.labelColor;
      }
    },
  });
  y = end();

  // Customer confirmation.
  autoTable(pdf, {
    startY: y + 7 * k, margin, theme: "plain", pageBreak: "avoid",
    head: [["Customer Confirmation :"]],
    body: [["Please check every name, number and size above. Production starts once this is signed and returned."]],
    styles: { font: template.font, fontSize: size, textColor: MUTED, cellPadding: { top: 0.8, bottom: 0.8, left: 0, right: 0 } },
    headStyles: { textColor: template.textColor, fontStyle: "normal", fontSize: size + 0.5 },
  });
  autoTable(pdf, {
    startY: end() + (k < 1 ? 6 : 16), margin, theme: "plain", pageBreak: "avoid",
    styles: { font: template.font, fontSize: size, textColor: MUTED, cellPadding: { top: 1.2, bottom: 0, left: 0, right: 0 } },
    columnStyles: { 0: { cellWidth: width * 0.5 } },
    body: [["Confirmed by (name and signature)", "Date confirmed"]],
    didDrawCell: ({ cell }) => {
      pdf.setDrawColor(150);
      pdf.setLineWidth(0.2);
      pdf.line(cell.x, cell.y, cell.x + Math.min(cell.width - 6, width * 0.42), cell.y);
    },
  });

  pdf.setProperties({ title: "Job Order " + jobOrderReference(order) });
  return pdf;
}
