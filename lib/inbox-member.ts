import { auth } from "@/auth";
import { AppAccessError, ensureMember } from "@/lib/invoice-data";

export async function activeMember() {
  const user = (await auth())?.user;
  if (!user?.id || !user.email) return null;
  try { return await ensureMember({ userId: user.id, email: user.email, displayName: user.name || user.email }); }
  catch (e) { if (e instanceof AppAccessError) return null; throw e; }
}
