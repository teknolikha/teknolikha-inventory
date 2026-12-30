import type { InvoiceColumn } from "../lib/invoice-columns";
import {
  customType,
  jsonb,
  bigint,
  doublePrecision,
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const createdAt = timestamp("created_at", {
  withTimezone: true,
  mode: "string",
})
  .notNull()
  .defaultNow();
const updatedAt = timestamp("updated_at", {
  withTimezone: true,
  mode: "string",
})
  .notNull()
  .defaultNow();

import type { PdfTemplates } from "../lib/pdf-template";
import type { JobOrderStatus } from "../lib/job-orders";

export const organizations = pgTable("organizations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  address: text("address").notNull().default(""),
  tin: text("tin").notNull().default(""),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  logoUrl: text("logo_url").notNull().default("/teknolikha-logo.svg"),
  pdfTemplates: jsonb("pdf_templates").$type<PdfTemplates>().notNull().default({}),
  invoicePrefix: text("invoice_prefix").notNull().default("TKI-INV"),
  quotePrefix: text("quote_prefix").notNull().default("TKI-QT"),
  paymentInstructions: text("payment_instructions").notNull().default(""),
  // GCash details for the "Pay via GCash" box on customer invoice links. The QR is a small picture kept as a data URL.
  gcashName: text("gcash_name").notNull().default(""),
  gcashNumber: text("gcash_number").notNull().default(""),
  gcashQr: text("gcash_qr").notNull().default(""),
  createdAt,
  updatedAt,
});

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    invoiceColumns: jsonb("invoice_columns").$type<InvoiceColumn[]>(),
    passwordHash: text("password_hash").notNull(),
    role: text("role").notNull().default("staff"),
    status: text("status").notNull().default("active"),
    // Which shop the person works at (e.g. MARIKABAN or TALISAY); cash on hand is totalled per branch.
    branchId: text("branch_id"),
    createdAt,
    updatedAt,
  },
  (table) => [
    uniqueIndex("users_email_unique").on(table.email),
  ],
);

// Text that is always saved and read in capitals, so older mixed-case rows show in capitals too.
const upperText = customType<{ data: string; driverData: string }>({
  dataType: () => "text",
  toDriver: value => value.toUpperCase(),
  fromDriver: value => value.toUpperCase(),
});

export const customers = pgTable(
  "customers",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    name: upperText("name").notNull(),
    contactName: text("contact_name").notNull().default(""),
    email: text("email").notNull().default(""),
    phone: text("phone").notNull().default(""),
    billingAddress: text("billing_address").notNull().default(""),
    tin: text("tin").notNull().default(""),
    rewardsActive: boolean("rewards_active").notNull().default(false),
    rewardsEligibleCents: bigint("rewards_eligible_cents", { mode: "number" }).notNull().default(0),
    rewardsSpent: integer("rewards_spent").notNull().default(0),
    paymentTerms: text("payment_terms").notNull().default("Due on receipt"),
    isActive: integer("is_active").notNull().default(1),
    createdAt,
    updatedAt,
  },
  (table) => [index("customers_organization_idx").on(table.organizationId)],
);

export const items = pgTable(
  "items",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    // No longer shown in the app (kept so older codes are not lost).
    sku: text("sku").notNull().default(""),
    // Optional grouping such as "T-shirt", "Jersey" or "Service".
    itemType: text("item_type").notNull().default(""),
    // Items that are kept in stock (e.g. ready-made T-shirts) record how many are available; others leave it off.
    tracksStock: integer("tracks_stock").notNull().default(0),
    stockQuantity: integer("stock_quantity").notNull().default(0),
    unit: text("unit").notNull().default("piece"),
    sellingPrice: integer("selling_price").notNull().default(0),
    isActive: integer("is_active").notNull().default(1),
    createdAt,
    updatedAt,
  },
  (table) => [
    index("items_organization_idx").on(table.organizationId),
    // Item names are unique per business, ignoring capitals and spaces at the ends.
    uniqueIndex("items_name_unique").on(table.organizationId, sql`lower(trim(${table.name}))`),
  ],
);

