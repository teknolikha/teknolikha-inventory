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

const MAX_COLUMNS = 20;
export const MAX_JOB_ORDER_ROWS = 2000;
const cell = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);

// Cleans a pasted order list: a header row and at least one filled row. Returns a message when it cannot be used.
export function cleanJobOrderTable(columns: unknown, rows: unknown): { columns: string[]; rows: string[][] } | { error: string } {
  if (!Array.isArray(columns) || !Array.isArray(rows)) return { error: "Paste the order list." };
  const header = columns.slice(0, MAX_COLUMNS).map(c => cell(c, 60));
  if (!header.length || header.every(c => !c)) return { error: "The pasted list needs a header row, like Name, Designation, Size." };
  if (rows.length > MAX_JOB_ORDER_ROWS) return { error: `A job order can hold up to ${MAX_JOB_ORDER_ROWS} rows.` };
  const body = rows
    .map(row => header.map((_, i) => cell(Array.isArray(row) ? row[i] : "", 200)))
    .filter(row => row.some(Boolean));
  if (!body.length) return { error: "The pasted list has no rows under the header." };
  return { columns: header, rows: body };
}

// Splits one line of a CSV list: commas (or semicolons) between cells, and quotes around a cell that
// holds a comma, e.g. "Dela Cruz, Juan",10,M. Two quotes inside quotes stand for one.
export function splitDelimited(line: string, delimiter: string) {
  const cells: string[] = [];
  let cell = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && !cell.trim()) { quoted = true; cell = ""; }
    else if (ch === delimiter) { cells.push(cell); cell = ""; }
    else cell += ch;
  }
  cells.push(cell);
  return cells.map(value => value.trim());
}

// Reads an order list, first line = header. Works with rows copied from Excel or Google Sheets (tabs)
// and with lists typed on a phone with commas (CSV) or semicolons. Each line is read on its own,
// so comma rows can be added under a pasted list. Markdown code fences around the paste are ignored.
export function parseOrderList(text: string) {
  const lines = text.split(/\r?\n/).filter(line => line.trim() && !/^\s*```/.test(line));
  const cells = lines.map(line => line.includes("\t") ? line.split("\t").map(cell => cell.trim().replace(/^"(.*)"$/, "$1"))
    : splitDelimited(line, line.includes(",") ? "," : ";"));
  const [columns = [], ...rows] = cells;
  return { columns, rows: rows.map(row => columns.map((_, i) => row[i] ?? "")) };
}

// The list as comma-separated text for editing (easy to change on a phone); cells with commas or quotes are quoted.
export function formatOrderList(order: { columns: string[]; rows: string[][] }) {
  const cell = (value: string) => /[",;]/.test(value) || value !== value.trim() ? '"' + value.replace(/"/g, '""') + '"' : value;
  return [order.columns, ...order.rows].map(row => row.map(cell).join(",")).join("\n");
}
