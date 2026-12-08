import { auth } from "@/auth";
import { AppAccessError, ensureMember } from "@/lib/invoice-data";

export async function activeInboxAdmin() {
  const user = (await auth())?.user;
  if (!user?.id || !user.email) return null;
  try {
    const member = await ensureMember({ userId: user.id, email: user.email, displayName: user.name || user.email });
    return member.role === "admin" ? member : null;
  }
  catch (e) { if (e instanceof AppAccessError) return null; throw e; }
}