export const quotes = pgTable(
  "quotes",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    number: text("number").notNull(),
    customerId: text("customer_id").notNull(),
    quoteDate: text("quote_date").notNull(),
    subject: text("subject").notNull().default(""),
    terms: text("terms").notNull().default(""),
    status: text("status").notNull().default("draft"),
    subtotal: integer("subtotal").notNull().default(0),
    discountType: text("discount_type").notNull().default("none"),
    // Percentages are stored as basis points (e.g. 12.5% = 1250); exact discounts use centavos.
    discountValue: integer("discount_value").notNull().default(0),
    total: integer("total").notNull().default(0),
    convertedInvoiceId: text("converted_invoice_id"),
    // Secret code in the customer link; empty until a link is created.
    shareToken: text("share_token"),
    createdBy: text("created_by").notNull(),
    createdAt,
    updatedAt,
  },
  (table) => [
    uniqueIndex("quotes_number_unique").on(table.number),
    uniqueIndex("quotes_share_token_unique").on(table.shareToken),
    index("quotes_customer_idx").on(table.customerId),
    index("quotes_status_idx").on(table.status),
  ],
);

export const quoteItems = pgTable(
  "quote_items",
  {
    id: text("id").primaryKey(),
    quoteId: text("quote_id").notNull(),
    itemId: text("item_id"),
    description: text("description").notNull(),
    quantity: real("quantity").notNull().default(1),
    unit: text("unit").notNull().default("piece"),
    unitPrice: integer("unit_price").notNull().default(0),
    amount: integer("amount").notNull().default(0),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [index("quote_items_quote_idx").on(table.quoteId)],
);

export const invoices = pgTable(
  "invoices",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    number: text("number").notNull(),
    customerId: text("customer_id").notNull(),
    quoteId: text("quote_id"),
    orderProgress: text("order_progress").notNull().default("Untracked"),
    orderSource: text("order_source").notNull().default("Unspecified"),
    pickupDate: text("pickup_date").notNull().default(""),
    // The branch (by name, e.g. TALISAY) where the customer picks the order up; empty when not set.
    pickupBranch: text("pickup_branch").notNull().default(""),
    invoiceDate: text("invoice_date").notNull(),
    dueDate: text("due_date").notNull(),
    subject: text("subject").notNull().default(""),
    terms: text("terms").notNull().default(""),
    status: text("status").notNull().default("draft"),
    subtotal: integer("subtotal").notNull().default(0),
    // Percentages are stored as basis points (e.g. 12.5% = 1250); exact discounts use centavos.
    discountType: text("discount_type").notNull().default("none"),
    discountValue: integer("discount_value").notNull().default(0),
    total: integer("total").notNull().default(0),
    rewardDiscount: integer("reward_discount").notNull().default(0),
    paidAmount: integer("paid_amount").notNull().default(0),
    // Secret code in the customer link; empty until a link is created.
    shareToken: text("share_token"),
    // Pieces this invoice has taken from item stock, by item id. Saving, voiding or deleting the invoice
    // applies only the difference, so stock is never deducted twice.
    stockDeducted: jsonb("stock_deducted").$type<Record<string, number>>().notNull().default({}),
    createdBy: text("created_by").notNull(),
    createdAt,
    updatedAt,
  },
  (table) => [
    uniqueIndex("invoices_number_unique").on(table.number),
    uniqueIndex("invoices_share_token_unique").on(table.shareToken),
    index("invoices_customer_idx").on(table.customerId),
    index("invoices_status_idx").on(table.status),
    index("invoices_date_idx").on(table.invoiceDate),
  ],
);

export const invoiceItems = pgTable(
  "invoice_items",
  {
    id: text("id").primaryKey(),
    invoiceId: text("invoice_id").notNull(),
    itemId: text("item_id"),
    description: text("description").notNull(),
    quantity: real("quantity").notNull().default(1),
    unit: text("unit").notNull().default("piece"),
    unitPrice: integer("unit_price").notNull().default(0),
    amount: integer("amount").notNull().default(0),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [index("invoice_items_invoice_idx").on(table.invoiceId)],
);

export const payments = pgTable(
  "payments",
  {
    id: text("id").primaryKey(),
    invoiceId: text("invoice_id").notNull(),
    paymentDate: text("payment_date").notNull(),
    amount: integer("amount").notNull(),
    method: text("method").notNull().default("Cash"),
    reference: text("reference").notNull().default(""),
    notes: text("notes").notNull().default(""),
    createdBy: text("created_by").notNull(),
    createdAt,
  },
  (table) => [
    index("payments_invoice_idx").on(table.invoiceId),
    index("payments_date_idx").on(table.paymentDate),
  ],
);

export const expenseCategories = pgTable(
  "expense_categories",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    name: text("name").notNull(),
    isActive: integer("is_active").notNull().default(1),
    createdAt,
    updatedAt,
  },
  (table) => [
    uniqueIndex("expense_categories_name_unique").on(
      table.organizationId,
      table.name,
    ),
  ],
);

