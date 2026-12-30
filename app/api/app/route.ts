import { validInvoiceColumns } from "@/lib/invoice-columns";
import { templateSchema } from "@/lib/pdf-template";
import { and, desc, eq, gte, ilike, lt, sql } from "drizzle-orm";
import { auth } from "@/auth";
import { changeOwnPassword, hashPassword, SetupError } from "@/lib/auth-users";
import { packDescription, pieceUnit } from "@/lib/document-lines";
import { orderSources, orderStages } from "../../../lib/orders";
import { WALK_IN_ID, WALK_IN_NAME } from "../../../lib/walk-in";
import { newShareToken } from "../../../lib/customer-link";
import { getDb, withWriteTransaction } from "../../../db";
import { syncInvoiceStock } from "../../../lib/invoice-stock";
import { notifyAdmins, notifyPeople } from "../../../lib/notifications";
import { cleanJobOrderTable } from "../../../lib/job-orders";
import {
  activityLogs,
  archivedYears,
  customers,
  expenseCategories,
  payslips,
  expenses,
  invoiceItems,
  invoices,
  items,
  jobOrders,
  organizations,
  productionCards,
  payments,
  quoteItems,
  quotes,
  users,
  branches,
} from "../../../db/schema";
import {
  AppAccessError,
  type AppMember,
  assertOwnOrganization,
  ensureMember,
  getSnapshot,
  isoDate,
  newId,
  nextDocumentNumber,
  requireAdmin,
  toCents,
} from "../../../lib/invoice-data";

export const dynamic = "force-dynamic";

const ORGANIZATION_ID = "teknolikha";

type RecordInput = Record<string, unknown>;
type LineInput = {
  itemId?: string;
  itemName?: string;
  description?: string;
  quantity?: number | string;
  unit?: string;
  unitPrice?: number | string;
};

function asRecord(value: unknown): RecordInput {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as RecordInput)
    : {};
}

function text(value: unknown, fallback = "") {
  return typeof value === "string" ? value.trim() : fallback;
}

function passwordValue(value: unknown) {
  return typeof value === "string" ? value : "";
}

function required(value: unknown, label: string) {
  const result = text(value);
  if (!result) throw new AppAccessError(`${label} is required.`);
  return result;
}

function date(value: unknown) {
  const result = text(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(result) ? result : isoDate();
}

function asId(value: unknown) {
  return text(value);
}

function parseLines(value: unknown) {
  const raw = Array.isArray(value) ? (value as LineInput[]) : [];
  const lines = raw
    .map((line, index) => {
      const quantity = Number(line.quantity) || 1;
      if (!Number.isInteger(quantity) || quantity < 1) throw new AppAccessError("Quantity must be a whole number, 1 or more.");
      const unitPrice = toCents(line.unitPrice);
      const description = packDescription(text(line.itemId) ? text(line.itemName) : "", text(line.description));
      return {
        id: newId(),
        itemId: text(line.itemId) || null,
        description,
        quantity,
        unit: pieceUnit(text(line.unit) || "pc", quantity),
        unitPrice,
        amount: Math.round(quantity * unitPrice),
        sortOrder: index,
      };
    })
    .filter((line) => line.description);
  if (!lines.length) throw new AppAccessError("Add at least one item.");
  return lines;
}

function total(lines: ReturnType<typeof parseLines>) {
  return lines.reduce((sum, line) => sum + line.amount, 0);
}

function discount(data: RecordInput, subtotal: number) {
  const requestedType = text(data.discountType);
  const discountType = ["percent", "amount"].includes(requestedType)
    ? requestedType
    : "none";
  const requestedValue = Math.max(0, Number(data.discountValue) || 0);
  const discountValue =
    discountType === "percent"
      ? Math.min(10000, Math.round(requestedValue * 100))
      : discountType === "amount"
        ? Math.min(subtotal, toCents(requestedValue))
        : 0;
  const discountAmount =
    discountType === "percent"
      ? Math.round((subtotal * discountValue) / 10000)
      : discountType === "amount"
        ? discountValue
        : 0;

  return {
    discountType,
    discountValue,
    total: Math.max(0, subtotal - discountAmount),
  };
}

async function currentIdentity() {
  const session = await auth();
  const user = session?.user;
  if (!user?.id || !user.email) {
    throw new AppAccessError("Please sign in to access Teknolikha Business Center.");
  }

  return {
    userId: user.id,
    displayName: user.name || user.email,
    email: user.email,
  };
}

async function ownCustomer(id: string) {
  const db = getDb();
  const [record] = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
  if (!record) throw new AppAccessError("Customer was not found.");
  assertOwnOrganization(record.organizationId);
  return record;
}

async function ownItem(id: string) {
  const db = getDb();
  const [record] = await db.select().from(items).where(eq(items.id, id)).limit(1);
  if (!record) throw new AppAccessError("Item was not found.");
  assertOwnOrganization(record.organizationId);
  return record;
}

async function ownQuote(id: string) {
  const db = getDb();
  const [record] = await db.select().from(quotes).where(eq(quotes.id, id)).limit(1);
  if (!record) throw new AppAccessError("Quote was not found.");
  assertOwnOrganization(record.organizationId);
  return record;
}

async function ownInvoice(id: string) {
  const db = getDb();
  const [record] = await db.select().from(invoices).where(eq(invoices.id, id)).limit(1);
  if (!record) throw new AppAccessError("Invoice was not found.");
  assertOwnOrganization(record.organizationId);
  return record;
}

async function ownExpense(id: string, member: AppMember) {
  const db = getDb();
  const [record] = await db.select().from(expenses).where(eq(expenses.id, id)).limit(1);
  if (!record || (member.role !== "admin" && record.createdBy !== member.id)) throw new AppAccessError("Expense was not found.");
  assertOwnOrganization(record.organizationId);
  return record;
}

async function saveCustomer(data: RecordInput) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = asId(data.id);
  const values = {
    name: required(data.name, "Customer name"),
    contactName: text(data.contactName),
    email: text(data.email),
    phone: text(data.phone),
    billingAddress: text(data.billingAddress),
    tin: text(data.tin),
    ...(typeof data.rewardsActive === "boolean" ? { rewardsActive: data.rewardsActive } : {}),
    paymentTerms: text(data.paymentTerms, "Due on receipt"),
    isActive: data.isActive === false ? 0 : 1,
    updatedAt: now,
  };
  if (id) {
    if (id === WALK_IN_ID) throw new AppAccessError("The walk-in customer is reserved for counter sales.");
    await ownCustomer(id);
    await db.update(customers).set(values).where(eq(customers.id, id));
  } else {
    const createdId = newId();
    await db.insert(customers).values({ id: createdId, organizationId: ORGANIZATION_ID, ...values });
    return createdId;
  }
  return id;
}

