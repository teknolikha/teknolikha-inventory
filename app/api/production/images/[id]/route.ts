import { and, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb } from "../../../../../db";
import { productionImages } from "../../../../../db/schema";
import { ensureMember } from "../../../../../lib/invoice-data";

// A production card picture, for signed-in team members only. Pictures never change, so browsers keep them.
export async function GET(_request: Request, ctx: RouteContext<"/api/production/images/[id]">) {
  const user = (await auth())?.user;
  if (!user?.id || !user.email) return new Response("Sign in to see this picture.", { status: 401 });
  try {
    await ensureMember({ userId: user.id, email: user.email, displayName: user.name || user.email });
  } catch {
    return new Response("No access.", { status: 403 });
  }
  const { id } = await ctx.params;
  const [image] = await getDb().select().from(productionImages)
    .where(and(eq(productionImages.id, id), eq(productionImages.organizationId, "teknolikha")));
  if (!image) return new Response("Picture not found.", { status: 404 });
  return new Response(Buffer.from(image.data, "base64"), {
    headers: { "Content-Type": image.mimeType, "Cache-Control": "private, max-age=31536000, immutable" },
  });
}
