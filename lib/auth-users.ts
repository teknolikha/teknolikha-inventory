import { timingSafeEqual } from "node:crypto";
import { compare, hash } from "bcryptjs";
import { and, count, eq } from "drizzle-orm";
import { getDb } from "../db";
import { expenseCategories, organizations, users } from "../db/schema";

const ORGANIZATION_ID = "teknolikha";
const DEFAULT_EXPENSE_CATEGORIES = [
  "Electricity",
  "Salary",
  "Supplies",
  "Transportation",
  "Other",
];

export type CredentialsUser = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "staff";
};

export type InitialAdminInput = {
  name: string;
  email: string;
  password: string;
  setupToken: string;
};

export class SetupError extends Error {}

function normalizeEmail(value: string) {
  const email = value.trim().toLowerCase();
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new SetupError("Enter a valid email address.");
  }
  return email;
}

function normalizeName(value: string) {
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 120) {
    throw new SetupError("Enter a name between 2 and 120 characters.");
  }
  return name;
}

function matchesSetupToken(submittedToken: string) {
  const expectedToken = process.env.SETUP_TOKEN;
  if (!expectedToken || !submittedToken) {
    return false;
  }

  const expected = Buffer.from(expectedToken);
  const submitted = Buffer.from(submittedToken);
  if (expected.length !== submitted.length) {
    timingSafeEqual(expected, expected);
    return false;
  }

  return timingSafeEqual(expected, submitted);
}

export async function hashPassword(password: string): Promise<string> {
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    throw new SetupError("Use a password between 8 and 128 characters.");
  }

  return hash(password, 12);
}

export async function changeOwnPassword(userId: string, current: string, replacement: string) {
  const db = getDb();
  const [account] = await db.select({ hash: users.passwordHash }).from(users)
    .where(and(eq(users.id, userId), eq(users.status, "active"))).limit(1);
  if (!account || !current || !(await compare(current, account.hash))) {
    throw new SetupError("Your current password is incorrect.");
  }
  if (Buffer.byteLength(replacement, "utf8") > 72) {
    throw new SetupError("The new password must fit within 72 UTF-8 bytes.");
  }
  const passwordHash = await hashPassword(replacement);
  const changed = await db.update(users).set({ passwordHash, updatedAt: new Date().toISOString() })
    .where(and(eq(users.id, userId), eq(users.status, "active"), eq(users.passwordHash, account.hash)))
    .returning({ id: users.id });
  if (!changed.length) throw new SetupError("Your account changed. Sign in again and retry.");
}

export async function getCredentialsUser(
  email: string,
  password: string,
): Promise<CredentialsUser | null> {
  if (!email || !password) {
    return null;
  }

  let normalizedEmail: string;
  try {
    normalizedEmail = normalizeEmail(email);
  } catch {
    return null;
  }

  const db = getDb();
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      status: users.status,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (!user || user.status !== "active") {
    return null;
  }

  const passwordMatches = await compare(password, user.passwordHash);
  if (!passwordMatches) {
    return null;
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role === "admin" ? "admin" : "staff",
  };
}

export async function hasUsers() {
  const db = getDb();
  const [result] = await db.select({ total: count() }).from(users);
  return Number(result?.total ?? 0) > 0;
}

export async function bootstrapInitialAdmin(
  input: InitialAdminInput,
): Promise<CredentialsUser> {
  if (!matchesSetupToken(input.setupToken)) {
    throw new SetupError("The setup token is invalid.");
  }

  const name = normalizeName(input.name);
  const email = normalizeEmail(input.email);
  const passwordHash = await hashPassword(input.password);
  const db = getDb();
  const [existingUser] = await db.select({ id: users.id }).from(users).limit(1);

  if (existingUser) {
    throw new SetupError("Initial setup is already complete. Please sign in.");
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  await db
    .insert(organizations)
    .values({ id: ORGANIZATION_ID, name: "Teknolikha", updatedAt: now })
    .onConflictDoNothing();
  await db.insert(users).values({
    id,
    email,
    name,
    passwordHash,
    role: "admin",
    status: "active",
    updatedAt: now,
  });
  await db
    .insert(expenseCategories)
    .values(
      DEFAULT_EXPENSE_CATEGORIES.map((categoryName) => ({
        id: crypto.randomUUID(),
        organizationId: ORGANIZATION_ID,
        name: categoryName,
        updatedAt: now,
      })),
    )
    .onConflictDoNothing();

  return { id, name, email, role: "admin" };
}