async function deleteCustomer(data: RecordInput) {
  const id = required(data.id, "Customer");
  const db = getDb();
  const removed = await ownCustomer(id);
  if (id === WALK_IN_ID) throw new AppAccessError("The walk-in customer is reserved for counter sales.");
  await db.delete(customers).where(eq(customers.id, id));
  return removed.name;
}

async function saveItem(data: RecordInput) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = asId(data.id);
  const name = required(data.name, "Item name");
  // A price is required: blank, zero or negative prices are refused.
  if (typeof data.sellingPrice !== "number" && (typeof data.sellingPrice !== "string" || !data.sellingPrice.trim())) throw new AppAccessError("Selling price is required.");
  const sellingPrice = toCents(data.sellingPrice);
  if (!(sellingPrice > 0)) throw new AppAccessError("Enter a selling price greater than ₱0.00.");
  // Names are unique, ignoring capitals and spaces at the ends (the database enforces this too).
  const [sameName] = await db.select({ id: items.id }).from(items)
    .where(and(eq(items.organizationId, ORGANIZATION_ID), sql`lower(trim(${items.name})) = lower(${name})`)).limit(1);
  if (sameName && sameName.id !== id) throw new AppAccessError(`An item named "${name}" already exists. Use a different name or edit that item.`);
  const values = {
    name,
    itemType: text(data.itemType),
    tracksStock: data.tracksStock === true ? 1 : 0,
    stockQuantity: data.tracksStock === true ? Math.max(0, Math.min(1_000_000, Math.floor(Number(data.stockQuantity) || 0))) : 0,
    unit: text(data.unit) || "pc",
    sellingPrice,
    isActive: data.isActive === false ? 0 : 1,
    updatedAt: now,
  };
  if (id) {
    await ownItem(id);
    await db.update(items).set(values).where(eq(items.id, id));
  } else {
    const createdId = newId();
    await db.insert(items).values({ id: createdId, organizationId: ORGANIZATION_ID, ...values });
    return createdId;
  }
  return id;
}

async function deleteItem(data: RecordInput) {
  const id = required(data.id, "Item");
  const db = getDb();
  const removed = await ownItem(id);
  await db.delete(items).where(eq(items.id, id));
  return removed.name;
}

async function saveQuote(data: RecordInput, memberId: string) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = asId(data.id);
  const customerId = required(data.customerId, "Customer");
  await ownCustomer(customerId);
  const lines = parseLines(data.lines);
  const subtotal = total(lines);
  const documentDiscount = discount(data, subtotal);
  const status = ["draft", "sent", "approved", "declined"].includes(text(data.status))
    ? text(data.status)
    : "draft";
  const values = {
    customerId,
    quoteDate: date(data.quoteDate),
    subject: text(data.subject),
    terms: text(data.terms),
    status,
    subtotal,
    ...documentDiscount,
    updatedAt: now,
  };

  let quoteId = id;
  if (id) {
    const existing = await ownQuote(id);
    if (existing.convertedInvoiceId) {
      throw new AppAccessError("A converted quote cannot be changed. Update the linked invoice instead.");
    }
    await db.update(quotes).set(values).where(eq(quotes.id, id));
    await db.delete(quoteItems).where(eq(quoteItems.quoteId, id));
  } else {
    quoteId = newId();
    await db.insert(quotes).values({
      id: quoteId,
      organizationId: ORGANIZATION_ID,
      number: await nextDocumentNumber("quote"),
      createdBy: memberId,
      ...values,
    });
  }
  await db.insert(quoteItems).values(lines.map((line) => ({ ...line, quoteId })));
  return quoteId;
}

async function deleteQuote(data: RecordInput) {
  const id = required(data.id, "Quote");
  const db = getDb();
  const quote = await ownQuote(id);
  if (quote.convertedInvoiceId) throw new AppAccessError("Converted quotes are retained as a financial record.");
  await db.delete(quoteItems).where(eq(quoteItems.quoteId, id));
  await db.delete(quotes).where(eq(quotes.id, id));
  return quote.number;
}

