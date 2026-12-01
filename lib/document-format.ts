export type DiscountType = "none" | "percent" | "amount";

export function pdfMoney(cents: number) {
  return `PHP ${(Math.max(0, cents || 0) / 100).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function documentTotals(subtotal: number, discountType: string, discountValue: number) {
  const normalizedType: DiscountType =
    discountType === "percent" || discountType === "amount" ? discountType : "none";
  const discountAmount =
    normalizedType === "percent"
      ? Math.round((subtotal * Math.min(10000, Math.max(0, discountValue))) / 10000)
      : normalizedType === "amount"
        ? Math.min(subtotal, Math.max(0, discountValue))
        : 0;
  return { discountType: normalizedType, discountAmount, total: Math.max(0, subtotal - discountAmount) };
}

export function discountLabel(discountType: string, discountValue: number) {
  if (discountType === "percent") return `Discount (${(discountValue / 100).toFixed(2).replace(/\.00$/, "")}%)`;
  return "Discount";
}

export function displayDate(value: string) {
  if (!value) return "—";
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return value;
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}
