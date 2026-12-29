import { auth } from "@/auth";
import { getDb } from "../../../../db";
import { productionImages } from "../../../../db/schema";
import { AppAccessError, ensureMember } from "../../../../lib/invoice-data";

// Upload a picture for a production card description. Returns the address to put in the Markdown.
const ORGANIZATION_ID = "teknolikha";
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_SMALL = 300_000;

export async function POST(request: Request) {
  try {
    const user = (await auth())?.user;
    if (!user?.id || !user.email) throw new AppAccessError("Please sign in to add pictures.");
    const member = await ensureMember({ userId: user.id, email: user.email, displayName: user.name || user.email });
    const body = await request.json();
    const match = /^data:([a-z/]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.dataUrl ?? ""));
    if (!match || !TYPES.includes(match[1])) throw new AppAccessError("Choose a JPG, PNG, WebP or GIF picture.");
    if (match[2].length * 0.75 > MAX_BYTES) throw new AppAccessError("That picture is too large. Use one under 3 MB.");
    // Without a usable small copy the board shows the full picture.
    const small = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(body.smallUrl ?? "").slice(0, MAX_SMALL + 1))?.[1] ?? "";
    const id = crypto.randomUUID();
    await getDb().insert(productionImages).values({ id, organizationId: ORGANIZATION_ID, mimeType: match[1], data: match[2], small: small.length < MAX_SMALL - 100 ? small : "", createdBy: member.name });
    return Response.json({ url: "/api/production/images/" + id });
  } catch (error) {
    if (error instanceof AppAccessError) return Response.json({ error: error.message }, { status: 403 });
    console.error(error);
    return Response.json({ error: "Unable to save the picture. Please try again." }, { status: 500 });
  }
}
