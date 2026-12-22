export const orderStages = ["Queued", "Ready", "In production", "Ready for pickup", "Picked up"] as const;
export const orderSources = ["Unspecified", "Walk-in", "Facebook", "Repeat order", "Other"] as const;

export function isActiveOrder(invoice: { invoiceDate: string; orderProgress: string; status: string; total: number; paidAmount: number }, archived: number[]) {
  if (!archived.includes(Number(invoice.invoiceDate.slice(0, 4)))) return true;
  return invoice.status !== "void" && (invoice.total > invoice.paidAmount || invoice.status === "draft" ||
    orderStages.slice(0, -1).some(stage => stage === invoice.orderProgress));
}
