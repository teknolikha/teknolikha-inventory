import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, withWriteTransaction } from "../../../db";
import { activityLogs, expenseCategories, expenses, payrollAdvances, payrollStaff, payslips, users } from "../../../db/schema";
import { manilaDay } from "../../../lib/cash";
import { AppAccessError, ensureMember, requireAdmin, type AppMember } from "../../../lib/invoice-data";
import { notifyPeople } from "../../../lib/notifications";
import { advanceBalance, computePay, isPeriodStart, PAY_TYPES, payPeriod, periodDays, SCHEDULES, type PayrollData, type PayType, type Schedule } from "../../../lib/payroll";
import { philippineHolidays } from "../../../lib/ph-holidays";

// Payroll: admins set pay rates, give cash advances and pay salaries. Staff only ever receive their own payslips.
const ORGANIZATION_ID = "teknolikha";
const peso = (cents: number) => (cents / 100).toLocaleString("en-PH", { style: "currency", currency: "PHP" });
const shortDay = (value: string) => new Date(value + "T00:00:00Z").toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value + "T00:00:00Z").toISOString().startsWith(value);

async function currentMember() {
  const user = (await auth())?.user;
  if (!user?.id || !user.email) throw new AppAccessError("Please sign in to open payroll.");
  return ensureMember({ userId: user.id, email: user.email, displayName: user.name || user.email });
}

function failure(error: unknown) {
  if (error instanceof AppAccessError) return Response.json({ error: error.message }, { status: 403 });
  const detail = String((error as { cause?: unknown })?.cause ?? error);
  if (/payslips_period_unique/.test(detail)) return Response.json({ error: "This person is already paid for that period. Reload the page." }, { status: 409 });
  if (/payroll_staff_user_unique/.test(detail)) return Response.json({ error: "That app account is already linked to another person in payroll." }, { status: 409 });
  console.error(error);
  return Response.json({ error: "Payroll is unavailable. Please try again." }, { status: 500 });
}

// Real public holidays only: tentative dates are guesses until they are announced.
const publicHolidays = async () => (await philippineHolidays()).filter(day => !day.observance && !/tentative/i.test(day.name)).map(({ date, name }) => ({ date, name }));

async function payrollData(member: AppMember): Promise<PayrollData> {
  const db = getDb();
  const admin = member.role === "admin";
  const [holidays, staff, accounts] = await Promise.all([
    publicHolidays(),
    db.select().from(payrollStaff).where(and(eq(payrollStaff.organizationId, ORGANIZATION_ID), admin ? undefined : eq(payrollStaff.userId, member.id))).orderBy(asc(payrollStaff.name)),
    admin ? db.select({ id: users.id, name: users.name }).from(users).where(eq(users.status, "active")).orderBy(asc(users.name)) : [],
  ]);
  const ids = staff.map(person => person.id);
  const [advances, slips] = ids.length ? await Promise.all([
    db.select().from(payrollAdvances).where(inArray(payrollAdvances.staffId, ids)).orderBy(desc(payrollAdvances.day), desc(payrollAdvances.createdAt)),
    db.select().from(payslips).where(inArray(payslips.staffId, ids)).orderBy(desc(payslips.periodStart), asc(payslips.staffName)),
  ]) : [[], []];
  return { today: manilaDay(), admin, holidays, staff, advances, payslips: slips, accounts };
}

export async function GET() {
  try {
    return Response.json(await payrollData(await currentMember()));
  } catch (error) {
    return failure(error);
  }
}

// Pesos typed in the form to centavos. Empty counts as zero.
function amountOf(value: unknown, label: string) {
  const cents = value === undefined || value === null || value === "" ? 0 : Math.round(Number(value) * 100);
  if (!Number.isFinite(cents) || cents < 0 || cents > 1_000_000_000) throw new AppAccessError("Enter a valid amount for " + label + ".");
  return cents;
}

function pastDay(value: unknown, label: string) {
  const day = String(value ?? "");
  if (!isDay(day)) throw new AppAccessError("Choose the " + label + ".");
  if (day > manilaDay()) throw new AppAccessError("The " + label + " cannot be in the future.");
  return day;
}

async function person(id: unknown) {
  // Locked so two payments or advances for one person cannot use the same balance.
  const [row] = await getDb().select().from(payrollStaff).where(and(eq(payrollStaff.id, String(id ?? "")), eq(payrollStaff.organizationId, ORGANIZATION_ID))).for("update").limit(1);
  if (!row) throw new AppAccessError("That person was not found in payroll.");
  return row;
}

