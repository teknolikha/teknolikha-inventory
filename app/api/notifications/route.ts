import { and, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, withWriteTransaction } from "../../../db";
import { sendClosingReminder, sendMorningReminders } from "../../../lib/reminders";
import { notifications } from "../../../db/schema";
import { AppAccessError, ensureMember } from "../../../lib/invoice-data";

// The signed-in person's bell: latest notifications and how many are unread.
const SHOWN = 30;
const KEEP_DAYS = 90;

async function currentMember() {
  const user = (await auth())?.user;
  if (!user?.id || !user.email) throw new AppAccessError("Please sign in.");
  return ensureMember({ userId: user.id, email: user.email, displayName: user.name || user.email });
}

async function list(memberId: string) {
  const db = getDb();
  const mine = eq(notifications.recipientId, memberId);
  const [rows, [{ unread }]] = await Promise.all([
    db.select().from(notifications).where(mine).orderBy(desc(notifications.createdAt)).limit(SHOWN),
    db.select({ unread: sql<number>`count(*)::int` }).from(notifications).where(and(mine, isNull(notifications.readAt))),
  ]);
  return Response.json({ notifications: rows, unread });
}

function failure(error: unknown) {
  if (error instanceof AppAccessError) return Response.json({ error: error.message }, { status: 403 });
  console.error(error);
  return Response.json({ error: "Notifications are unavailable right now." }, { status: 500 });
}

export async function GET() {
  try {
    const member = await currentMember();
    // The first check of the day after 7 AM sends the pickup reminders; a problem there never hides the bell.
    try { await withWriteTransaction(() => sendMorningReminders()); } catch (error) { console.error("Pickup reminders failed", error); }
    try { await withWriteTransaction(() => sendClosingReminder()); } catch (error) { console.error("Closing reminder failed", error); }
    return await list(member.id);
  } catch (error) {
    return failure(error);
  }
}

// { action: "read", ids: [...] } or { action: "readAll" }.
export async function POST(request: Request) {
  try {
    const member = await currentMember();
    const body = await request.json();
    const db = getDb();
    const mine = and(eq(notifications.recipientId, member.id), isNull(notifications.readAt));
    if (body.action === "readAll") {
      await db.update(notifications).set({ readAt: sql`now()` }).where(mine);
    } else if (body.action === "read" && Array.isArray(body.ids)) {
      const ids = body.ids.map(String).slice(0, 100);
      if (ids.length) await db.update(notifications).set({ readAt: sql`now()` }).where(and(mine, inArray(notifications.id, ids)));
    } else {
      throw new AppAccessError("Unknown notification action.");
    }
    // Old notifications are cleared so the table stays small.
    await db.delete(notifications).where(and(eq(notifications.recipientId, member.id), lt(notifications.createdAt, sql`now() - make_interval(days => ${KEEP_DAYS})`)));
    return await list(member.id);
  } catch (error) {
    return failure(error);
  }
}
