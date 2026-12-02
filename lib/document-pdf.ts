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
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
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
  pdf.text(organization.name || "Teknolikha", brandX, 17);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  const organizationText = [organization.address, organization.tin ? `TIN: ${organization.tin}` : "", organization.email, organization.phone].filter(Boolean).join("  |  ");
  pdf.text(pdf.splitTextToSize(organizationText, pageWidth - 95 - brandX), brandX, 24);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  pdf.text(type.toUpperCase(), pageWidth - 15, 17, { align: "right" });
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.text(document.number, pageWidth - 15, 24, { align: "right" });
  pdf.setDrawColor(190);
  pdf.setLineWidth(0.2);
  pdf.line(15, 38, pageWidth - 15, 38);

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9);
  pdf.text("BILL TO", 15, 51);
  pdf.text("DOCUMENT DETAILS", 112, 51);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  const billing = pdf.splitTextToSize(customerLines.join("\n") || "—", 80);
  pdf.text(billing, 15, 57);
  const details = [`Date: ${displayDate(document.date)}`, ...(document.dueDate ? [`Due date: ${displayDate(document.dueDate)}`] : []), `Subject: ${document.subject || "—"}`];
  const detailLines = pdf.splitTextToSize(details.join("\n"), 80);
  pdf.text(detailLines, 112, 57);

  autoTable(pdf, {
    startY: Math.max(82, 60 + 4.4 * Math.max(billing.length, detailLines.length)),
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
    headStyles: { fillColor: 255, textColor: 32, lineColor: 190, lineWidth: 0.15, fontStyle: "bold", fontSize: 8 },
    bodyStyles: { fontSize: 8.5, textColor: 38 },
    columnStyles: { 0: { halign: "center", cellWidth: 9 }, 2: { halign: "right", cellWidth: 15 }, 3: { cellWidth: 18 }, 4: { halign: "right", cellWidth: 28 }, 5: { halign: "right", cellWidth: 29 } },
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
  y += 11;
  autoTable(pdf, {
    startY: y,
    body: totalsRows,
    theme: "plain",
    tableWidth: 78,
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
