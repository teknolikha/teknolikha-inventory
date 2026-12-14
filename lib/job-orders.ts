export const JOB_ORDER_STATUSES = ["for_approval", "in_production", "done"] as const;
export type JobOrderStatus = (typeof JOB_ORDER_STATUSES)[number];

export const jobOrderStatusLabel: Record<JobOrderStatus, string> = {
  for_approval: "For approval",
  in_production: "In production",
  done: "Done",
};

export const isJobOrderStatus = (value: unknown): value is JobOrderStatus =>
  JOB_ORDER_STATUSES.includes(value as JobOrderStatus);

export type JobOrderRecord = {
  id: string;
  number: number;
  customerId: string;
  subject: string;
  pickupDate: string;
  notes: string;
  status: JobOrderStatus;
  columns: string[];
  rows: string[][];
  shareToken?: string | null;
  createdBy: string;
  createdAt: string;
};

// Pieces per size, for the production summary. Uses a Qty column when there is one,
// otherwise each row counts as one piece.
// Smallest to largest: kids' number sizes first, then 4XS, 3XS, 2XS, XS, S, M, L, XL, 2XL … 6XL.
// Spelled-out forms count too (XXS = 2XS, XXL = 2XL, Small = S). Anything else goes last, in its typed order.
const LETTER_SIZES = ["4XS", "3XS", "2XS", "XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL"];
const SIZE_WORDS: Record<string, string> = { "EXTRA SMALL": "XS", SMALL: "S", MEDIUM: "M", LARGE: "L", "EXTRA LARGE": "XL" };
export function sizeRank(size: string) {
  let label = size.trim().toUpperCase().replace(/\s+/g, " ");
  if (/^\d+(\.\d+)?$/.test(label)) return Number(label);
  label = SIZE_WORDS[label] ?? label;
  // XXS → 2XS, XXXL → 3XL, and so on.
  const repeated = /^(X{2,6})(S|L)$/.exec(label);
  if (repeated) label = repeated[1].length + "X" + repeated[2];
  const index = LETTER_SIZES.indexOf(label);
  return index >= 0 ? 1000 + index : 2000;
}

export const isSizeColumn = (column: string) => /^sizes?$/i.test(column.trim());

export function sizeSummary(columns: string[], rows: string[][]) {
  const sizeIndex = columns.findIndex(isSizeColumn);
  const qtyIndex = columns.findIndex(c => /^(qty|quantity|pcs)$/i.test(c.trim()));
  const pieces = (row: string[]) => {
    if (qtyIndex < 0) return 1;
    const n = Number(row[qtyIndex]);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const total = rows.reduce((sum, row) => sum + pieces(row), 0);
  if (sizeIndex < 0) return { total, sizes: [] as [string, number][] };
  // Sizes are grouped regardless of letter case and shown as first typed.
  const counts = new Map<string, { label: string; count: number }>();
  for (const row of rows) {
    const label = row[sizeIndex]?.trim() || "—";
    const entry = counts.get(label.toUpperCase()) ?? { label, count: 0 };
    entry.count += pieces(row);
    counts.set(label.toUpperCase(), entry);
  }
  const sizes = [...counts.values()].map(e => [e.label, e.count] as [string, number]);
  return { total, sizes: sizes.sort((a, b) => sizeRank(a[0]) - sizeRank(b[0])) };
}

// Reference shown on the job order and in its address, e.g. JO-001.
export function jobOrderReference(order: { number: number }) {
  return "JO-" + String(order.number).padStart(3, "0");
}

// The number in an address part like "jo-001", or null.
export function jobOrderNumberFromRef(ref: string) {
  const match = /^jo-(\d{1,9})$/i.exec(ref);
  return match ? Number(match[1]) : null;
}
