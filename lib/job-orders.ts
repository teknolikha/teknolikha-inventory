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
  customerId: string;
  subject: string;
  pickupDate: string;
  notes: string;
  status: JobOrderStatus;
  columns: string[];
  rows: string[][];
  createdBy: string;
  createdAt: string;
};

// Pieces per size, for the production summary. Uses a Qty column when there is one,
// otherwise each row counts as one piece.
export function sizeSummary(columns: string[], rows: string[][]) {
  const sizeIndex = columns.findIndex(c => /^sizes?$/i.test(c.trim()));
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
  return { total, sizes: [...counts.values()].map(e => [e.label, e.count] as [string, number]) };
}
