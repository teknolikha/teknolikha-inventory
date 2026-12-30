import { and, asc, desc, eq, gte, inArray, ne } from "drizzle-orm";
import { getDb } from "../db";
import { branches, expenses, payments, users, weeklyClosingLines, weeklyClosings } from "../db/schema";
import { addDays, handCash, latestSaturday, manilaDay, weekEndOf } from "./cash";

// Weekly cash closing per branch: what each staff member should be holding at the end of Saturday, and what they
// handed over. Uses the Dashboard's rule: cash payments they recorded minus all their expenses.
// The current week can be recorded before Saturday (holidays); cash that comes in after that carries into the next week.

const ORGANIZATION_ID = "teknolikha";

export type ClosingLine = { userId: string; name: string; opening: number; cashReceived: number; otherReceived: number; expenses: number; handedOver: number | null };
export type ClosingBranch = { id: string; name: string; closed: { id: string; note: string; closedBy: string; createdAt: string; latest: boolean } | null; skipped: boolean; lines: ClosingLine[] };
export type ClosingHistory = { id: string; branch: string; weekEnd: string; closedBy: string; expected: number; handedOver: number };
export type ClosingReport = { today: string; weekStart: string; weekEnd: string; due: boolean; branches: ClosingBranch[]; canRecord: boolean; withoutBranch: string[]; history: ClosingHistory[] };

export async function closingReport(weekEnd: string): Promise<ClosingReport> {
  const db = getDb();
  const today = manilaDay();
  const weekStart = addDays(weekEnd, -6);
  const [branchRows, staff, paymentRows, expenseRows, closings] = await Promise.all([
    db.select({ id: branches.id, name: branches.name }).from(branches).where(eq(branches.organizationId, ORGANIZATION_ID)).orderBy(asc(branches.name)),
    db.select({ id: users.id, name: users.name, status: users.status, branchId: users.branchId }).from(users).where(ne(users.role, "admin")).orderBy(asc(users.name)),
    db.select({ by: payments.createdBy, day: payments.paymentDate, amount: payments.amount, method: payments.method }).from(payments),
    db.select({ by: expenses.createdBy, day: expenses.expenseDate, amount: expenses.amount }).from(expenses).where(eq(expenses.organizationId, ORGANIZATION_ID)),
    db.select().from(weeklyClosings).where(eq(weeklyClosings.organizationId, ORGANIZATION_ID)).orderBy(desc(weeklyClosings.weekEnd)),
  ]);
  const saved = closings.length ? await db.select().from(weeklyClosingLines).where(inArray(weeklyClosingLines.closingId, closings.map(row => row.id))) : [];
  const weekOf = new Map(closings.map(row => [row.id, row.weekEnd]));
  const sum = <T extends { amount: number }>(rows: T[]) => rows.reduce((total, row) => total + row.amount, 0);

  // Everything before this week carries in, so a payment entered late for a closed week shows up in the next one.
  function lineFor(person: { id: string; name: string }): ClosingLine {
    const paid = paymentRows.filter(row => row.by === person.id);
    const spent = expenseRows.filter(row => row.by === person.id);
    const before = (row: { day: string }) => row.day.slice(0, 10) < weekStart;
    const during = (row: { day: string }) => row.day.slice(0, 10) >= weekStart && row.day.slice(0, 10) <= weekEnd;
    const handedBefore = saved.filter(row => row.userId === person.id && (weekOf.get(row.closingId) ?? "") < weekEnd).reduce((total, row) => total + row.handedOver, 0);
    return {
      userId: person.id, name: person.name, handedOver: null,
      opening: sum(paid.filter(row => before(row) && handCash(row))) - sum(spent.filter(before)) - handedBefore,
      cashReceived: sum(paid.filter(row => during(row) && handCash(row))),
      otherReceived: sum(paid.filter(row => during(row) && !handCash(row))),
      expenses: sum(spent.filter(during)),
    };
  }

  return {
    today, weekStart, weekEnd, due: weekEnd <= today, canRecord: weekEnd <= weekEndOf(today),
    withoutBranch: staff.filter(person => person.status === "active" && !branchRows.some(branch => branch.id === person.branchId)).map(person => person.name),
    branches: branchRows.map(branch => {
      const closing = closings.find(row => row.branchId === branch.id && row.weekEnd === weekEnd);
      // A recorded closing keeps the figures it was recorded with.
      const lines: ClosingLine[] = closing
        ? saved.filter(row => row.closingId === closing.id).sort((a, b) => a.userName.localeCompare(b.userName))
          .map(row => ({ userId: row.userId, name: row.userName, opening: row.opening, cashReceived: row.cashReceived, otherReceived: row.otherReceived, expenses: row.expenses, handedOver: row.handedOver }))
        : staff.filter(person => person.branchId === branch.id).map(person => ({ line: lineFor(person), active: person.status === "active" }))
          .filter(({ line, active }) => active || line.opening || line.cashReceived || line.otherReceived || line.expenses).map(({ line }) => line);
      return {
        ...branch, lines,
        // Not recorded, but a later week is: its cash was already counted there.
        skipped: !closing && closings.some(row => row.branchId === branch.id && row.weekEnd > weekEnd),
        closed: closing ? { id: closing.id, note: closing.note, closedBy: closing.closedBy, createdAt: closing.createdAt,
          latest: !closings.some(row => row.branchId === branch.id && row.weekEnd > closing.weekEnd) } : null,
      };
    }),
    history: closings.map(row => {
      const lines = saved.filter(line => line.closingId === row.id);
      return { id: row.id, weekEnd: row.weekEnd, closedBy: row.closedBy, branch: branchRows.find(branch => branch.id === row.branchId)?.name ?? "Branch",
        expected: lines.reduce((total, line) => total + line.opening + line.cashReceived - line.expenses, 0),
        handedOver: lines.reduce((total, line) => total + line.handedOver, 0) };
    }),
  };
}

// The week to open first: the latest Saturday while a branch still needs it, otherwise the current week.
export async function defaultWeek() {
  const today = manilaDay();
  return (await openBranches()).length ? latestSaturday(today) : weekEndOf(today);
}

// Branches with staff that have not been closed for the latest Saturday (or a later week, which includes it).
export async function openBranches() {
  const weekEnd = latestSaturday(manilaDay());
  const db = getDb();
  const [rows, closed] = await Promise.all([
    db.selectDistinct({ id: branches.id, name: branches.name }).from(branches)
      .innerJoin(users, and(eq(users.branchId, branches.id), ne(users.role, "admin"), eq(users.status, "active")))
      .where(eq(branches.organizationId, ORGANIZATION_ID)).orderBy(asc(branches.name)),
    db.select({ branchId: weeklyClosings.branchId }).from(weeklyClosings).where(and(eq(weeklyClosings.organizationId, ORGANIZATION_ID), gte(weeklyClosings.weekEnd, weekEnd))),
  ]);
  return rows.filter(row => !closed.some(entry => entry.branchId === row.id)).map(row => row.name);
}