async function convertQuote(data: RecordInput, memberId: string) {
  const db = getDb();
  const quote = await ownQuote(required(data.id, "Quote"));
  if (quote.status === "declined") throw new AppAccessError("A declined quote cannot be converted.");
  if (quote.convertedInvoiceId) throw new AppAccessError("This quote has already been converted into an invoice.");

  const sourceLines = await db.select().from(quoteItems).where(eq(quoteItems.quoteId, quote.id));
  if (!sourceLines.length) throw new AppAccessError("This quote has no items to convert.");
  const invoiceId = newId();
  const today = isoDate();
  const dueDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await db.insert(invoices).values({
    id: invoiceId,
    organizationId: ORGANIZATION_ID,
    number: await nextDocumentNumber("invoice"),
    customerId: quote.customerId,
    quoteId: quote.id,
    orderProgress: "Queued",
    invoiceDate: today,
    dueDate,
    subject: quote.subject,
    terms: quote.terms,
    status: "sent",
    subtotal: quote.subtotal,
    discountType: quote.discountType,
    discountValue: quote.discountValue,
    total: quote.total,
    paidAmount: 0,
    createdBy: memberId,
    updatedAt: new Date().toISOString(),
  });
  await db.insert(invoiceItems).values(
    sourceLines.map((line) => ({
      id: newId(),
      invoiceId,
      itemId: line.itemId,
      description: line.description,
      quantity: line.quantity,
      unit: line.unit,
      unitPrice: line.unitPrice,
      amount: line.amount,
      sortOrder: line.sortOrder,
    })),
  );
  await db
    .update(quotes)
    .set({ convertedInvoiceId: invoiceId, updatedAt: new Date().toISOString() })
    .where(eq(quotes.id, quote.id));
  // A converted quote becomes an issued invoice, so its stocked items are taken now.
  await syncInvoiceStock(invoiceId);
  return invoiceId;
}

async function saveInvoice(data: RecordInput, memberId: string) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = asId(data.id);
  const customerId = required(data.customerId, "Customer");
  if (customerId === WALK_IN_ID) {
    await db.insert(customers).values({ id: WALK_IN_ID, organizationId: ORGANIZATION_ID, name: WALK_IN_NAME })
      .onConflictDoNothing({ target: customers.id });
  } else {
    await ownCustomer(customerId);
  }
  const lines = parseLines(data.lines);
  const subtotal = total(lines);
  const documentDiscount = discount(data, subtotal);
  const requestedStatus = text(data.status);
  const status = ["draft", "sent", "partially_paid", "paid", "overdue", "void"].includes(requestedStatus)
    ? requestedStatus
    : "draft";
  if (data.orderSource !== undefined && !orderSources.some(source => source === data.orderSource)) throw new AppAccessError("Choose a valid order source.");
  const pickupDate = data.pickupDate === undefined ? undefined : String(data.pickupDate);
  if (pickupDate && (!/^\d{4}-\d{2}-\d{2}$/.test(pickupDate) || !Number.isFinite(Date.parse(pickupDate)) || new Date(pickupDate).toISOString().slice(0, 10) !== pickupDate)) {
    throw new AppAccessError("Choose a valid pickup date.");
  }
  const pickupBranch = data.pickupBranch === undefined ? undefined : text(data.pickupBranch).toUpperCase();
  if (pickupBranch) {
    const [known] = await getDb().select({ id: branches.id }).from(branches)
      .where(and(eq(branches.organizationId, ORGANIZATION_ID), eq(branches.name, pickupBranch))).limit(1);
    if (!known) throw new AppAccessError("Choose a valid pickup branch.");
  }
  const values = {
    ...(data.orderSource !== undefined && { orderSource: String(data.orderSource) }),
    ...(pickupDate !== undefined && { pickupDate }),
    ...(pickupBranch !== undefined && { pickupBranch }),
    customerId,
    invoiceDate: date(data.invoiceDate),
    dueDate: date(data.dueDate),
    subject: text(data.subject),
    terms: text(data.terms),
    status,
    subtotal,
    ...documentDiscount,
    updatedAt: now,
  };
  if (id) {
    const existing = await ownInvoice(id);
    values.total -= existing.rewardDiscount;
    if (existing.rewardDiscount && status === "draft") throw new AppAccessError("An invoice with redeemed rewards must remain issued.");
    if (existing.status === "void") throw new AppAccessError("Void invoices cannot be changed.");
    const paidAmount = existing.paidAmount;
    if (paidAmount > values.total) throw new AppAccessError("The invoice total cannot be less than payments already received.");
    const paymentStatus = paidAmount >= values.total && (paidAmount || existing.rewardDiscount) ? "paid" : paidAmount > 0 ? "partially_paid" : status;
    await db.update(invoices).set({ ...values, status: paymentStatus }).where(eq(invoices.id, id));
    await db.delete(invoiceItems).where(eq(invoiceItems.invoiceId, id));
    await db.insert(invoiceItems).values(lines.map((line) => ({ ...line, invoiceId: id })));
    await syncInvoiceStock(id);
    return id;
  }

  const deposit = asRecord(data.downPayment);
  const rawAmount = Number(deposit.amount ?? 0);
  const amount = Math.round(rawAmount * 100);
  if (!Number.isFinite(rawAmount) || rawAmount < 0 || amount > documentDiscount.total || (rawAmount > 0 && amount === 0)) {
    throw new AppAccessError("Enter a down payment between zero and the discounted invoice total.");
  }
  const requestId = text(data.creationId);
  const invoiceId = /^[a-f0-9-]{36}$/i.test(requestId) ? requestId : newId();
  if (requestId) {
    const [saved] = await db.select({ creator: invoices.createdBy, org: invoices.organizationId })
      .from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
    if (saved?.creator === memberId && saved.org === ORGANIZATION_ID) return;
  }
  const create = db.insert(invoices).values({
    ...values, orderProgress: "Queued", id: invoiceId, organizationId: ORGANIZATION_ID,
    number: await nextDocumentNumber("invoice"), quoteId: text(data.quoteId) || null,
    createdBy: memberId, paidAmount: amount,
    status: amount ? (amount === documentDiscount.total ? "paid" : "partially_paid") : status,
  });
  const entries = db.insert(invoiceItems).values(lines.map((line) => ({ ...line, invoiceId })));
  await create;
  await entries;
  await syncInvoiceStock(invoiceId);
  if (amount) {
    await db.insert(payments).values({
      id: newId(), invoiceId, amount, createdBy: memberId,
      paymentDate: date(deposit.paymentDate || values.invoiceDate),
      method: text(deposit.method) || "Cash", reference: text(deposit.reference), notes: "Down payment",
    });
  }
  return invoiceId;
}

