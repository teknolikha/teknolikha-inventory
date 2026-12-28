import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../db";
import { liveVersion } from "./live-version";
import {
  archivedYears,
  branches,
  customers,
  expenseCategories,
  expenses,
  invoiceItems,
  weeklyClosingLines,
  invoices,
  items,
  organizations,
  payments,
  quoteItems,
  quotes,
  users,
} from "../db/schema";

const ORGANIZATION_ID = "teknolikha";

export type AppIdentity = {
  userId: string;
  displayName: string;
  email: string;
};

export type AppMember = Omit<
  typeof users.$inferSelect,
  "passwordHash"
>;

const publicUserColumns = {
  id: users.id,
  email: users.email,
  name: users.name,
  role: users.role,
  status: users.status,
  branchId: users.branchId,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
};

export type AppSnapshot = {
  // Compared with /api/live to know when to load again.
  version: string;
  archivedYears: number[];
  member: AppMember;
  organization: typeof organizations.$inferSelect;
  customers: (typeof customers.$inferSelect)[];
  items: (typeof items.$inferSelect)[];
  quotes: (typeof quotes.$inferSelect)[];
  quoteItems: (typeof quoteItems.$inferSelect)[];
  invoices: (typeof invoices.$inferSelect)[];
  invoiceItems: (typeof invoiceItems.$inferSelect)[];
  payments: (typeof payments.$inferSelect)[];
  expenseCategories: (typeof expenseCategories.$inferSelect)[];
  expenses: (typeof expenses.$inferSelect)[];
  users: Omit<AppMember, "invoiceColumns">[];
  branches: { id: string; name: string }[];
  // Cash handed over in weekly closings, by staff member (staff get only their own).
  handedOver: Record<string, number>;
};

export class AppAccessError extends Error {}

export function isoDate() {
  return new Date().toISOString().slice(0, 10);
}

export function newId() {
  return crypto.randomUUID();
}

export function toCents(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.round(parsed * 100)) : 0;
}

export async function ensureMember(identity: AppIdentity): Promise<AppMember> {
  const db = getDb();
  const [member] = await db
    .select({ ...publicUserColumns, invoiceColumns: users.invoiceColumns })
    .from(users)
    .where(eq(users.id, identity.userId))
    .limit(1);

  if (!member || member.status !== "active") {
    throw new AppAccessError(
      "Your account is inactive or no longer has access. Ask an administrator to help.",
    );
  }

  return member;
}

export async function getSnapshot(identity: AppIdentity): Promise<AppSnapshot> {
  const member = await ensureMember(identity);
  const db = getDb();
  // The version is read before the data, so a change made while loading is noticed at the next check.
  const [[organization], version] = await Promise.all([
    db.select().from(organizations).where(eq(organizations.id, ORGANIZATION_ID)).limit(1),
    liveVersion(),
  ]);

  if (!organization) {
    throw new Error("Teknolikha organization profile is unavailable.");
  }

  const [
    customerRows,
    itemRows,
    quoteRows,
    quoteItemRows,
    invoiceRows,
    invoiceItemRows,
    paymentRows,
    categoryRows,
    expenseRows,
    userRows,
    yearRows,
    branchRows,
    handedRows,
  ] = await Promise.all([
    db
      .select()
      .from(customers)
      .where(eq(customers.organizationId, ORGANIZATION_ID))
      .orderBy(desc(customers.updatedAt)),
    db
      .select()
      .from(items)
      .where(eq(items.organizationId, ORGANIZATION_ID))
      .orderBy(desc(items.updatedAt)),
    db
      .select()
      .from(quotes)
      .where(eq(quotes.organizationId, ORGANIZATION_ID))
      .orderBy(desc(quotes.quoteDate), desc(quotes.createdAt)),
    db.select().from(quoteItems).orderBy(quoteItems.sortOrder),
    db
      .select()
      .from(invoices)
      .where(eq(invoices.organizationId, ORGANIZATION_ID))
      .orderBy(desc(invoices.invoiceDate), desc(invoices.createdAt)),
    db.select().from(invoiceItems).orderBy(invoiceItems.sortOrder),
    db
      .select()
      .from(payments)
      .where(member.role === "admin" ? undefined : eq(payments.createdBy, member.id))
      .orderBy(desc(payments.paymentDate), desc(payments.createdAt)),
    db
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.organizationId, ORGANIZATION_ID))
      .orderBy(expenseCategories.name),
    db
      .select()
      .from(expenses)
      .where(and(eq(expenses.organizationId, ORGANIZATION_ID), member.role === "admin" ? undefined : eq(expenses.createdBy, member.id)))
      .orderBy(desc(expenses.expenseDate), desc(expenses.createdAt)),
    member.role === "admin" ? db.select(publicUserColumns).from(users).orderBy(users.name) : [],
    db.select({ year: archivedYears.year }).from(archivedYears).where(eq(archivedYears.organizationId, ORGANIZATION_ID)).orderBy(desc(archivedYears.year)),
    db.select({ id: branches.id, name: branches.name }).from(branches).where(eq(branches.organizationId, ORGANIZATION_ID)).orderBy(branches.name),
    db.select({ userId: weeklyClosingLines.userId, amount: weeklyClosingLines.handedOver }).from(weeklyClosingLines)
      .where(member.role === "admin" ? undefined : eq(weeklyClosingLines.userId, member.id)),
  ]);

  return {
    version: version.data,
    archivedYears: yearRows.map(row => row.year),
    member,
    organization,
    customers: customerRows,
    items: itemRows,
    quotes: quoteRows,
    quoteItems: quoteItemRows,
    invoices: invoiceRows,
    invoiceItems: invoiceItemRows,
    payments: paymentRows,
    expenseCategories: categoryRows,
    expenses: expenseRows,
    users: userRows,
    branches: branchRows,
    handedOver: handedRows.reduce<Record<string, number>>((totals, row) => ({ ...totals, [row.userId]: (totals[row.userId] ?? 0) + row.amount }), {}),
  };
}

export async function requireAdmin(member: AppMember) {
  if (member.role !== "admin") {
    throw new AppAccessError("Only an administrator can change this setting.");
  }
}

export function assertOwnOrganization(organizationId: string) {
  if (organizationId !== ORGANIZATION_ID) {
    throw new AppAccessError("That record belongs to another organization.");
  }
}

export async function nextDocumentNumber(kind: "invoice" | "quote") {
  const db = getDb();
  const year = new Date().getFullYear();
  const [organization] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, ORGANIZATION_ID))
    .limit(1);
  const prefix =
    kind === "invoice"
      ? organization?.invoicePrefix || "TKI-INV"
      : organization?.quotePrefix || "TKI-QT";
  const rows =
    kind === "invoice"
      ? await db.select({ number: invoices.number }).from(invoices)
      : await db.select({ number: quotes.number }).from(quotes);
  const matching = rows
    .map((row) => row.number)
    .filter((number) => number.startsWith(`${prefix}-${year}-`));
  const max = matching.reduce((highest, number) => {
    const suffix = Number(number.split("-").at(-1));
    return Number.isFinite(suffix) ? Math.max(highest, suffix) : highest;
  }, 0);
  return `${prefix}-${year}-${String(max + 1).padStart(4, "0")}`;
}
