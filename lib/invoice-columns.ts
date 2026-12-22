export const invoiceColumns = [
  ["invoiceDate", "Date"], ["number", "Invoice #"], ["customer", "Customer name"],
  ["status", "Status"], ["orderProgress", "Order progress"], ["pickupDate", "Pickup date"], ["pickupBranch", "Pickup location"], ["dueDate", "Due date"], ["total", "Invoice amount"], ["balance", "Balance"],
] as const;
export type InvoiceColumn = typeof invoiceColumns[number][0];

export const allInvoiceColumns = invoiceColumns.map(([key]) => key);
export function validInvoiceColumns(value: unknown): value is InvoiceColumn[] {
  return Array.isArray(value) && value.length > 0 && value.length <= allInvoiceColumns.length
    && new Set(value).size === value.length && value.every(key => allInvoiceColumns.includes(key));
}