// "Also create" on a new invoice: a job order from the pasted list and/or a Production Board card.
// Also offered when editing: an invoice keeps at most one card, and a new job order joins its card when it has none.
// Runs in the same transaction as the invoice, so a problem with either one saves nothing.
async function createOrderExtras(data: RecordInput, invoice: typeof invoices.$inferSelect, member: AppMember) {
  const db = getDb();
  const extras = asRecord(data.alsoCreate);
  const made: string[] = [];
  if (!extras.card && !extras.jobOrder) return made;
  const [existing] = await db.select({ id: productionCards.id, jobOrderId: productionCards.jobOrderId }).from(productionCards).where(eq(productionCards.invoiceId, invoice.id));
  const [madeBefore] = await db.select({ id: jobOrders.id }).from(jobOrders).where(eq(jobOrders.invoiceId, invoice.id));
  if (extras.card && existing) throw new AppAccessError("This invoice is already on the Production Board.");
  if (extras.jobOrder && (existing?.jobOrderId || madeBefore)) throw new AppAccessError("This invoice already has a job order.");
  // A new card joins the invoice's existing job order, unless another card already shows it.
  const [taken] = madeBefore ? await db.select({ id: productionCards.id }).from(productionCards).where(eq(productionCards.jobOrderId, madeBefore.id)) : [];
  let jobOrderId: string | null = madeBefore && !taken ? madeBefore.id : null;
  if (extras.jobOrder) {
    const list = asRecord(extras.jobOrder);
    const table = cleanJobOrderTable(list.columns, list.rows);
    if ("error" in table) throw new AppAccessError("Job order: " + table.error);
    jobOrderId = newId();
    const [order] = await db.insert(jobOrders).values({
      id: jobOrderId, organizationId: ORGANIZATION_ID, customerId: invoice.customerId, invoiceId: invoice.id, createdBy: member.name,
      subject: invoice.subject || invoice.number, pickupDate: invoice.pickupDate || "", status: "for_approval",
      notes: "Created with invoice " + invoice.number, ...table,
    }).returning();
    made.push("JO-" + String(order.number).padStart(3, "0"));
    if (existing) await db.update(productionCards).set({ jobOrderId, updatedAt: sql`now()` }).where(eq(productionCards.id, existing.id));
  }
  if (extras.card) {
    const card = asRecord(extras.card);
    const assignedTo = text(card.assignedTo) || null;
    if (assignedTo) {
      const [person] = await db.select({ id: users.id }).from(users).where(eq(users.id, assignedTo));
      if (!person) throw new AppAccessError("Production card: that person no longer has an account.");
    }
    const id = newId();
    const stage = orderStages.some(s => s === invoice.orderProgress) ? invoice.orderProgress : "Queued";
    await db.insert(productionCards).values({
      id, organizationId: ORGANIZATION_ID, customerId: invoice.customerId, invoiceId: invoice.id, jobOrderId,
      assignedTo, assignedBy: assignedTo ? member.id : null, assignedAt: assignedTo ? sql`now()` : null,
      details: text(card.details).slice(0, 20000), stage, createdBy: member.name,
    });
    made.push("production card");
    if (assignedTo) {
      const [customer] = await db.select({ name: customers.name }).from(customers).where(eq(customers.id, invoice.customerId));
      await notifyPeople([assignedTo], member, {
        kind: "assignment", title: member.name + " assigned you a card", view: "production", ref: id,
        body: [customer?.name, invoice.number].filter(Boolean).join(" · "),
      });
    }
  }
  return made;
}

async function deleteInvoice(data: RecordInput) {
  const id = required(data.id, "Invoice");
  const db = getDb();
  const invoice = await ownInvoice(id);
  if (invoice.status !== "draft") {
    throw new AppAccessError("Only Draft invoices may be deleted. Void an issued invoice instead.");
  }
  await syncInvoiceStock(id, true);
  await db.delete(invoiceItems).where(eq(invoiceItems.invoiceId, id));
  await db.delete(payments).where(eq(payments.invoiceId, id));
  await db.delete(invoices).where(eq(invoices.id, id));
  return invoice.number;
}

