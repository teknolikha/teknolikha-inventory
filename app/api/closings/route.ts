import { and, eq, gt } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, withWriteTransaction } from "../../../db";
import { activityLogs, weeklyClosingLines, weeklyClosings } from "../../../db/schema";
import { isSaturday } from "../../../lib/cash";
import { AppAccessError, ensureMember, requireAdmin } from "../../../lib/invoice-data";
import { notifyPeople } from "../../../lib/notifications";
import { closingReport, defaultWeek } from "../../../lib/weekly-closing";

// Weekly closing (admins only): figures for one week, and recording what each branch handed over (Saturday, or earlier in the week).
const ORGANIZATION_ID = "teknolikha";
const peso = (cents: number) => (cents / 100).toLocaleString("en-PH", { style: "currency", currency: "PHP" });
const day = (value: string) => new Date(value + "T00:00:00Z").toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

async function currentAdmin() {
  const user = (await auth())?.user;
  if (!user?.id || !user.email) throw new AppAccessError("Please sign in to see the weekly closing.");
  const member = await ensureMember({ userId: user.id, email: user.email, displayName: user.name || user.email });
  await requireAdmin(member);
  return member;
}

function failure(error: unknown) {
  if (error instanceof AppAccessError) return Response.json({ error: error.message }, { status: 403 });
  console.error(error);
  if (/weekly_closings_week_unique/.test(String((error as { cause?: unknown })?.cause ?? error))) return Response.json({ error: "This week is already recorded for that branch. Reload the page." }, { status: 409 });
  return Response.json({ error: "The weekly closing is unavailable. Please try again." }, { status: 500 });
}

export async function GET(request: Request) {
  try {
    await currentAdmin();
    const week = new URL(request.url).searchParams.get("week") ?? "";
    return Response.json(await closingReport(isSaturday(week) ? week : await defaultWeek()));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const member = await currentAdmin();
    const body = await request.json();
    const weekEnd = String(body.weekEnd ?? "");
    if (!isSaturday(weekEnd)) throw new AppAccessError("Choose a week ending on Saturday.");
    await withWriteTransaction(async () => {
      const db = getDb();
      const report = await closingReport(weekEnd);
      const branch = report.branches.find(entry => entry.id === body.branchId);
      if (!branch) throw new AppAccessError("That branch was not found.");
      const later = await db.select({ id: weeklyClosings.id }).from(weeklyClosings).where(and(eq(weeklyClosings.organizationId, ORGANIZATION_ID),
        eq(weeklyClosings.branchId, branch.id), gt(weeklyClosings.weekEnd, weekEnd))).limit(1);
      // Later weeks start from this one's figures, so weeks are recorded and reopened in order.
      if (later.length) throw new AppAccessError("A later week is already recorded for " + branch.name + ". Reopen that one first.");
      const log = (action: string, amount: number) => db.insert(activityLogs).values({ id: crypto.randomUUID(), organizationId: ORGANIZATION_ID,
        actorId: member.id, actorName: member.name, action, reference: branch.name + " · week ending " + day(weekEnd), amount });

      if (body.action === "record") {
        if (!report.canRecord) throw new AppAccessError("The week ending " + day(weekEnd) + " has not started yet.");
        if (branch.closed) throw new AppAccessError("This week is already recorded for " + branch.name + ".");
        if (!branch.lines.length) throw new AppAccessError(branch.name + " has no staff to record.");
        const handed = (body.handedOver ?? {}) as Record<string, unknown>;
        const id = crypto.randomUUID();
        const rows = branch.lines.map(line => {
          const value = handed[line.userId];
          const amount = value === undefined || value === "" ? NaN : Math.round(Number(value) * 100);
          if (!Number.isFinite(amount) || amount < 0 || amount > 2_000_000_000) throw new AppAccessError("Enter the cash handed over by " + line.name + " (0 if none).");
          return { closingId: id, userId: line.userId, userName: line.name, opening: line.opening, cashReceived: line.cashReceived,
            otherReceived: line.otherReceived, expenses: line.expenses, handedOver: amount };
        });
        await db.insert(weeklyClosings).values({ id, organizationId: ORGANIZATION_ID, branchId: branch.id, weekEnd, note: String(body.note ?? "").trim().slice(0, 1000), closedBy: member.name });
        await db.insert(weeklyClosingLines).values(rows);
        await log("Record weekly closing", rows.reduce((total, row) => total + row.handedOver, 0));
        // Staff see their own cash on hand go down, so tell them why.
        for (const row of rows) if (row.handedOver > 0) await notifyPeople([row.userId], member, { kind: "reminder", view: "dashboard",
          title: "Cash received from you: " + peso(row.handedOver), body: "Weekly closing · week ending " + day(weekEnd) });
      } else if (body.action === "reopen") {
        if (!branch.closed) throw new AppAccessError("This week is not recorded yet.");
        await db.delete(weeklyClosings).where(eq(weeklyClosings.id, branch.closed.id));
        await log("Reopen weekly closing", branch.lines.reduce((total, line) => total + (line.handedOver ?? 0), 0));
      } else {
        throw new AppAccessError("Unknown weekly closing action.");
      }
    });
    return Response.json(await closingReport(weekEnd));
  } catch (error) {
    return failure(error);
  }
}
