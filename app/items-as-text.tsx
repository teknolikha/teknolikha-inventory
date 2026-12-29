"use client";

import { parseItemsText, type TextItem } from "../lib/items-text";

const peso = (value: number) => "₱" + value.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// The invoice's items as one text box, in place of the item table: change, add, remove or paste rows, then update.
export function ItemsAsText({ value, onChange, catalog, current, onApply, onClose }: {
  value: string;
  onChange: (text: string) => void;
  catalog: Parameters<typeof parseItemsText>[1];
  current: NonNullable<Parameters<typeof parseItemsText>[2]>;
  onApply: (items: TextItem[]) => void;
  onClose: () => void;
}) {
  const { items, problems } = parseItemsText(value, catalog, current);
  const custom = items.some(item => !item.itemId);
  return <div className="rounded-xl border border-brand/40 bg-brand-tint/40 p-3.5">
    <label className="block text-xs font-semibold text-slate-600">Items as text
      <span className="block font-normal text-slate-500">One item per line: item, qty, price. Change, add or delete lines, or paste rows from Excel or Google Sheets. Without a price, the one from your Items list is used.</span>
      <textarea autoFocus rows={Math.min(16, Math.max(6, value.split("\n").length + 1))} value={value} spellCheck={false}
        onFocus={event => event.currentTarget.setSelectionRange(event.currentTarget.value.length, event.currentTarget.value.length)}
        onChange={event => onChange(event.target.value)} placeholder={"item,qty,price\nsintraboard,1,150\nFULL SUBLIMATION T-SHIRT,15"}
        className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-normal text-slate-800 outline-none focus:border-brand" />
    </label>
    {problems.length > 0 && <ul role="alert" className="mt-2 space-y-1 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{problems.slice(0, 5).map(problem => <li key={problem}>{problem}</li>)}{problems.length > 5 && <li>…and {problems.length - 5} more.</li>}</ul>}
    {items.length > 0 && <div className="mt-2 max-h-52 overflow-y-auto rounded-lg border border-slate-200 bg-white"><table className="w-full text-left text-xs">
      <thead className="sticky top-0 bg-slate-50 text-slate-500"><tr><th className="px-3 py-1.5">Item</th><th className="px-2 py-1.5 text-right">Qty</th><th className="px-3 py-1.5 text-right">Price</th></tr></thead>
      <tbody className="divide-y divide-slate-100">{items.map((item, index) => {
        const [first, ...rest] = item.description.split("\n");
        const notes = item.itemId ? item.description : rest.join("\n");
        return <tr key={index}>
          <td className="break-words px-3 py-1.5 text-slate-800">{item.itemId ? item.itemName : first}{notes.trim() && <span className="block whitespace-pre-wrap text-slate-500">{notes}</span>}{!item.itemId && <span className="block text-amber-700">Custom line: not in your Items list</span>}</td>
          <td className="px-2 py-1.5 text-right align-top">{item.quantity}</td>
          <td className="whitespace-nowrap px-3 py-1.5 text-right align-top">{item.noPrice ? <span className="font-semibold text-amber-700">No price</span> : peso(item.unitPrice)}</td></tr>;
      })}</tbody>
    </table></div>}
    {custom && <p className="mt-2 text-xs text-slate-500">Custom lines don&apos;t deduct stock. To use a saved item, write its name as it is in your Items list.</p>}
    <div className="mt-3 flex flex-wrap justify-end gap-2">
      <button type="button" onClick={onClose} className="rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-white">Cancel</button>
      <button type="button" disabled={!items.length || problems.length > 0} onClick={() => onApply(items)}
        className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition disabled:opacity-40">Update items</button>
    </div>
  </div>;
}
