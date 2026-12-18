import { and, desc, eq, sql } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, withWriteTransaction } from "../../../db";
import { inventoryItems, inventoryMovements } from "../../../db/schema";
import { AppAccessError, ensureMember, requireAdmin } from "../../../lib/invoice-data";
import { alertLowStock } from "../../../lib/reminders";

const ORGANIZATION_ID = "teknolikha";

async function currentMember() {
  const user = (await auth())?.user;
  if (!user?.id || !user.email) throw new AppAccessError("Please sign in to access inventory.");
  return ensureMember({ userId: user.id, email: user.email, displayName: user.name || user.email });
}

const own = (id: string) => and(eq(inventoryItems.id, id), eq(inventoryItems.organizationId, ORGANIZATION_ID));

function amount(value: unknown) {
  const parsed = Math.round(Number(value) * 100) / 100;
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100000000) throw new AppAccessError("Enter a valid quantity.");
  return parsed;
}
const words = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);

async function list() {
  const db = getDb();
  const [items, movements] = await Promise.all([
    db.select().from(inventoryItems).where(eq(inventoryItems.organizationId, ORGANIZATION_ID)).orderBy(inventoryItems.name),
    db.select().from(inventoryMovements).orderBy(desc(inventoryMovements.createdAt)).limit(500),
  ]);
  return Response.json({ items, movements });
}

function failure(error: unknown) {
  if (error instanceof AppAccessError) return Response.json({ error: error.message }, { status: 403 });
  console.error(error);
  const missing = /inventory_(items|movements)/.test(String((error as { cause?: unknown })?.cause ?? error))
    && /does not exist/.test(String((error as { cause?: unknown })?.cause ?? error));
  return Response.json({ error: missing ? "Inventory is not set up in the database yet." : "Inventory is unavailable. Please try again." }, { status: 500 });
}

export async function GET() {
  try {
    await currentMember();
    return await list();
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const member = await currentMember();
    const body = await request.json();
    await withWriteTransaction(async () => {
      const db = getDb();
      const move = (itemId: string, change: number, note: string) => db.insert(inventoryMovements)
        .values({ id: crypto.randomUUID(), itemId, change, note, actorName: member.name });
      if (body.action === "saveItem") {
        await requireAdmin(member);
        const values = { name: words(body.name, 120), category: words(body.category, 60), unit: words(body.unit, 20) || "pcs", lowStock: amount(body.lowStock) };
        if (!values.name) throw new AppAccessError("Enter the item name.");
        if (body.id) {
          const [before] = await db.select().from(inventoryItems).where(own(String(body.id)));
          const [saved] = await db.update(inventoryItems).set(values).where(own(String(body.id))).returning();
          // A raised alert level can make an item low without any stock moving.
          if (before && saved) await alertLowStock(saved, before.quantity <= before.lowStock ? -1 : Infinity, member.name);
        } else {
          const id = crypto.randomUUID();
          const quantity = amount(body.quantity);
          await db.insert(inventoryItems).values({ id, organizationId: ORGANIZATION_ID, quantity, ...values });
          if (quantity) await move(id, quantity, "Starting quantity");
        }
      } else if (body.action === "move") {
        const value = amount(body.amount);
        if (!value) throw new AppAccessError("Enter a quantity above zero.");
        const change = body.direction === "out" ? -value : value;
        // The condition and the update run together, so stock cannot go below zero.
        const updated = await db.update(inventoryItems)
          .set({ quantity: sql`${inventoryItems.quantity} + ${change}` })
          .where(and(own(String(body.id)), sql`${inventoryItems.quantity} + ${change} >= 0`))
          .returning();
        if (!updated.length) throw new AppAccessError("Not enough stock for that quantity.");
        await move(updated[0].id, change, words(body.note, 200));
        await alertLowStock(updated[0], updated[0].quantity - change, member.name);
      } else {
        throw new AppAccessError("Unknown inventory action.");
      }
    });
    return await list();
  } catch (error) {
    return failure(error);
  }
}
