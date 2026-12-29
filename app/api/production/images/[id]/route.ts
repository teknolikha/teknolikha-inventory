import { and, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb } from "../../../../../db";
import { productionImages } from "../../../../../db/schema";
import { ensureMember } from "../../../../../lib/invoice-data";

// A production card picture, for signed-in team members only. Pictures never change, so browsers keep them.
// ?small=1 gives the small copy for card covers, or the full picture when there is none yet.
export async function GET(request: Request, ctx: RouteContext<"/api/production/images/[id]">) {
  const user = (await auth())?.user;
  if (!user?.id || !user.email) return new Response("Sign in to see this picture.", { status: 401 });
  try {
    await ensureMember({ userId: user.id, email: user.email, displayName: user.name || user.email });
  } catch {
    return new Response("No access.", { status: 403 });
  }
  const { id } = await ctx.params;
  const wanted = and(eq(productionImages.id, id), eq(productionImages.organizationId, "teknolikha"));
  const wantsSmall = new URL(request.url).searchParams.has("small");
  if (wantsSmall) {
    const [copy] = await getDb().select({ small: productionImages.small }).from(productionImages).where(wanted);
    if (copy?.small) return picture(copy.small, "image/jpeg");
  }
  const [image] = await getDb().select({ data: productionImages.data, mimeType: productionImages.mimeType }).from(productionImages).where(wanted);
  if (!image) return new Response("Picture not found.", { status: 404 });
  // A full picture standing in for a small one is kept only briefly, in case the small copy is made later.
  return picture(image.data, image.mimeType, wantsSmall ? "private, max-age=300" : undefined);
}

function picture(data: string, type: string, cache = "private, max-age=31536000, immutable") {
  return new Response(Buffer.from(data, "base64"), { headers: { "Content-Type": type, "Cache-Control": cache } });
}
