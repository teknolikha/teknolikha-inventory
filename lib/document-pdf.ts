import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { AppSnapshot } from "./invoice-data";
import { discountLabel, displayDate, documentTotals, pdfMoney } from "./document-format";
import { pieceUnit } from "./document-lines";

type Customer = AppSnapshot["customers"][number];

export function buildDocumentPdf(
  type: "Quote" | "Invoice",
  document: { number: string; date: string; dueDate?: string; subject: string; terms: string; subtotal: number; discountType: string; discountValue: number; total: number; rewardDiscount?: number; paidAmount?: number },
  organization: AppSnapshot["organization"],
  customer: Customer | undefined,
  lines: { itemName: string; description: string; quantity: number; unit: string; unitPrice: number; amount: number }[],
  logo?: string,
) {
  const isInvoice = type === "Invoice";
  const pdf = new jsPDF({ unit: "mm", format: isInvoice ? "a5" : "a4" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const totals = documentTotals(document.subtotal, document.discountType, document.discountValue);
  const customerLines = [customer?.name, customer?.contactName, customer?.billingAddress, customer?.tin ? `TIN: ${customer.tin}` : ""].filter(Boolean) as string[];

  pdf.setTextColor(32);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(17);
  const brandX = logo ? 35 : 15;
  if (logo) {
    pdf.addImage(logo, "PNG", 16, 10, 14, 14);
  }
  const brandWidth = isInvoice ? pageWidth - brandX - 55 : pageWidth - brandX - 68;
  const brandLines = pdf.splitTextToSize(organization.name || "Teknolikha", brandWidth);
  pdf.text(brandLines, brandX, 17);
  const contactY = 24 + (brandLines.length - 1) * 7;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  const organizationText = [organization.address, organization.tin ? `TIN: ${organization.tin}` : "", organization.email, organization.phone].filter(Boolean).join("  |  ");
  const contacts = pdf.splitTextToSize(organizationText, brandWidth);
  pdf.text(contacts, brandX, contactY);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  pdf.text(type.toUpperCase(), pageWidth - 15, 17, { align: "right" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  const numberLines = pdf.splitTextToSize(document.number, isInvoice ? 38 : 58);
  pdf.text(numberLines, pageWidth - 15, 24, { align: "right" });
  pdf.setDrawColor(190);
  pdf.setLineWidth(0.2);
  const dividerY = Math.max(isInvoice ? 30 : 38, contactY + contacts.length * 3.6, 25 + numberLines.length * 4);
  pdf.line(15, dividerY, pageWidth - 15, dividerY);

  const details = [`Date: ${displayDate(document.date)}`, ...(document.dueDate ? [`Due date: ${displayDate(document.dueDate)}`] : []), `Subject: ${document.subject || "—"}`];
  autoTable(pdf, {
    startY: dividerY + 5, margin: { left: 15, right: 15 }, theme: "plain",
    head: [["BILL TO", "DOCUMENT DETAILS"]],
    body: [[customerLines.join("\n") || "—", details.join("\n")]],
    styles: { cellPadding: 1, textColor: 32 },
    headStyles: { fontStyle: "bold", fontSize: 9 }, bodyStyles: { fontSize: 10 },
    columnStyles: { 0: { cellWidth: (pageWidth - 30) / 2 } },
  });
  const headerEnd = (pdf as typeof pdf & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  autoTable(pdf, {
    startY: Math.max(isInvoice ? 0 : 82, headerEnd + 5),
    head: [["#", "Item / description", "Qty", "Unit", "Rate", "Amount"]],
    body: lines.map((line, index) => [
      String(index + 1),
      [line.itemName, line.description].filter(Boolean).join("\n"),
      String(line.quantity),
      pieceUnit(line.unit, line.quantity),
      pdfMoney(line.unitPrice),
      pdfMoney(line.amount),
    ]),
    theme: "grid",
    styles: { cellPadding: isInvoice ? 1.15 : 1.76 },
    headStyles: { fillColor: 255, textColor: 32, lineColor: 190, lineWidth: 0.15, fontStyle: "bold", fontSize: 8 },
    bodyStyles: { fontSize: 8.5, textColor: 38 },
    columnStyles: { 0: { halign: "center", cellWidth: isInvoice ? 7 : 9 }, 2: { halign: "right", cellWidth: isInvoice ? 12 : 15 }, 3: { cellWidth: isInvoice ? 12 : 18 }, 4: { halign: "right", cellWidth: isInvoice ? 23 : 28 }, 5: { halign: "right", cellWidth: isInvoice ? 25 : 29 } },
    margin: { left: 15, right: 15 },
  });

  let y = (pdf as typeof pdf & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 100;
  const totalsRows = [
    ["Subtotal", pdfMoney(document.subtotal)],
    ...(totals.discountAmount ? [[discountLabel(totals.discountType, document.discountValue), `-${pdfMoney(totals.discountAmount)}`]] : []),
    ...(document.rewardDiscount ? [["Rewards redeemed", `-${pdfMoney(document.rewardDiscount)}`]] : []),
    ["Total", pdfMoney(document.total)],
    ...(typeof document.paidAmount === "number" ? [["Down payment / payments", `-${pdfMoney(document.paidAmount)}`], ["Balance due", pdfMoney(Math.max(0, document.total - document.paidAmount))]] : []),
  ];
  y += isInvoice ? 4 : 11;
  autoTable(pdf, {
    startY: y,
    body: totalsRows,
    theme: "plain",
    tableWidth: 78,
    pageBreak: "avoid",
    margin: { left: pageWidth - 93 },
    styles: { fontSize: 9, cellPadding: 2 },
    columnStyles: { 0: { fontStyle: "bold" }, 1: { halign: "right" } },
    didParseCell: (hook) => {
      if (["Total", "Balance due"].includes(totalsRows[hook.row.index][0])) {
        hook.cell.styles.fontStyle = "bold";
        hook.cell.styles.textColor = 28;
      }
    },
  });

  y = (pdf as typeof pdf & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;
  const sections = [
    ["TERMS & CONDITIONS", document.terms || "No additional terms."],
    ...(organization.paymentInstructions ? [["PAYMENT INSTRUCTIONS", organization.paymentInstructions]] : []),
  ];
  for (const [heading, content] of sections) {
    autoTable(pdf, {
      startY: y + 8, margin: { left: 15, right: 15 }, theme: "plain",
      head: [[heading]], body: [[content]], headStyles: { textColor: 32, fontSize: 9 },
      bodyStyles: { textColor: 48, fontSize: 8.5 },
    });
    y = (pdf as typeof pdf & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  }
  pdf.setProperties({ title: `${type} ${document.number}` });
  return pdf;
}
