import { and, eq, ne } from "drizzle-orm";
import { getDb } from "../db";
import { notifications, users } from "../db/schema";

// Creates bell notifications. Call inside the same write transaction as the change it announces.

const ORGANIZATION_ID = "teknolikha";
type Actor = { id: string; name: string };
type Note = { kind: string; title: string; body?: string; view: string; ref?: string | null };

export async function notifyPeople(recipientIds: string[], actor: Actor, note: Note) {
  // Nobody is told about their own action.
  const ids = [...new Set(recipientIds)].filter(id => id && id !== actor.id);
  if (!ids.length) return;
  await getDb().insert(notifications).values(ids.map(recipientId => ({
    id: crypto.randomUUID(), organizationId: ORGANIZATION_ID, recipientId, actorName: actor.name,
    kind: note.kind, title: note.title.slice(0, 200), body: (note.body ?? "").slice(0, 500), view: note.view, ref: note.ref ?? null,
  })));
}

// Every active admin except the person who made the change.
export async function notifyAdmins(actor: Actor, note: Note) {
  const admins = await getDb().select({ id: users.id }).from(users)
    .where(and(eq(users.role, "admin"), eq(users.status, "active"), ne(users.id, actor.id)));
  await notifyPeople(admins.map(admin => admin.id), actor, note);
}