async function recordPayment(data: RecordInput, memberId: string) {
  const db = getDb();
  const invoice = await ownInvoice(required(data.invoiceId, "Invoice"));
  if (invoice.status === "void") throw new AppAccessError("A void invoice cannot receive a payment.");
  const amount = toCents(data.amount);
  if (!amount) throw new AppAccessError("Enter a payment amount greater than zero.");
  const remaining = Math.max(0, invoice.total - invoice.paidAmount);
  if (amount > remaining) throw new AppAccessError("Payment cannot exceed the remaining balance.");
  const receipt = await db.execute(sql`
    WITH credited AS (
      UPDATE ${invoices}
      SET paid_amount = paid_amount + ${amount},
          status = CASE WHEN paid_amount + ${amount} = total THEN 'paid' ELSE 'partially_paid' END,
          updated_at = ${new Date().toISOString()}
      WHERE id = ${invoice.id} AND status <> 'void' AND total - paid_amount >= ${amount}
      RETURNING id
    )
    INSERT INTO ${payments} (id, invoice_id, payment_date, amount, method, reference, notes, created_by)
    SELECT ${newId()}, id, ${date(data.paymentDate)}, ${amount}, ${text(data.method, "Cash")},
           ${text(data.reference)}, ${text(data.notes)}, ${memberId} FROM credited
    RETURNING id
  `);
  if (!receipt.rows.length) throw new AppAccessError("The balance changed. Refresh the invoice and check the amount.");
}

async function voidInvoice(data: RecordInput) {
  const db = getDb();
  const invoice = await ownInvoice(required(data.id, "Invoice"));
  if (invoice.status === "paid") throw new AppAccessError("A paid invoice cannot be voided. Record a correcting transaction instead.");
  await db
    .update(invoices)
    .set({ status: "void", updatedAt: new Date().toISOString() })
    .where(eq(invoices.id, invoice.id));
  await syncInvoiceStock(invoice.id);
}

// An expense made by Payroll must keep matching its payslip.
async function notFromPayroll(expenseId: string) {
  const [slip] = await getDb().select({ id: payslips.id }).from(payslips).where(eq(payslips.expenseId, expenseId)).limit(1);
  if (slip) throw new AppAccessError("This expense was made by Payroll. Undo the payment in the Payroll menu instead.");
}

async function saveExpense(data: RecordInput, member: AppMember) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = asId(data.id);
  const categoryId = required(data.categoryId, "Expense category");
  const [category] = await db
    .select()
    .from(expenseCategories)
    .where(eq(expenseCategories.id, categoryId))
    .limit(1);
  if (!category) throw new AppAccessError("Expense category was not found.");
  assertOwnOrganization(category.organizationId);
  const amount = toCents(data.amount);
  if (!amount) throw new AppAccessError("Enter an expense amount greater than zero.");
  const values = {
    categoryId,
    expenseDate: date(data.expenseDate),
    amount,
    payee: text(data.payee),
    paymentMethod: text(data.paymentMethod, "Cash"),
    notes: text(data.notes),
    updatedAt: now,
  };
  if (id) {
    await ownExpense(id, member);
    await notFromPayroll(id);
    await db.update(expenses).set(values).where(eq(expenses.id, id));
  } else {
    await db.insert(expenses).values({
      id: newId(),
      organizationId: ORGANIZATION_ID,
      createdBy: member.id,
      ...values,
    });
  }
}

async function deleteExpense(data: RecordInput, member: AppMember) {
  const id = required(data.id, "Expense");
  const db = getDb();
  const removed = await ownExpense(id, member);
  await notFromPayroll(id);
  await db.delete(expenses).where(eq(expenses.id, id));
  return removed.expenseDate;
}

// The transaction log only keeps the last 7 days; older entries are removed whenever
// a new entry is written or the Logs page is opened.
const LOG_RETENTION_DAYS = 7;
async function pruneOldLogs() {
  await getDb().delete(activityLogs).where(and(
    eq(activityLogs.organizationId, ORGANIZATION_ID),
    lt(activityLogs.createdAt, sql`now() - make_interval(days => ${LOG_RETENTION_DAYS})`),
  ));
}

async function saveExpenseCategory(data: RecordInput) {
  const db = getDb();
  const id = asId(data.id);
  const now = new Date().toISOString();
  const name = required(data.name, "Category name");
  if (id) {
    const [record] = await db.select().from(expenseCategories).where(eq(expenseCategories.id, id)).limit(1);
    if (!record) throw new AppAccessError("Expense category was not found.");
    assertOwnOrganization(record.organizationId);
    await db.update(expenseCategories).set({ name, updatedAt: now }).where(eq(expenseCategories.id, id));
    return id;
  }
  const createdId = newId();
  await db.insert(expenseCategories).values({
    id: createdId,
    organizationId: ORGANIZATION_ID,
    name,
    updatedAt: now,
  });
  return createdId;
}

async function deleteExpenseCategory(data: RecordInput) {
  const id = required(data.id, "Expense category");
  const db = getDb();
  const [record] = await db.select().from(expenseCategories).where(eq(expenseCategories.id, id)).limit(1);
  if (!record) throw new AppAccessError("Expense category was not found.");
  assertOwnOrganization(record.organizationId);
  const [used] = await db.select({ id: expenses.id }).from(expenses).where(eq(expenses.categoryId, id)).limit(1);
  if (used) throw new AppAccessError("This category is used by an expense and cannot be deleted.");
  await db.delete(expenseCategories).where(eq(expenseCategories.id, id));
  return record.name;
}

// The GCash QR arrives as a small picture (data URL) made in the browser; anything else is refused.
function gcashQrPicture(value: unknown) {
  const picture = text(value);
  if (!picture) return "";
  if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(picture)) throw new AppAccessError("The GCash QR must be a PNG or JPG picture.");
  if (picture.length > 700_000) throw new AppAccessError("The GCash QR picture is too large. Please use a smaller screenshot.");
  return picture;
}

