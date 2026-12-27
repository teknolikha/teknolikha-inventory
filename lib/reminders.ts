import { and, eq, sql } from "drizzle-orm";
import { getDb } from "../db";
import { dailyRuns, notifications, users } from "../db/schema";
import { isSaturday } from "./cash";
import { openBranches } from "./weekly-closing";

// Morning pickup reminders for Production Board cards. There is no timer on the server, so the first
// bell check of the day at or after 7:00 AM (Manila) sends them; daily_runs makes sure that happens once.
// Each person gets one summary of their cards due today or late; cards nobody is assigned to go to the admins.

const ORGANIZATION_ID = "teknolikha";
const SEND_FROM_HOUR = 7;

const manila = (date: Date) => ({
  day: date.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }),
  hour: Number(date.toLocaleString("en-US", { timeZone: "Asia/Manila", hour: "numeric", hourCycle: "h23" })),
});
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const shortDay = (day: string) => new Date(day + "T00:00:00Z").toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "UTC" });

type DueCard = { id: string; assignedTo: string | null; customer: string; pickup: string };

// Call inside a write transaction.
export async function sendMorningReminders(now = new Date()) {
  const { day, hour } = manila(now);
  if (hour < SEND_FROM_HOUR) return;
  const db = getDb();
  const claimed = await db.insert(dailyRuns).values({ organizationId: ORGANIZATION_ID, name: "pickup-reminders", day })
    .onConflictDoNothing().returning();
  if (!claimed.length) return;

  // A card's pickup date comes from its invoice, else its job order. Done (Picked up) cards are skipped;
  // a linked invoice's order progress is the card's real column, as on the board.
  const result = await db.execute(sql`
    SELECT c.id, c.assigned_to AS "assignedTo", cu.name AS customer,
      COALESCE(NULLIF(i.pickup_date, ''), NULLIF(j.pickup_date, '')) AS pickup
    FROM production_cards c
    JOIN customers cu ON cu.id = c.customer_id
    LEFT JOIN invoices i ON i.id = c.invoice_id AND i.status <> 'void'
    LEFT JOIN job_orders j ON j.id = c.job_order_id
    WHERE c.organization_id = ${ORGANIZATION_ID}
      AND (CASE WHEN i.order_progress IN ('Queued', 'Ready', 'In production', 'Ready for pickup', 'Picked up') THEN i.order_progress ELSE c.stage END) <> 'Picked up'
      AND COALESCE(NULLIF(i.pickup_date, ''), NULLIF(j.pickup_date, '')) <= ${day}`);
  const due = (result.rows as DueCard[]).filter(card => /^\d{4}-\d{2}-\d{2}$/.test(card.pickup));
  if (!due.length) return;

  const team = await db.select({ id: users.id, role: users.role }).from(users).where(eq(users.status, "active"));
  const active = new Set(team.map(person => person.id));
  const admins = team.filter(person => person.role === "admin").map(person => person.id);
  const byPerson = new Map<string, DueCard[]>();
  for (const card of due) {
    const people = card.assignedTo && active.has(card.assignedTo) ? [card.assignedTo] : admins;
    for (const id of people) byPerson.set(id, [...(byPerson.get(id) ?? []), card]);
  }

  const rows = [...byPerson].map(([recipientId, cards]) => {
    cards.sort((a, b) => a.pickup.localeCompare(b.pickup));
    const late = cards.filter(card => card.pickup < day).length;
    const today = cards.length - late;
    const title = [today && `${today} ${today === 1 ? "pickup" : "pickups"} due today`, late && `${late} late`].filter(Boolean).join(", ");
    const body = cards.slice(0, 6).map(card => {
      const behind = daysBetween(card.pickup, day);
      return `${card.customer} (${behind <= 0 ? "today" : behind === 1 ? "1 day late" : `${behind} days late · ${shortDay(card.pickup)}`})`;
    }).join(" · ") + (cards.length > 6 ? ` · and ${cards.length - 6} more` : "");
    return {
      id: crypto.randomUUID(), organizationId: ORGANIZATION_ID, recipientId, actorName: "Reminder", kind: "reminder",
      title: (today ? title : title.replace(/^(\d+) late$/, (_, n) => `${n} late ${n === "1" ? "pickup" : "pickups"}`)).slice(0, 200),
      body: body.slice(0, 500), view: "production", ref: cards.length === 1 ? cards[0].id : null,
    };
  });
  if (rows.length) await db.insert(notifications).values(rows);
}

// Saturday, from 3:00 PM (Manila): tells the admins which branches still need their weekly closing. Once per Saturday.
// Call inside a write transaction.
const CLOSING_FROM_HOUR = 15;
export async function sendClosingReminder(now = new Date()) {
  const { day, hour } = manila(now);
  if (!isSaturday(day) || hour < CLOSING_FROM_HOUR) return;
  const db = getDb();
  const claimed = await db.insert(dailyRuns).values({ organizationId: ORGANIZATION_ID, name: "weekly-closing", day }).onConflictDoNothing().returning();
  if (!claimed.length) return;
  const open = await openBranches();
  if (!open.length) return;
  const admins = await db.select({ id: users.id }).from(users).where(and(eq(users.role, "admin"), eq(users.status, "active")));
  if (admins.length) await db.insert(notifications).values(admins.map(admin => ({
    id: crypto.randomUUID(), organizationId: ORGANIZATION_ID, recipientId: admin.id, actorName: "Reminder", kind: "reminder",
    title: "Weekly closing is due today", body: "Record the cash handed over by " + open.join(" and "), view: "closing", ref: null,
  })));
}

// Low-stock alert for every active admin when an inventory item drops to its alert level or runs out.
// Only the moment it crosses is announced, so moving stock that is already low does not repeat it.
export async function alertLowStock(item: { name: string; unit: string; quantity: number; lowStock: number }, before: number, actorName: string) {
  const low = (quantity: number) => quantity <= 0 || quantity <= item.lowStock;
  if (!low(item.quantity) || low(before)) return;
  const db = getDb();
  const admins = await db.select({ id: users.id }).from(users).where(and(eq(users.role, "admin"), eq(users.status, "active")));
  if (!admins.length) return;
  const out = item.quantity <= 0;
  const amount = `${Number(item.quantity.toFixed(2))} ${item.unit}`.trim();
  await db.insert(notifications).values(admins.map(admin => ({
    id: crypto.randomUUID(), organizationId: ORGANIZATION_ID, recipientId: admin.id, actorName, kind: "stock",
    title: (out ? `Out of stock: ${item.name}` : `Low stock: ${item.name}`).slice(0, 200),
    body: (out ? `None left · alert at ${item.lowStock} ${item.unit}` : `${amount} left · alert at ${item.lowStock} ${item.unit}`) + ` · updated by ${actorName}`,
    view: "inventory", ref: null,
  })));
}