async function balanceOf(staffId: string) {
  const db = getDb();
  const advances = await db.select().from(payrollAdvances).where(eq(payrollAdvances.staffId, staffId));
  const slips = await db.select().from(payslips).where(eq(payslips.staffId, staffId));
  return { balance: advanceBalance(staffId, advances, slips), used: advances.length + slips.length > 0 };
}

async function salaryCategory() {
  const db = getDb();
  const [found] = await db.select({ id: expenseCategories.id }).from(expenseCategories)
    .where(and(eq(expenseCategories.organizationId, ORGANIZATION_ID), sql`lower(trim(${expenseCategories.name})) = 'salary'`)).limit(1);
  if (found) return found.id;
  const id = crypto.randomUUID();
  await db.insert(expenseCategories).values({ id, organizationId: ORGANIZATION_ID, name: "Salary" });
  return id;
}

export async function POST(request: Request) {
  try {
    const member = await currentMember();
    await requireAdmin(member);
    const body = await request.json() as Record<string, unknown>;
    const holidays = body.action === "pay" ? await publicHolidays() : [];
    await withWriteTransaction(async () => {
      const db = getDb();
      const log = (action: string, reference: string, amount: number | null = null) => db.insert(activityLogs).values({ id: crypto.randomUUID(),
        organizationId: ORGANIZATION_ID, actorId: member.id, actorName: member.name, action, reference, amount });

      if (body.action === "saveStaff") {
        const name = String(body.name ?? "").trim().slice(0, 120);
        if (!name) throw new AppAccessError("Enter the person's name.");
        const payType = String(body.payType ?? "") as PayType;
        if (!Object.hasOwn(PAY_TYPES, payType)) throw new AppAccessError("Choose how this person is paid.");
        const schedule = String(body.schedule ?? "") as Schedule;
        if (!Object.hasOwn(SCHEDULES, schedule)) throw new AppAccessError("Choose when this person is paid.");
        if (schedule === "oncall" && payType === "fixed") throw new AppAccessError("Someone who only works sometimes is paid per day or an amount you type.");
        const position = String(body.position ?? "").trim().slice(0, 80);
        const rate = payType === "varies" ? 0 : amountOf(body.rate, "the pay rate");
        if (payType !== "varies" && !rate) throw new AppAccessError("Enter a pay rate greater than zero.");
        const userId = String(body.userId ?? "") || null;
        if (userId && !(await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1)).length) throw new AppAccessError("That app account was not found.");
        const values = { name, position, schedule, payType, rate, userId, active: body.active !== false, updatedAt: new Date().toISOString() };
        if (body.id) await db.update(payrollStaff).set(values).where(eq(payrollStaff.id, (await person(body.id)).id));
        else await db.insert(payrollStaff).values({ id: crypto.randomUUID(), organizationId: ORGANIZATION_ID, ...values });
        await log(body.id ? "Edit payroll staff" : "Add payroll staff", name);
      } else if (body.action === "deleteStaff") {
        const staff = await person(body.id);
        if ((await balanceOf(staff.id)).used) throw new AppAccessError(staff.name + " has payslips or cash advances. Turn off “Still working here” instead.");
        await db.delete(payrollStaff).where(eq(payrollStaff.id, staff.id));
        await log("Delete payroll staff", staff.name);
      } else if (body.action === "advance") {
        const staff = await person(body.staffId);
        const amount = amountOf(body.amount, "the cash advance");
        if (!amount) throw new AppAccessError("Enter a cash advance greater than zero.");
        await db.insert(payrollAdvances).values({ id: crypto.randomUUID(), staffId: staff.id, day: pastDay(body.day, "date given"), amount,
          note: String(body.note ?? "").trim().slice(0, 500), createdBy: member.name });
        await log("Give cash advance", staff.name, amount);
        if (staff.userId) await notifyPeople([staff.userId], member, { kind: "reminder", view: "payroll", title: "Cash advance recorded: " + peso(amount), body: "It will be deducted from your salary." });
      } else if (body.action === "deleteAdvance") {
        const [found] = await db.select().from(payrollAdvances).where(eq(payrollAdvances.id, String(body.id ?? ""))).limit(1);
        if (!found) throw new AppAccessError("That cash advance was not found.");
        const staff = await person(found.staffId);
        if ((await balanceOf(staff.id)).balance < found.amount) throw new AppAccessError("This cash advance was already deducted on a payslip. Undo that payment first.");
        await db.delete(payrollAdvances).where(eq(payrollAdvances.id, found.id));
        await log("Delete cash advance", staff.name, found.amount);
      } else if (body.action === "pay") {
        const staff = await person(body.staffId);
        const paidOn = pastDay(body.paidOn, "date paid");
        let period: { start: string; end: string; payday: string };
        if (staff.schedule === "oncall") {
          period = { start: pastDay(body.periodStart, "first day worked"), end: pastDay(body.periodEnd, "last day worked"), payday: paidOn };
          if (period.end < period.start) throw new AppAccessError("The last day worked is before the first day worked.");
          if (periodDays(period) > 31) throw new AppAccessError("Pay up to 31 days at a time.");
        } else {
          const start = String(body.periodStart ?? "");
          if (!isPeriodStart(start, staff.schedule)) throw new AppAccessError("Choose a pay period.");
          if (start > manilaDay()) throw new AppAccessError("That pay period has not started yet.");
          period = payPeriod(start, holidays, staff.schedule);
        }
        // Covers a change of schedule too: the same days are never paid twice.
        const [paid] = await db.select().from(payslips).where(and(eq(payslips.staffId, staff.id), lte(payslips.periodStart, period.end), gte(payslips.periodEnd, period.start))).limit(1);
        if (paid) throw new AppAccessError(staff.name + " is already paid for " + shortDay(paid.periodStart) + " to " + shortDay(paid.periodEnd) + ".");
        const days = staff.payType === "daily" ? Number(body.days) : 0;
        const daysInPeriod = periodDays(period);
        if (staff.payType === "daily" && (body.days === "" || !Number.isFinite(days) || days < 0 || days > daysInPeriod || !Number.isInteger(days * 2))) {
          throw new AppAccessError(`Enter the days worked, from 0 to ${daysInPeriod}. Use .5 for a half day.`);
        }
        const entry = { days, amount: amountOf(body.amount, "the salary"), overtime: amountOf(body.overtime, "overtime"), bonus: amountOf(body.bonus, "the bonus"),
          deductions: amountOf(body.deductions, "deductions"), advance: amountOf(body.advance, "the cash advance") };
        const { basic, earned, net } = computePay(staff, entry);
        const { balance } = await balanceOf(staff.id);
        if (entry.advance > balance) throw new AppAccessError(staff.name + " only has " + peso(balance) + " of cash advance left to deduct.");
        if (earned <= 0) throw new AppAccessError("The salary must be greater than zero.");
        if (net < 0) throw new AppAccessError("The cash advance deducted is more than the salary. Deduct less now and the rest next payday.");
        // The whole salary is the expense; an advance is part of it that was given earlier. An admin's expense never
        // touches staff cash on hand.
        const expenseId = crypto.randomUUID();
        const covers = shortDay(period.start) + " to " + shortDay(period.end);
        await db.insert(expenses).values({ id: expenseId, organizationId: ORGANIZATION_ID, categoryId: await salaryCategory(), expenseDate: paidOn, amount: earned,
          payee: staff.name, paymentMethod: "Cash", notes: "Payroll · " + covers + (entry.advance ? " · includes " + peso(entry.advance) + " cash advance" : ""), createdBy: member.id });
        await db.insert(payslips).values({ id: crypto.randomUUID(), staffId: staff.id, staffName: staff.name, position: staff.position, schedule: staff.schedule, periodStart: period.start, periodEnd: period.end, payday: period.payday,
          paidOn, payType: staff.payType, rate: staff.rate, days, basic, overtime: entry.overtime, bonus: entry.bonus, deductions: entry.deductions, advance: entry.advance, net,
          note: String(body.note ?? "").trim().slice(0, 500), expenseId, createdBy: member.name });
        await log("Pay salary", staff.name + " · " + covers, net);
        if (staff.userId) await notifyPeople([staff.userId], member, { kind: "reminder", view: "payroll", title: "Salary paid: " + peso(net), body: covers });
      } else if (body.action === "undoPay") {
        const [slip] = await db.select().from(payslips).where(eq(payslips.id, String(body.id ?? ""))).limit(1);
        if (!slip) throw new AppAccessError("That payslip was not found.");
        await person(slip.staffId);
        await db.delete(payslips).where(eq(payslips.id, slip.id));
        if (slip.expenseId) await db.delete(expenses).where(eq(expenses.id, slip.expenseId));
        await log("Undo salary payment", slip.staffName + " · " + shortDay(slip.periodStart) + " to " + shortDay(slip.periodEnd), slip.net);
      } else {
        throw new AppAccessError("Unknown payroll action.");
      }
    });
    return Response.json(await payrollData(member));
  } catch (error) {
    return failure(error);
  }
}