async function saveOrganization(data: RecordInput) {
  const db = getDb();
  await db
    .update(organizations)
    .set({
      name: required(data.name, "Organization name"),
      address: text(data.address),
      tin: text(data.tin),
      email: text(data.email),
      phone: text(data.phone),
      invoicePrefix: text(data.invoicePrefix, "TKI-INV"),
      quotePrefix: text(data.quotePrefix, "TKI-QT"),
      paymentInstructions: text(data.paymentInstructions),
      gcashName: text(data.gcashName),
      gcashNumber: text(data.gcashNumber),
      gcashQr: gcashQrPicture(data.gcashQr),
      updatedAt: new Date().toISOString(),
    })
    .where(eq(organizations.id, ORGANIZATION_ID));
}

// The branch picked in the user form, or a new branch typed there (reused if that name already exists).
async function userBranch(data: RecordInput) {
  const db = getDb();
  const typed = text(data.newBranch).replace(/\s+/g, " ").trim().toUpperCase().slice(0, 60);
  if (typed) {
    const [found] = await db.select({ id: branches.id }).from(branches)
      .where(and(eq(branches.organizationId, ORGANIZATION_ID), eq(branches.name, typed))).limit(1);
    if (found) return found.id;
    const id = newId();
    await db.insert(branches).values({ id, organizationId: ORGANIZATION_ID, name: typed });
    return id;
  }
  const chosen = text(data.branchId);
  if (!chosen) throw new AppAccessError("Choose the user's branch.");
  const [found] = await db.select({ id: branches.id }).from(branches)
    .where(and(eq(branches.organizationId, ORGANIZATION_ID), eq(branches.id, chosen))).limit(1);
  if (!found) throw new AppAccessError("That branch was not found.");
  return found.id;
}

async function saveUser(data: RecordInput) {
  const db = getDb();
  const now = new Date().toISOString();
  const branchId = await userBranch(data);
  const id = asId(data.id);
  const role = text(data.role) === "admin" ? "admin" : "staff";
  const status = text(data.status) === "inactive" ? "inactive" : "active";
  const password = passwordValue(data.password);
  if (id) {
    const [record] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!record) throw new AppAccessError("User was not found.");
    await db
      .update(users)
      .set({
        name: required(data.name, "Name"),
        role,
        status,
        branchId,
        updatedAt: now,
        ...(password ? { passwordHash: await hashPassword(password) } : {}),
      })
      .where(eq(users.id, id));
  } else {
    if (!password) throw new AppAccessError("A temporary password is required for a new user.");
    await db.insert(users).values({
      id: newId(),
      email: required(data.email, "Email").toLowerCase(),
      name: required(data.name, "Name"),
      role,
      status,
      branchId,
      passwordHash: await hashPassword(password),
      updatedAt: now,
    });
  }
}

function message(error: unknown) {
  if (error instanceof AppAccessError || error instanceof SetupError) return error.message;
  if (
    error instanceof Error &&
    (error.message.includes("UNIQUE constraint failed") ||
      error.message.includes("duplicate key value violates unique constraint"))
  ) {
    return "A record with that number, email, or category name already exists.";
  }
  return "Something went wrong. Please try again.";
}

export async function GET(request?: Request) {
  try {
    const identity = await currentIdentity();
    const query = request && new URL(request.url).searchParams;
    if (query?.get("view") === "logs") {
      const requestedSize = Number(query.get("size"));
      const LOG_PAGE_SIZE = [10, 20, 25, 50, 100].includes(requestedSize) ? requestedSize : 20;
      const member = await ensureMember(identity);
      await requireAdmin(member);
      const page = Math.max(0, Math.min(1000000, Math.floor(Number(query.get("page")) || 0)));
      const actor = query.get("actor"), action = query.get("action");
      const from = query.get("from"), to = query.get("to");
      const search = (query.get("q") || "").trim().slice(0, 60).replace(/[\\%_]/g, "\\$&");
      if ([from, to].some(v => v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) || (from && to && from > to)) {
        throw new AppAccessError("Choose a valid date range.");
      }
      const org = eq(activityLogs.organizationId, ORGANIZATION_ID);
      const db = getDb();
      await pruneOldLogs();
      const [rows, types, actors] = await Promise.all([
        db.select().from(activityLogs).where(and(org, actor ? eq(activityLogs.actorId, actor) : undefined,
          action ? eq(activityLogs.action, action) : undefined,
          search ? ilike(activityLogs.reference, `%${search}%`) : undefined,
          from ? gte(activityLogs.createdAt, from + "T00:00:00+08:00") : undefined,
          to ? lt(activityLogs.createdAt, sql`${to + "T00:00:00+08:00"}::timestamptz + interval '24 hours'`) : undefined))
          .orderBy(desc(activityLogs.createdAt), desc(activityLogs.id)).limit(LOG_PAGE_SIZE + 1).offset(page * LOG_PAGE_SIZE),
        db.selectDistinct({ action: activityLogs.action }).from(activityLogs).where(org).orderBy(activityLogs.action),
        db.selectDistinctOn([activityLogs.actorId], { id: activityLogs.actorId, name: activityLogs.actorName }).from(activityLogs)
          .where(org).orderBy(activityLogs.actorId, desc(activityLogs.createdAt)),
      ]);
      return Response.json({ rows: rows.slice(0, LOG_PAGE_SIZE), more: rows.length > LOG_PAGE_SIZE, types, actors });
    }
    return Response.json(await getSnapshot(identity));
  } catch (error) {
    return Response.json({ error: message(error) }, { status: error instanceof AppAccessError ? 403 : 500 });
  }
}

