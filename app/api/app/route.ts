import { desc, eq, sql } from "drizzle-orm";
import { auth } from "@/auth";
import { changeOwnPassword, hashPassword, SetupError } from "@/lib/auth-users";
import { packDescription, pieceUnit } from "@/lib/document-lines";
import { getDb } from "../../../db";
import {
  customers,
  expenseCategories,
  expenses,
  invoiceItems,
  invoices,
  items,
  organizations,
  payments,
  quoteItems,
  quotes,
  users,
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
      const quantity = Math.max(0.01, Number(line.quantity) || 1);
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
    throw new AppAccessError("Please sign in to access Teknolikha Invoice Center.");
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
  await ownCustomer(id);
  await db.delete(customers).where(eq(customers.id, id));
}

async function saveItem(data: RecordInput) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = asId(data.id);
  const values = {
    name: required(data.name, "Item name"),
    description: text(data.description),
    sku: text(data.sku),
    unit: text(data.unit) || "pc",
    sellingPrice: toCents(data.sellingPrice),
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
  await ownItem(id);
  await db.delete(items).where(eq(items.id, id));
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
}

async function deleteQuote(data: RecordInput) {
  const id = required(data.id, "Quote");
  const db = getDb();
  const quote = await ownQuote(id);
  if (quote.convertedInvoiceId) throw new AppAccessError("Converted quotes are retained as a financial record.");
  await db.delete(quoteItems).where(eq(quoteItems.quoteId, id));
  await db.delete(quotes).where(eq(quotes.id, id));
}

async function convertQuote(data: RecordInput, memberId: string) {
  const db = getDb();
  const quote = await ownQuote(required(data.id, "Quote"));
  if (quote.status !== "approved") throw new AppAccessError("Mark the quote approved before converting it.");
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
    invoiceDate: today,
    dueDate,
    subject: quote.subject,
    terms: quote.terms,
    status: "draft",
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
}

async function saveInvoice(data: RecordInput, memberId: string) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = asId(data.id);
  const customerId = required(data.customerId, "Customer");
  await ownCustomer(customerId);
  const lines = parseLines(data.lines);
  const subtotal = total(lines);
  const documentDiscount = discount(data, subtotal);
  const requestedStatus = text(data.status);
  const status = ["draft", "sent", "partially_paid", "paid", "overdue", "void"].includes(requestedStatus)
    ? requestedStatus
    : "draft";
  const values = {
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
    await db.batch([
      db.update(invoices).set({ ...values, status: paymentStatus }).where(eq(invoices.id, id)),
      db.delete(invoiceItems).where(eq(invoiceItems.invoiceId, id)),
      db.insert(invoiceItems).values(lines.map((line) => ({ ...line, invoiceId: id }))),
    ]);
    return;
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
    ...values, id: invoiceId, organizationId: ORGANIZATION_ID,
    number: await nextDocumentNumber("invoice"), quoteId: text(data.quoteId) || null,
    createdBy: memberId, paidAmount: amount,
    status: amount ? (amount === documentDiscount.total ? "paid" : "partially_paid") : status,
  });
  const entries = db.insert(invoiceItems).values(lines.map((line) => ({ ...line, invoiceId })));
  if (amount) {
    await db.batch([create, entries, db.insert(payments).values({
      id: newId(), invoiceId, amount, createdBy: memberId,
      paymentDate: date(deposit.paymentDate || values.invoiceDate),
      method: text(deposit.method) || "Cash", reference: text(deposit.reference), notes: "Down payment",
    })]);
  } else {
    await db.batch([create, entries]);
  }
}

async function deleteInvoice(data: RecordInput) {
  const id = required(data.id, "Invoice");
  const db = getDb();
  const invoice = await ownInvoice(id);
  if (invoice.status !== "draft") {
    throw new AppAccessError("Only Draft invoices may be deleted. Void an issued invoice instead.");
  }
  await db.delete(invoiceItems).where(eq(invoiceItems.invoiceId, id));
  await db.delete(payments).where(eq(payments.invoiceId, id));
  await db.delete(invoices).where(eq(invoices.id, id));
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
  await ownExpense(id, member);
  await db.delete(expenses).where(eq(expenses.id, id));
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
  } else {
    await db.insert(expenseCategories).values({
      id: newId(),
      organizationId: ORGANIZATION_ID,
      name,
      updatedAt: now,
    });
  }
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
      updatedAt: new Date().toISOString(),
    })
    .where(eq(organizations.id, ORGANIZATION_ID));
}

async function saveUser(data: RecordInput) {
  const db = getDb();
  const now = new Date().toISOString();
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

export async function GET() {
  try {
    const identity = await currentIdentity();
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

    let savedId: string | undefined;
    switch (action) {
      case "invoicePaymentHistory": {
        const invoice = await ownInvoice(required(data.invoiceId, "Invoice"));
        const rows = await getDb().select().from(payments).where(eq(payments.invoiceId, invoice.id))
          .orderBy(desc(payments.paymentDate), desc(payments.createdAt));
        return Response.json({ payments: rows });
      }
      case "redeemRewards": {
        const points = Number(data.points);
        const previous = Number(data.previousCredit);
        if (!Number.isSafeInteger(points) || points < 100 || points > 21474836 || points % 100 || !Number.isSafeInteger(previous)) {
          throw new AppAccessError("Enter points in blocks of 100.");
        }
        const result = await getDb().execute(sql`SELECT redeem_rewards(${required(data.invoiceId, "Invoice")}, ${ORGANIZATION_ID}, ${required(data.customerId, "Customer")}, ${points}::integer, ${previous}::integer) AS outcome`);
        if (result.rows[0]?.outcome !== "ok") throw new AppAccessError(String(result.rows[0]?.outcome));
        break;
      }
      case "saveCustomer": savedId = await saveCustomer(data); break;
      case "deleteCustomer": await deleteCustomer(data); break;
      case "saveItem": savedId = await saveItem(data); break;
      case "deleteItem": await deleteItem(data); break;
      case "saveQuote": await saveQuote(data, member.id); break;
      case "deleteQuote": await deleteQuote(data); break;
      case "convertQuote": await convertQuote(data, member.id); break;
      case "saveInvoice": await saveInvoice(data, member.id); break;
      case "deleteInvoice": await deleteInvoice(data); break;
      case "recordPayment": await recordPayment(data, member.id); break;
      case "voidInvoice": await voidInvoice(data); break;
      case "changePassword":
        await changeOwnPassword(member.id, passwordValue(data.currentPassword), passwordValue(data.newPassword));
        break;
      case "saveExpense": await saveExpense(data, member); break;
      case "deleteExpense": await deleteExpense(data, member); break;
      case "saveExpenseCategory":
        if (asId(data.id)) await requireAdmin(member);
        await saveExpenseCategory(data);
        break;
      case "deleteExpenseCategory": await requireAdmin(member).then(() => deleteExpenseCategory(data)); break;
      case "saveOrganization": await requireAdmin(member).then(() => saveOrganization(data)); break;
      case "saveUser": await requireAdmin(member).then(() => saveUser(data)); break;
      default: throw new AppAccessError("That action is not available.");
    }

    return Response.json({ snapshot: await getSnapshot(identity), savedId });
  } catch (error) {
    return Response.json({ error: message(error) }, { status: error instanceof AppAccessError || error instanceof SetupError ? 400 : 500 });
  }
}