export const expenses = pgTable(
  "expenses",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull(),
    categoryId: text("category_id").notNull(),
    expenseDate: text("expense_date").notNull(),
    amount: integer("amount").notNull(),
    payee: text("payee").notNull().default(""),
    paymentMethod: text("payment_method").notNull().default("Cash"),
    notes: text("notes").notNull().default(""),
    createdBy: text("created_by").notNull(),
    createdAt,
    updatedAt,
  },
  (table) => [
    index("expenses_category_idx").on(table.categoryId),
    index("expenses_date_idx").on(table.expenseDate),
  ],
);

export const activityLogs = pgTable("activity_logs", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  actorId: text("actor_id").notNull(),
  actorName: text("actor_name").notNull(),
  action: text("action").notNull(),
  reference: text("reference").notNull(),
  amount: integer("amount"),
  createdAt,
}, table => [index("activity_logs_org_date").on(table.organizationId, table.createdAt, table.id)]);

export const archivedYears = pgTable("archived_years", {
  organizationId: text("organization_id").notNull(),
  year: integer("year").notNull(),
}, t => [primaryKey({ columns: [t.organizationId, t.year] })]);
export const inventoryItems = pgTable("inventory_items", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  name: text("name").notNull(),
  category: text("category").notNull().default(""),
  unit: text("unit").notNull().default("pcs"),
  quantity: doublePrecision("quantity").notNull().default(0),
  lowStock: doublePrecision("low_stock").notNull().default(0),
});

export const inventoryMovements = pgTable("inventory_movements", {
  id: text("id").primaryKey(),
  itemId: text("item_id").notNull().references(() => inventoryItems.id, { onDelete: "cascade" }),
  change: doublePrecision("change").notNull(),
  note: text("note").notNull().default(""),
  actorName: text("actor_name").notNull(),
  createdAt,
});

// A job order is a production list for one customer: the pasted TSV is stored as
// a header row (columns) plus data rows, so any column layout works.
export const jobOrders = pgTable("job_orders", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  // Running number shown as JO-001, handed out by the database so it never repeats.
  number: integer("number").notNull().default(sql`nextval('job_orders_number_seq')`),
  customerId: text("customer_id").notNull(),
  // The invoice it was made with ("Also create" on an invoice); empty for job orders made on their own.
  invoiceId: text("invoice_id"),
  subject: text("subject").notNull().default(""),
  pickupDate: text("pickup_date").notNull().default(""),
  notes: text("notes").notNull().default(""),
  status: text("status").$type<JobOrderStatus>().notNull().default("for_approval"),
  columns: jsonb("columns").$type<string[]>().notNull().default([]),
  rows: jsonb("rows").$type<string[][]>().notNull().default([]),
  // Secret code in the customer link; empty until a link is created.
  shareToken: text("share_token"),
  createdBy: text("created_by").notNull(),
  createdAt,
  updatedAt,
}, table => [
  uniqueIndex("job_orders_org_number").on(table.organizationId, table.number),
  uniqueIndex("job_orders_share_token_unique").on(table.shareToken),
  uniqueIndex("job_orders_invoice_unique").on(table.invoiceId),
]);

// Production Board cards: one per order, titled by the customer, optionally linked to an invoice and a job order.
// When linked, the card's column follows the invoice's order progress (Done = Picked up).
export const productionCards = pgTable("production_cards", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  customerId: text("customer_id").notNull(),
  invoiceId: text("invoice_id"),
  jobOrderId: text("job_order_id"),
  // Who works on it. assignedBy/assignedAt mark each new assignment, for notifications later.
  assignedTo: text("assigned_to"),
  assignedBy: text("assigned_by"),
  assignedAt: timestamp("assigned_at", { withTimezone: true, mode: "string" }),
  details: text("details").notNull().default(""),
  stage: text("stage").notNull().default("Queued"),
  createdBy: text("created_by").notNull(),
  createdAt,
  updatedAt,
}, table => [
  index("production_cards_org_idx").on(table.organizationId, table.createdAt),
  uniqueIndex("production_cards_invoice_unique").on(table.invoiceId),
  uniqueIndex("production_cards_job_order_unique").on(table.jobOrderId),
  index("production_cards_assignee_idx").on(table.assignedTo, table.assignedAt),
]);

// Pictures added to production card descriptions, served by /api/production/images/<id>.
export const productionImages = pgTable("production_images", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  mimeType: text("mime_type").notNull(),
  // Base64 bytes, resized in the browser before upload (about 1600px at most).
  data: text("data").notNull(),
  // A small JPEG copy (480px at most, base64) for card covers on the board; empty when there is none.
  small: text("small").notNull().default(""),
  createdBy: text("created_by").notNull(),
  createdAt,
});