export async function POST(request: Request) {
  try {
    const payload = asRecord(await request.json());
    const action = text(payload.action);
    const data = asRecord(payload.data);
    const identity = await currentIdentity();
    const member = await ensureMember(identity);

    if (action === "invoicePaymentHistory") {
      const invoice = await ownInvoice(required(data.invoiceId, "Invoice"));
      const rows = await getDb().select().from(payments).where(eq(payments.invoiceId, invoice.id))
        .orderBy(desc(payments.paymentDate), desc(payments.createdAt));
      return Response.json({ payments: rows });
    }
    let savedId: string | undefined;
    await withWriteTransaction(async () => {
      let event = "";
      let reference = "";
      let amount: number | null = null;
      const editing = Boolean(asId(data.id));
      const log = (action: string, reference: string, amount: number | null) =>
        getDb().insert(activityLogs).values({ id: newId(), organizationId: ORGANIZATION_ID,
          actorId: member.id, actorName: member.name, action, reference, amount });
      switch (action) {
        case "redeemRewards": {
          const points = Number(data.points);
          const previous = Number(data.previousCredit);
          if (!Number.isSafeInteger(points) || points < 100 || points > 21474836 || points % 100 || !Number.isSafeInteger(previous)) {
            throw new AppAccessError("Enter points in blocks of 100.");
          }
          const result = await getDb().execute(sql`SELECT redeem_rewards(${required(data.invoiceId, "Invoice")}, ${ORGANIZATION_ID}, ${required(data.customerId, "Customer")}, ${points}::integer, ${previous}::integer) AS outcome`);
          if (result.rows[0]?.outcome !== "ok") throw new AppAccessError(String(result.rows[0]?.outcome));
          event = "Redeem points";
          reference = (await ownInvoice(String(data.invoiceId))).number;
          amount = points * 100;
          break;
        }
        case "saveCustomer":
          savedId = await saveCustomer(data);
          event = editing ? "Update customer" : "Create customer";
          reference = text(data.name);
          break;
        case "deleteCustomer":
          reference = await deleteCustomer(data);
          event = "Delete customer";
          break;
        case "saveItem":
          savedId = await saveItem(data);
          event = editing ? "Update item" : "Create item";
          reference = text(data.name);
          break;
        case "deleteItem":
          reference = await deleteItem(data);
          event = "Delete item";
          break;
        case "saveQuote": {
          const previous = editing ? await ownQuote(String(data.id)) : undefined;
          const row = await ownQuote(await saveQuote(data, member.id));
          event = previous && previous.status !== "approved" && row.status === "approved" ? "Approve quote" : editing ? "Update quote" : "Create quote";
          reference = row.number;
          amount = row.total;
          break;
        }
        case "deleteQuote":
          reference = await deleteQuote(data);
          event = "Delete quote";
          break;
        case "convertQuote": {
          const row = await ownInvoice(await convertQuote(data, member.id));
          reference = (await ownQuote(String(data.id))).number + " → " + row.number;
          event = "Convert quote";
          amount = row.total;
          break;
        }
        case "updateOrderProgress": {
          const id = required(data.id, "Invoice");
          const stage = required(data.stage, "Order progress");
          if (!orderStages.some(value => value === stage)) throw new AppAccessError("Choose a valid order stage.");
          const [row] = await getDb().update(invoices).set({ orderProgress: stage, updatedAt: new Date().toISOString() })
            .where(and(eq(invoices.id, id), eq(invoices.organizationId, ORGANIZATION_ID), eq(invoices.orderProgress, required(data.previous, "Previous stage")), sql`${invoices.status} <> 'void'`)).returning();
          if (!row) throw new AppAccessError("Order changed. Refresh and check its current stage.");
          event = "Update order progress";
          reference = row.number + " · " + stage;
          break;
        }
        case "archiveYear":
        case "reopenYear": {
          await requireAdmin(member);
          const year = Number(data.year);
          const currentYear = Number(new Intl.DateTimeFormat("en", { timeZone: "Asia/Manila", year: "numeric" }).format(new Date()));
          if (!Number.isInteger(year) || year < 1900 || year > currentYear) throw new AppAccessError("Choose a valid invoice year.");
          if (action === "archiveYear") {
            const added = await getDb().insert(archivedYears).values({ organizationId: ORGANIZATION_ID, year }).onConflictDoNothing().returning();
            if (!added.length) break;
          } else {
            const removed = await getDb().delete(archivedYears).where(and(eq(archivedYears.organizationId, ORGANIZATION_ID), eq(archivedYears.year, year))).returning();
            if (!removed.length) break;
          }
          event = action === "archiveYear" ? "Archive invoice year" : "Reopen invoice year";
          reference = String(year);
          break;
        }
        case "shareInvoice": {
          // Creates the secret customer link code once; later calls keep the same link.
          const [invoice] = await getDb().select().from(invoices)
            .where(and(eq(invoices.id, required(data.id, "Invoice")), eq(invoices.organizationId, ORGANIZATION_ID))).limit(1);
          if (!invoice) throw new AppAccessError("That invoice no longer exists.");
          if (!invoice.shareToken) {
            await getDb().update(invoices).set({ shareToken: newShareToken() }).where(eq(invoices.id, invoice.id));
          }
          savedId = invoice.id;
          break;
        }
        case "shareQuote": {
          // Creates the secret customer link code once; later calls keep the same link.
          const [quote] = await getDb().select().from(quotes)
            .where(and(eq(quotes.id, required(data.id, "Quote")), eq(quotes.organizationId, ORGANIZATION_ID))).limit(1);
          if (!quote) throw new AppAccessError("That quote no longer exists.");
          if (!quote.shareToken) {
            await getDb().update(quotes).set({ shareToken: newShareToken() }).where(eq(quotes.id, quote.id));
          }
          savedId = quote.id;
          break;
        }
        case "markInvoiceSent": {
          const updated = await getDb().update(invoices).set({ status: "sent", updatedAt: new Date().toISOString() })
            .where(and(eq(invoices.id, required(data.id, "Invoice")), eq(invoices.organizationId, ORGANIZATION_ID), eq(invoices.status, "draft")))
            .returning();
          if (!updated.length) throw new AppAccessError("Only draft invoices can be marked as sent.");
          await syncInvoiceStock(updated[0].id);
          reference = updated[0].number;
          event = "Mark invoice sent";
          break;
        }
        case "saveInvoice": {
          const id = await saveInvoice(data, member.id);
          if (!id) break;
          // An already committed create request was retried.
          const row = await ownInvoice(id);
          event = editing ? "Update invoice" : "Create invoice";
          reference = row.number;
          amount = row.total;
          if (!editing && row.paidAmount) await log("Add payment", row.number + " · Down payment", row.paidAmount);
          {
            const made = await createOrderExtras(data, row, member);
            if (made.length) await log("Create with invoice", row.number + " · " + made.join(", "), null);
          }
          break;
        }
        case "deleteInvoice":
          reference = await deleteInvoice(data);
          event = "Delete invoice";
          break;
        case "recordPayment":
          await recordPayment(data, member.id);
          event = "Add payment";
          reference = (await ownInvoice(String(data.invoiceId))).number;
          amount = toCents(data.amount);
          break;
        case "voidInvoice":
          await voidInvoice(data);
          event = "Void invoice";
          reference = (await ownInvoice(String(data.id))).number;
          break;
        case "changePassword":
          await changeOwnPassword(member.id, passwordValue(data.currentPassword), passwordValue(data.newPassword));
          event = "Change password";
          reference = member.name;
          break;
        case "saveExpense":
          await saveExpense(data, member);
          event = editing ? "Update expense" : "Add expense";
          reference = (await getDb().select({ name: expenseCategories.name }).from(expenseCategories).where(eq(expenseCategories.id, String(data.categoryId))))[0].name;
          amount = toCents(data.amount);
          break;
        case "deleteExpense":
          reference = await deleteExpense(data, member);
          event = "Delete expense";
          break;
        case "saveExpenseCategory":
          if (asId(data.id)) await requireAdmin(member);
          savedId = await saveExpenseCategory(data);
          event = editing ? "Update expense category" : "Create expense category";
          reference = text(data.name);
          break;
        case "deleteExpenseCategory":
          await requireAdmin(member);
          reference = await deleteExpenseCategory(data);
          event = "Delete expense category";
          break;
        case "saveInvoiceColumns":
          if (!validInvoiceColumns(data.columns)) throw new AppAccessError("Select one or more valid invoice columns.");
          await getDb().update(users).set({ invoiceColumns: data.columns }).where(eq(users.id, member.id));
          break;
        case "savePdfTemplate": {
          await requireAdmin(member);
          const kind = data.kind;
          const template = templateSchema.safeParse(data.template);
          if ((kind !== "Invoice" && kind !== "Quote") || !template.success)
            throw new AppAccessError("Invalid PDF template properties.");
          await getDb().update(organizations).set({
            pdfTemplates: sql`${organizations.pdfTemplates} || ${JSON.stringify({ [kind]: template.data })}::jsonb`,
            updatedAt: new Date().toISOString(),
          }).where(eq(organizations.id, ORGANIZATION_ID));
          event = "Update PDF template";
          reference = kind;
          break;
        }
        case "saveOrganization":
          await requireAdmin(member);
          await saveOrganization(data);
          event = "Update organization";
          reference = text(data.name);
          break;
        case "saveUser":
          await requireAdmin(member);
          await saveUser(data);
          event = editing ? "Update team member" : "Create team member";
          reference = text(data.name);
          break;
        default: throw new AppAccessError("That action is not available.");
      }
      if (event) await log(event, reference, amount);
      if (event) await pruneOldLogs();
      // Admins hear about new invoices, payments and voids made by someone else.
      const headline = ({ "Create invoice": "New invoice", "Convert quote": "New invoice from a quote", "Add payment": "Payment received", "Void invoice": "Invoice voided" } as Record<string, string>)[event];
      if (headline) {
        const number = event === "Convert quote" ? reference.split(" → ").pop() ?? "" : reference.split(" · ")[0];
        const [invoice] = await getDb().select({ number: invoices.number, total: invoices.total, paidAmount: invoices.paidAmount, customer: customers.name })
          .from(invoices).leftJoin(customers, eq(customers.id, invoices.customerId))
          .where(and(eq(invoices.organizationId, ORGANIZATION_ID), eq(invoices.number, number)));
        if (invoice) {
          const peso = (cents: number) => (cents / 100).toLocaleString("en-PH", { style: "currency", currency: "PHP" });
          const details = event === "Add payment" ? `${peso(amount ?? 0)} paid · ${peso(Math.max(0, invoice.total - invoice.paidAmount))} left`
            : event === "Void invoice" ? peso(invoice.total)
            : peso(invoice.total) + (invoice.paidAmount ? ` · ${peso(invoice.paidAmount)} down payment` : "");
          await notifyAdmins(member, { kind: event === "Add payment" ? "payment" : "invoice", title: `${headline}: ${invoice.number}`,
            body: [invoice.customer, details].filter(Boolean).join(" · "), view: "invoices", ref: invoice.number });
        }
      }
    });
    return Response.json({ snapshot: await getSnapshot(identity), savedId });
  } catch (error) {
    return Response.json({ error: message(error) }, { status: error instanceof AppAccessError || error instanceof SetupError ? 400 : 500 });
  }
}
