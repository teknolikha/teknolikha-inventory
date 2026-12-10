import { and, desc, eq, sql } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, withWriteTransaction } from "../../../db";
import { customers, jobOrders } from "../../../db/schema";
import { AppAccessError, ensureMember, requireAdmin } from "../../../lib/invoice-data";
import { isJobOrderStatus } from "../../../lib/job-orders";
import { newShareToken } from "../../../lib/customer-link";

const ORGANIZATION_ID = "teknolikha";
const MAX_COLUMNS = 20;
const MAX_ROWS = 2000;

async function currentMember() {
  const user = (await auth())?.user;
  if (!user?.id || !user.email) throw new AppAccessError("Please sign in to access job orders.");
  return ensureMember({ userId: user.id, email: user.email, displayName: user.name || user.email });
}

const own = (id: string) => and(eq(jobOrders.id, id), eq(jobOrders.organizationId, ORGANIZATION_ID));
const words = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);

function table(columns: unknown, rows: unknown) {
  if (!Array.isArray(columns) || !Array.isArray(rows)) throw new AppAccessError("Paste the order list.");
  const header = columns.slice(0, MAX_COLUMNS).map(c => words(c, 60));
  if (!header.length || header.every(c => !c)) throw new AppAccessError("The pasted list needs a header row, like Name, Designation, Size.");
  if (rows.length > MAX_ROWS) throw new AppAccessError(`A job order can hold up to ${MAX_ROWS} rows.`);
  const body = rows
    .map(row => header.map((_, i) => words(Array.isArray(row) ? row[i] : "", 200)))
    .filter(row => row.some(Boolean));
  if (!body.length) throw new AppAccessError("The pasted list has no rows under the header.");
  return { columns: header, rows: body };
}

async function list() {
  const orders = await getDb().select().from(jobOrders)
    .where(eq(jobOrders.organizationId, ORGANIZATION_ID)).orderBy(desc(jobOrders.createdAt));
  return Response.json({ orders });
}

function failure(error: unknown) {
  if (error instanceof AppAccessError) return Response.json({ error: error.message }, { status: 403 });
  console.error(error);
  const text = String((error as { cause?: unknown })?.cause ?? error);
  const missing = /job_orders/.test(text) && /does not exist/.test(text);
  return Response.json({ error: missing ? "Job orders are not set up in the database yet." : "Job orders are unavailable. Please try again." }, { status: 500 });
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
      if (body.action === "save") {
        const customerId = words(body.customerId, 80);
        const [customer] = await db.select({ id: customers.id }).from(customers)
          .where(and(eq(customers.id, customerId), eq(customers.organizationId, ORGANIZATION_ID)));
        if (!customer) throw new AppAccessError("Choose a customer.");
        const subject = words(body.subject, 200);
        const status = isJobOrderStatus(body.status) ? body.status : "for_approval";
        const pickupDate = words(body.pickupDate, 10);
        if (pickupDate && !/^\d{4}-\d{2}-\d{2}$/.test(pickupDate)) throw new AppAccessError("Enter a valid pickup date.");
        const values = { customerId, subject, status, pickupDate, notes: words(body.notes, 2000), ...table(body.columns, body.rows) };
        if (body.id) {
          const updated = await db.update(jobOrders).set({ ...values, updatedAt: sql`now()` }).where(own(String(body.id))).returning();
          if (!updated.length) throw new AppAccessError("That job order no longer exists.");
        } else {
          await db.insert(jobOrders).values({ id: crypto.randomUUID(), organizationId: ORGANIZATION_ID, createdBy: member.name, ...values });
        }
      } else if (body.action === "setStatus") {
        if (!isJobOrderStatus(body.status)) throw new AppAccessError("Choose a valid status.");
        const updated = await db.update(jobOrders).set({ status: body.status, updatedAt: sql`now()` }).where(own(String(body.id))).returning();
        if (!updated.length) throw new AppAccessError("That job order no longer exists.");
      } else if (body.action === "share") {
        // Creates the secret customer link code once; later calls keep the same link.
        const [order] = await db.select({ id: jobOrders.id, shareToken: jobOrders.shareToken }).from(jobOrders).where(own(String(body.id)));
        if (!order) throw new AppAccessError("That job order no longer exists.");
        if (!order.shareToken) await db.update(jobOrders).set({ shareToken: newShareToken() }).where(own(order.id));
      } else if (body.action === "delete") {
        await requireAdmin(member);
        await db.delete(jobOrders).where(own(String(body.id)));
      } else {
        throw new AppAccessError("Unknown job order action.");
      }
    });
    return await list();
  } catch (error) {
    return failure(error);
  }
}
