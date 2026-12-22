import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, withWriteTransaction } from "../../../db";
import { activityLogs, customers, invoices, jobOrders, productionCards, productionImages, users } from "../../../db/schema";
import { AppAccessError, ensureMember, requireAdmin } from "../../../lib/invoice-data";
import { orderStages } from "../../../lib/orders";
import { notifyPeople } from "../../../lib/notifications";

// Production Board: cards move Queued → Ready → In production → Ready for pickup → Picked up (shown as "Done").
// A card linked to an invoice keeps the invoice's order progress in step, both ways.

const ORGANIZATION_ID = "teknolikha";
const isStage = (value: unknown): value is typeof orderStages[number] => orderStages.some(stage => stage === value);
const words = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);
// First line of a Markdown description, as plain text, for the notification.
const markdownText = (markdown: string) => markdown.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/[#>*_~`]|\[[ xX]\]|^\s*[-+]\s+/gm, "")
  .split("\n").map(line => line.trim()).find(Boolean)?.slice(0, 120) ?? "";
const own = (id: string) => and(eq(productionCards.id, id), eq(productionCards.organizationId, ORGANIZATION_ID));

async function currentMember() {
  const user = (await auth())?.user;
  if (!user?.id || !user.email) throw new AppAccessError("Please sign in to use the production board.");
  return ensureMember({ userId: user.id, email: user.email, displayName: user.name || user.email });
}

// Done cards are deleted 7 days after they reached Done (or last changed), with their pictures.
// A linked invoice decides whether the card is done, as on the board.
const DONE_KEEP_DAYS = 7;
async function removeOldDoneCards() {
  const db = getDb();
  const removed = await db.execute(sql`
    DELETE FROM production_cards c USING production_cards c2
    LEFT JOIN invoices i ON i.id = c2.invoice_id AND i.organization_id = ${ORGANIZATION_ID}
    WHERE c.id = c2.id AND c.organization_id = ${ORGANIZATION_ID}
      AND (CASE WHEN i.order_progress IN ('Queued', 'Ready', 'In production', 'Ready for pickup', 'Picked up') THEN i.order_progress ELSE c.stage END) = 'Picked up'
      AND GREATEST(c.updated_at, COALESCE(i.updated_at::timestamptz, c.updated_at)) < now() - make_interval(days => ${DONE_KEEP_DAYS})
    RETURNING c.details`);
  const pictures = removed.rows.flatMap(row => [...String((row as { details?: string }).details ?? "").matchAll(/\/api\/production\/images\/([0-9a-f-]{36})/g)].map(match => match[1]));
  if (pictures.length) await db.delete(productionImages).where(and(eq(productionImages.organizationId, ORGANIZATION_ID), inArray(productionImages.id, pictures)));
}

async function list() {
  const db = getDb();
  const cards = await db.select().from(productionCards)
    .where(eq(productionCards.organizationId, ORGANIZATION_ID)).orderBy(asc(productionCards.createdAt));
  const ids = cards.map(card => card.invoiceId).filter((id): id is string => Boolean(id));
  const linked = ids.length ? await db.select({ id: invoices.id, orderProgress: invoices.orderProgress }).from(invoices)
    .where(and(eq(invoices.organizationId, ORGANIZATION_ID), inArray(invoices.id, ids))) : [];
  const progress = new Map(linked.map(row => [row.id, row.orderProgress]));
  // Job orders to pick from and to show on cards.
  const orders = await db.select({ id: jobOrders.id, number: jobOrders.number, customerId: jobOrders.customerId, invoiceId: jobOrders.invoiceId, subject: jobOrders.subject,
    pickupDate: jobOrders.pickupDate, notes: jobOrders.notes, status: jobOrders.status, columns: jobOrders.columns, rows: jobOrders.rows, createdBy: jobOrders.createdBy })
    .from(jobOrders).where(eq(jobOrders.organizationId, ORGANIZATION_ID)).orderBy(desc(jobOrders.number));
  // Staff and admins a card can be assigned to.
  const people = await db.select({ id: users.id, name: users.name, role: users.role, status: users.status }).from(users).orderBy(asc(users.name));
  // A linked invoice is the source of truth, so a change on the Invoices page shows here too.
  return Response.json({ cards: cards.map(card => {
    const fromInvoice = card.invoiceId ? progress.get(card.invoiceId) : undefined;
    return { ...card, stage: isStage(fromInvoice) ? fromInvoice : card.stage };
  }), jobOrders: orders, people });
}

function failure(error: unknown) {
  if (error instanceof AppAccessError) return Response.json({ error: error.message }, { status: 403 });
  console.error(error);
  const text = String((error as { cause?: unknown })?.cause ?? error);
  if (/production_cards_job_order_unique/.test(text)) return Response.json({ error: "That job order already has a card on the board." }, { status: 409 });
  if (/production_cards_invoice_unique/.test(text)) return Response.json({ error: "That invoice already has a card on the board." }, { status: 409 });
  const missing = /production_cards/.test(text) && /does not exist/.test(text);
  return Response.json({ error: missing ? "The production board is not set up in the database yet." : "The production board is unavailable. Please try again." }, { status: 500 });
}

export async function GET() {
  try {
    await currentMember();
    await withWriteTransaction(removeOldDoneCards);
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
      const log = (reference: string) => db.insert(activityLogs).values({ id: crypto.randomUUID(), organizationId: ORGANIZATION_ID,
        actorId: member.id, actorName: member.name, action: "Update order progress", reference, amount: null });
      // Moves the linked invoice too, unless it is void.
      async function syncInvoice(invoiceId: string | null, stage: string) {
        if (!invoiceId) return;
        const [row] = await db.update(invoices).set({ orderProgress: stage, updatedAt: new Date().toISOString() })
          .where(and(eq(invoices.id, invoiceId), eq(invoices.organizationId, ORGANIZATION_ID), ne(invoices.orderProgress, stage), sql`${invoices.status} <> 'void'`))
          .returning();
        if (row) await log(row.number + " · " + stage);
      }

      if (body.action === "save") {
        const customerId = words(body.customerId, 80);
        const [customer] = await db.select({ id: customers.id, name: customers.name }).from(customers)
          .where(and(eq(customers.id, customerId), eq(customers.organizationId, ORGANIZATION_ID)));
        if (!customer) throw new AppAccessError("Choose a customer.");
        const invoiceId = words(body.invoiceId, 80) || null;
        let invoiceProgress = "";
        if (invoiceId) {
          const [invoice] = await db.select({ customerId: invoices.customerId, status: invoices.status, orderProgress: invoices.orderProgress }).from(invoices)
            .where(and(eq(invoices.id, invoiceId), eq(invoices.organizationId, ORGANIZATION_ID)));
          if (!invoice || invoice.status === "void") throw new AppAccessError("Choose an invoice that is not void.");
          if (invoice.customerId !== customerId) throw new AppAccessError("That invoice belongs to another customer.");
          invoiceProgress = invoice.orderProgress;
        }
        const jobOrderId = words(body.jobOrderId, 80) || null;
        if (jobOrderId) {
          const [order] = await db.select({ customerId: jobOrders.customerId }).from(jobOrders)
            .where(and(eq(jobOrders.id, jobOrderId), eq(jobOrders.organizationId, ORGANIZATION_ID)));
          if (!order) throw new AppAccessError("That job order no longer exists.");
          if (order.customerId !== customerId) throw new AppAccessError("That job order belongs to another customer.");
        }
        const assignedTo = words(body.assignedTo, 80) || null;
        if (assignedTo) {
          const [person] = await db.select({ status: users.status }).from(users).where(eq(users.id, assignedTo));
          if (!person) throw new AppAccessError("That person no longer has an account.");
        }
        const values = { customerId, invoiceId, jobOrderId, assignedTo, details: words(body.details, 20000) };
        // A new or changed assignee is a new assignment (what a future notification will announce).
        const assignment = { assignedBy: assignedTo ? member.id : null, assignedAt: assignedTo ? sql`now()` : null };
        // Tells the new assignee (not when people assign themselves).
        const announce = (cardId: string) => assignedTo ? notifyPeople([assignedTo], member, {
          kind: "assignment", title: member.name + " assigned you a card", view: "production", ref: cardId,
          body: [customer.name, markdownText(values.details)].filter(Boolean).join(" · "),
        }) : undefined;
        if (body.id) {
          const [current] = await db.select({ assignedTo: productionCards.assignedTo }).from(productionCards).where(own(String(body.id)));
          if (!current) throw new AppAccessError("That card no longer exists.");
          const changed = current.assignedTo !== assignedTo;
          const [updated] = await db.update(productionCards).set({ ...values, ...(changed ? assignment : {}), updatedAt: sql`now()` }).where(own(String(body.id))).returning();
          if (!updated) throw new AppAccessError("That card no longer exists.");
          // A newly linked invoice takes the card's column.
          await syncInvoice(invoiceId, updated.stage);
          if (changed) await announce(updated.id);
        } else {
          // A new card starts where its invoice already is, or in the chosen column.
          const stage = isStage(invoiceProgress) ? invoiceProgress : isStage(body.stage) ? body.stage : "Queued";
          const id = crypto.randomUUID();
          await db.insert(productionCards).values({ id, organizationId: ORGANIZATION_ID, createdBy: member.name, stage, ...values, ...assignment });
          await syncInvoice(invoiceId, stage);
          await announce(id);
        }
      } else if (body.action === "move") {
        if (!isStage(body.stage)) throw new AppAccessError("Choose a valid column.");
        const [card] = await db.update(productionCards).set({ stage: body.stage, updatedAt: sql`now()` }).where(own(String(body.id))).returning();
        if (!card) throw new AppAccessError("That card no longer exists.");
        await syncInvoice(card.invoiceId, body.stage);
      } else if (body.action === "delete") {
        await requireAdmin(member);
        // Removes the card only; the invoice and its order progress stay as they are.
        await db.delete(productionCards).where(own(String(body.id)));
      } else {
        throw new AppAccessError("Unknown production board action.");
      }
    });
    return await list();
  } catch (error) {
    return failure(error);
  }
}
