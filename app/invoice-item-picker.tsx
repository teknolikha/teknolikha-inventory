"use client";

import { useEffect, useLayoutEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

type CatalogItem = { id: string; name: string; itemType: string; isActive: number; tracksStock: number; stockQuantity: number };

export function InvoiceItemPicker({ items, itemId, itemName, customLine, optional = false, onSelect }: {
  items: CatalogItem[];
  itemId: string;
  itemName: string;
  customLine: boolean;
  // An empty line that may be left alone.
  optional?: boolean;
  onSelect: (id: string) => void;
}) {
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [browse, setBrowse] = useState(false);
  const [active, setActive] = useState(-1);
  useEffect(() => {
    input.current?.setCustomValidity(itemId || customLine || optional ? "" : "Choose an item or select Custom line.");
  }, [itemId, customLine, optional]);
  const term = query?.trim().toLocaleLowerCase() ?? "";
  const open = browse || term.length >= 3;
  useLayoutEffect(() => {
    const list = menu.current;
    const field = input.current?.parentElement;
    if (!open || !list || !field) return;
    list.showPopover();
    function position() {
      if (!field || !list) return;
      const rect = field.getBoundingClientRect();
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop ?? 0;
      const bottom = top + (viewport?.height ?? window.innerHeight);
      const below = bottom - rect.bottom - 6;
      const above = rect.top - top - 6;
      const upward = below < 208 && above > below;
      list.style.width = rect.width + "px";
      list.style.maxHeight = Math.max(0, Math.min(208, upward ? above : below)) + "px";
      list.style.left = rect.left + "px";
      list.style.top = (upward ? rect.top - list.offsetHeight - 3 : rect.bottom + 3) + "px";
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(field);
    observer.observe(list);
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    window.visualViewport?.addEventListener("resize", position);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
      window.visualViewport?.removeEventListener("resize", position);
      list.hidePopover();
    };
  }, [open]);
  const options: { id: string; label: string; hint: string }[] = [];
  if (open) {
    const catalog = items.filter(item => (item.isActive || item.id === itemId) &&
      (browse || item.name.toLocaleLowerCase().includes(term) || item.itemType.toLocaleLowerCase().includes(term)))
      .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true, sensitivity: "base" }));
    for (const item of catalog) options.push({ id: item.id, label: item.name, hint: [item.itemType, item.tracksStock ? (item.stockQuantity > 0 ? item.stockQuantity.toLocaleString("en-PH") + " in stock" : "Out of stock") : ""].filter(Boolean).join(" · ") });
    if (browse) options.push({ id: "", label: "Custom line", hint: "" });
    options.push({ id: "__new", label: "+ New item", hint: "" });
  }

  function close() { setQuery(null); setBrowse(false); setActive(-1); }
  function choose(id: string) { close(); onSelect(id); }
  function highlight(index: number) {
    setActive(index);
    document.getElementById(listId + "-" + index)?.scrollIntoView({ block: "nearest" });
  }
  return <div className="mb-1.5" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) close(); }}>
    <div className="flex items-stretch rounded-lg border border-slate-200 bg-white focus-within:border-brand">
      <input ref={input} type="text" role="combobox" aria-label="Line item" aria-expanded={open} aria-autocomplete="list"
        aria-controls={open ? listId : undefined} aria-activedescendant={active >= 0 && open ? listId + "-" + active : undefined}
        autoComplete="off" placeholder="Type or Click an item" value={query ?? (customLine ? "Custom line" : itemName)}
        className="min-w-0 flex-1 rounded-l-lg px-2 py-1.5 text-sm outline-none"
        onFocus={e => e.currentTarget.select()}
        onClick={() => { if (query === null) setBrowse(true); }}
        onChange={e => { setQuery(e.target.value); setBrowse(false); setActive(-1); }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape" && (open || query !== null)) { e.stopPropagation(); e.preventDefault(); close(); }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) { setBrowse(true); setActive(0); }
            else highlight(e.key === "ArrowDown" ? Math.min(active + 1, options.length - 1) : Math.max(0, active - 1));
          }
          if (e.key === "Enter") {
            e.preventDefault();
            if (open && options[active]) choose(options[active].id);
          }
        }} />
      <button type="button" aria-label="Browse all items" aria-expanded={open} className="shrink-0 rounded-r-lg px-2 text-slate-600 hover:bg-slate-100"
        onMouseDown={e => e.preventDefault()} onClick={() => { input.current?.focus(); if (browse) close(); else { setQuery(""); setBrowse(true); setActive(-1); } }}><ChevronDown size={16} /></button>
    </div>
    {open && <ul ref={menu} popover="manual" style={{ position: "fixed", inset: "auto", margin: 0 }} onMouseDown={e => e.preventDefault()} id={listId} role="listbox" aria-label="Available items" className="overflow-y-auto overscroll-contain rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-sm">
      {!browse && options.length === 1 && <li role="presentation" className="px-3 py-2 text-xs text-slate-500">No matching items</li>}
      {options.map((option, i) => <li role="option" key={option.id} id={listId + "-" + i} aria-selected={active === i}
        className={"cursor-pointer break-words px-3 py-2 hover:bg-slate-100 " + (active === i ? "bg-slate-100" : "")}
        onMouseDown={e => e.preventDefault()} onClick={() => choose(option.id)}>
        {option.label}{option.hint && <span className="ml-2 text-xs text-slate-500">{option.hint}</span>}
      </li>)}
    </ul>}
  </div>;
}
