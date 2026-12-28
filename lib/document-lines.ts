export function pieceUnit(unit: string, quantity: number) {
  return /^(pc|pcs|piece|pieces)$/i.test(unit.trim())
    ? quantity > 2 ? "pcs" : "pc"
    : unit;
}

// Everything ordered, added up per unit: "42 pcs", or "42 pcs, 1 set" when units differ. "" when there is nothing.
export function totalQuantity(lines: { quantity: number; unit: string }[]) {
  const totals = new Map<string, { unit: string; quantity: number }>();
  for (const { unit, quantity } of lines) {
    if (!(quantity > 0)) continue;
    const key = pieceUnit(unit, 1).trim().toLowerCase();
    const entry = totals.get(key) ?? { unit: unit.trim(), quantity: 0 };
    entry.quantity += quantity;
    totals.set(key, entry);
  }
  return [...totals.values()].map(({ unit, quantity }) =>
    `${quantity.toLocaleString("en-PH", { maximumFractionDigits: 2 })} ${pieceUnit(unit, quantity)}`.trim()).join(", ");
}

// Catalog rows keep a printable snapshot in the existing description column:
// the first line is the item name and the remaining lines are optional notes.
export function packDescription(itemName: string, notes: string) {
  return itemName ? itemName.replace(/[\r\n]+/g, " ").trim() + "\n" + notes.trim() : notes.trim();
}

export function unpackDescription(
  line: { itemId: string | null; description: string },
  catalogName = "",
) {
  if (!line.itemId) return { itemName: "", description: line.description };
  const split = line.description.indexOf("\n");
  if (split >= 0) {
    return { itemName: line.description.slice(0, split), description: line.description.slice(split + 1) };
  }
  // Older rows contain only a name or a user-entered description.
  const itemName = catalogName || line.description;
  return { itemName, description: line.description === itemName ? "" : line.description };
}

export type StockShortage = { itemId: string; name: string; wanted: number; available: number };
// Stocked items an invoice asks more of than is left, adding up lines with the same item. `taken` is what the invoice
// already took from stock, so editing it does not count its own pieces against it (or warn when it asks for no more).
export function stockShortages(
  lines: { itemId: string | null; quantity: number }[],
  items: { id: string; name: string; tracksStock: number; stockQuantity: number }[],
  taken: Record<string, number> = {},
): StockShortage[] {
  const wanted = new Map<string, number>();
  for (const line of lines) if (line.itemId) wanted.set(line.itemId, (wanted.get(line.itemId) ?? 0) + (Number(line.quantity) || 0));
  return items.flatMap(item => {
    const pieces = wanted.get(item.id) ?? 0;
    const own = taken[item.id] ?? 0;
    const available = Math.max(0, item.stockQuantity + own);
    return item.tracksStock && pieces > own && pieces > available ? [{ itemId: item.id, name: item.name, wanted: pieces, available }] : [];
  });
}