// In-app notifications (the bell). view + ref say what opens when one is clicked.
export const notifications = pgTable("notifications", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  recipientId: text("recipient_id").notNull(),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  view: text("view").notNull(),
  ref: text("ref"),
  actorName: text("actor_name").notNull(),
  readAt: timestamp("read_at", { withTimezone: true, mode: "string" }),
  createdAt,
}, table => [index("notifications_recipient_idx").on(table.recipientId, table.createdAt)]);

// Jobs that run once a day, started by the first request after their time (e.g. morning pickup reminders).
export const dailyRuns = pgTable("daily_runs", {
  organizationId: text("organization_id").notNull(),
  name: text("name").notNull(),
  day: text("day").notNull(),
  ranAt: timestamp("ran_at", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
}, table => [primaryKey({ name: "daily_runs_pk", columns: [table.organizationId, table.name, table.day] })]);

// The shop's branches. Each user belongs to one; the Dashboard groups staff cash on hand by branch.
export const branches = pgTable("branches", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  name: text("name").notNull(),
  createdAt,
}, table => [uniqueIndex("branches_name_unique").on(table.organizationId, table.name)]);

// Weekly cash closing: one per branch and week (named by its Saturday), with what each staff member handed over.
export const weeklyClosings = pgTable("weekly_closings", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  branchId: text("branch_id").notNull(),
  weekEnd: text("week_end").notNull(),
  note: text("note").notNull().default(""),
  closedBy: text("closed_by").notNull(),
  createdAt,
}, table => [uniqueIndex("weekly_closings_week_unique").on(table.organizationId, table.branchId, table.weekEnd)]);

// The figures as they were when recorded, in centavos. Handed-over cash comes off the person's cash on hand.
export const weeklyClosingLines = pgTable("weekly_closing_lines", {
  closingId: text("closing_id").notNull().references(() => weeklyClosings.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  userName: text("user_name").notNull(),
  opening: integer("opening").notNull(),
  cashReceived: integer("cash_received").notNull(),
  otherReceived: integer("other_received").notNull(),
  expenses: integer("expenses").notNull(),
  handedOver: integer("handed_over").notNull(),
}, table => [primaryKey({ name: "weekly_closing_lines_pk", columns: [table.closingId, table.userId] })]);

// Payroll. People are kept apart from app accounts because some (sewers) have none; a linked account sees its own payslips.
export const payrollStaff = pgTable("payroll_staff", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  name: text("name").notNull(),
  userId: text("user_id"),
  payType: text("pay_type").$type<"fixed" | "daily" | "varies">().notNull(),
  position: text("position").notNull().default(""),
  // half: paid on the 15th and 30th. weekly: paid every Friday. oncall: paid for the dates they worked, at any time.
  schedule: text("schedule").$type<"half" | "weekly" | "oncall">().notNull().default("half"),
  // Centavos per pay period or per day; 0 when the amount is typed each payday.
  rate: integer("rate").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt,
  updatedAt,
}, table => [uniqueIndex("payroll_staff_user_unique").on(table.userId)]);

export const payrollAdvances = pgTable("payroll_advances", {
  id: text("id").primaryKey(),
  staffId: text("staff_id").notNull().references(() => payrollStaff.id),
  day: text("day").notNull(),
  amount: integer("amount").notNull(),
  note: text("note").notNull().default(""),
  createdBy: text("created_by").notNull(),
  createdAt,
}, table => [index("payroll_advances_staff_idx").on(table.staffId)]);

// One per person and pay period, with the rate as it was. expenseId is the Salary expense made with it.
export const payslips = pgTable("payslips", {
  id: text("id").primaryKey(),
  staffId: text("staff_id").notNull().references(() => payrollStaff.id),
  staffName: text("staff_name").notNull(),
  position: text("position").notNull().default(""),
  schedule: text("schedule").$type<"half" | "weekly" | "oncall">().notNull().default("half"),
  periodStart: text("period_start").notNull(),
  periodEnd: text("period_end").notNull(),
  payday: text("payday").notNull(),
  paidOn: text("paid_on").notNull(),
  payType: text("pay_type").$type<"fixed" | "daily" | "varies">().notNull(),
  rate: integer("rate").notNull(),
  days: real("days").notNull().default(0),
  basic: integer("basic").notNull(),
  overtime: integer("overtime").notNull(),
  bonus: integer("bonus").notNull(),
  deductions: integer("deductions").notNull(),
  advance: integer("advance").notNull(),
  net: integer("net").notNull(),
  note: text("note").notNull().default(""),
  expenseId: text("expense_id"),
  createdBy: text("created_by").notNull(),
  createdAt,
}, table => [uniqueIndex("payslips_period_unique").on(table.staffId, table.periodStart)]);
