import { bootstrapInitialAdmin } from "@/lib/auth-users";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function value(input: Record<string, unknown>, key: string) {
  return typeof input[key] === "string" ? input[key].trim() : "";
}

function secret(input: Record<string, unknown>, key: string) {
  return typeof input[key] === "string" ? input[key] : "";
}

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const input = body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};

    await bootstrapInitialAdmin({
      name: value(input, "name"),
      email: value(input, "email"),
      password: secret(input, "password"),
      setupToken: secret(input, "setupToken"),
    });

    return Response.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to complete the initial setup.";
    return Response.json({ error: message }, { status: 400 });
  }
}
