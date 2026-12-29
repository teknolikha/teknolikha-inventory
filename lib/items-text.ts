import { formatOrderList, splitDelimited } from "./job-orders";

// Invoice items as editable text, one per line: item, qty, price. Reads CSV or TSV (rows copied from a spreadsheet).
// A header row names the columns in any order, and may add description and unit; without one they are item, qty, price.
type CatalogItem = { id: string; name: string; description: string; unit: string; sellingPrice: number; isActive: number };
type Line = { itemId: string; itemName: string; description: string; quantity: number; unit: string; unitPrice: number };
export type TextItem = Line & { noPrice: boolean };
export const MAX_TEXT_ITEMS = 200;

const HEADERS: Record<string, "item" | "quantity" | "price" | "description" | "unit"> = {
  item: "item", items: "item", itemname: "item", name: "item", product: "item",
  qty: "quantity", quantity: "quantity", pcs: "quantity",
  price: "price", unitprice: "price", rate: "price",
  description: "description", details: "description", notes: "description",
  unit: "unit",
};
const exact = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
// "T SHIRT" and "T-SHIRT" are the same item when nothing else matches.
const loose = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const number = (value: string) => {
  const clean = value.replace(/₱|php|\s/gi, "");
  return /^(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(clean) ? Number(clean.replace(/,/g, "")) : NaN;
};
// Custom lines go by the first line of their description.
const nameOf = (line: Line) => (line.itemId ? line.itemName : line.description.trim().split("\n")[0]).replace(/\s+/g, " ").trim();

export function itemsToText(lines: Line[]) {
  return formatOrderList({ columns: ["item", "qty", "price"], rows: lines.map(line => [nameOf(line), String(line.quantity), String(line.unitPrice)]) }) + "\n";
}

// `current` is what is on the invoice now: an item that is still in the text keeps its description and unit.
export function parseItemsText(text: string, catalog: CatalogItem[], current: Line[] = []): { items: TextItem[]; problems: string[] } {
  const rows = text.split(/\r?\n/).filter(line => line.trim() && !/^\s*```/.test(line)).map(line => {
    const cells = line.includes("\t") ? line.split("\t").map(cell => cell.trim().replace(/^"(.*)"$/, "$1").replace(/""/g, "\"")) : splitDelimited(line, line.includes(",") ? "," : ";");
    while (cells.length > 1 && !cells[cells.length - 1]) cells.pop();
    return cells;
  });
  if (rows.length > MAX_TEXT_ITEMS + 10) return { items: [], problems: [`Use up to ${MAX_TEXT_ITEMS} items at a time.`] };

  const active = catalog.filter(item => item.isActive);
  const match = <T,>(list: T[], nameFrom: (entry: T) => string, name: string) => {
    const same = list.find(entry => exact(nameFrom(entry)) === exact(name));
    if (same) return same;
    const close = loose(name) ? list.filter(entry => loose(nameFrom(entry)) === loose(name)) : [];
    return new Set(close.map(entry => exact(nameFrom(entry)))).size === 1 ? close[0] : undefined;
  };
  const unused = [...current];
  const items: TextItem[] = [];
  const problems: string[] = [];
  let columns: (string | undefined)[] = ["item", "quantity", "price"];
  let count = 0;
  rows.forEach((row, index) => {
    // A list pasted below may bring its own header row.
    const names = row.map(cell => HEADERS[loose(cell)]);
    if (names.includes("item") && (names.filter(Boolean).length > 1 || (index === 0 && names.length === 1))) { columns = names; return; }
    count += 1;
    const cell = (column: string) => { const at = columns.indexOf(column); return at < 0 ? "" : (row[at] ?? "").trim(); };
    const name = cell("item");
    const problem = (message: string) => { problems.push(`Item ${count}${name ? ` (${name})` : ""}: ${message}`); };
    if (row.length > columns.length) return problem("has too many values. Write prices without a comma, like 1500, and put quotes around names that contain a comma.");
    if (!name) return problem("the item name is missing.");
    const quantity = columns.includes("quantity") ? number(cell("quantity")) : 1;
    if (!Number.isInteger(quantity) || quantity < 1) return problem("the quantity must be a whole number, 1 or more.");
    const price = cell("price") ? number(cell("price")) : null;
    if (Number.isNaN(price)) return problem(`"${cell("price")}" is not a price.`);

    const kept = match(unused, nameOf, name);
    if (kept) unused.splice(unused.indexOf(kept), 1);
    const same = kept ?? match(current, nameOf, name);
    const found = same ? catalog.find(item => item.id === same.itemId) : match(active, item => item.name, name);
    const itemId = same ? same.itemId : found?.id ?? "";
    const notes = cell("description");
    items.push({
      itemId, itemName: itemId ? (same?.itemName || found?.name || name) : "",
      // An item that is not in the Items list becomes a custom line with its name as the description.
      description: itemId ? notes || (kept?.description ?? found?.description ?? "")
        : [name, notes || kept?.description.trim().split("\n").slice(1).join("\n")].filter(Boolean).join("\n"),
      quantity, unit: cell("unit") || kept?.unit || found?.unit || "pc",
      unitPrice: price ?? (found ? found.sellingPrice / 100 : 0), noPrice: price === null && !found?.sellingPrice,
    });
  });
  if (count > MAX_TEXT_ITEMS) problems.unshift(`Use up to ${MAX_TEXT_ITEMS} items at a time.`);
  return { items, problems };
}
