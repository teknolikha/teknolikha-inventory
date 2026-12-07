import type { AppSnapshot } from "./invoice-data";
import { unpackDescription } from "./document-lines";
import { WALK_IN_ID } from "./walk-in";

export function purchaseReport(data: AppSnapshot, from: string, to: string) {
  const inRange = (date: string) => (!from || date >= from) && (!to || date <= to);
  const issued = data.invoices.filter(i => !["void", "draft"].includes(i.status) && inRange(i.invoiceDate));
  const invoiceIds = new Set(issued.map(i => i.id));
  const catalog = new Map(data.items.map(i => [i.id, i.name]));
  const customers = new Map(data.customers.map(c => [c.id, c.name]));
  const categories = new Map(data.expenseCategories.map(c => [c.id, c.name]));
  type Row = { name: string; amount: number; quantity: number };
  const items = new Map<string, Row>(), buyers = new Map<string, Row>(), costs = new Map<string, Row>();
  function add(map: Map<string, Row>, id: string, name: string, amount: number, quantity: number) {
    const row = map.get(id) ?? { name, amount: 0, quantity: 0 };
    row.amount += amount;
    row.quantity += quantity;
    map.set(id, row);
  }
  const sources = new Map<string, Row>();
  let walkIn = 0;
  for (const invoice of issued) {
    add(sources, invoice.orderSource, invoice.orderSource, invoice.total, 1);
    if (invoice.customerId === WALK_IN_ID) walkIn += invoice.total;
    else add(buyers, invoice.customerId, customers.get(invoice.customerId) ?? "Deleted customer", invoice.total, 1);
  }
  for (const line of data.invoiceItems) {
    if (!invoiceIds.has(line.invoiceId)) continue;
    const name = catalog.get(line.itemId ?? "") || unpackDescription(line).itemName || line.description.trim() || "Custom item";
    add(items, line.itemId || "custom:" + name.toLowerCase(), name, line.amount, line.quantity);
  }
  for (const expense of data.expenses) {
    if (inRange(expense.expenseDate)) add(costs, expense.categoryId, categories.get(expense.categoryId) ?? "Deleted category", expense.amount, 1);
  }
  const ranked = (map: Map<string, Row>) => [...map.values()].sort((a,b) => b.amount - a.amount || a.name.localeCompare(b.name));
  return { sources: ranked(sources), items: ranked(items), customers: ranked(buyers), expenses: ranked(costs), walkIn };
}
