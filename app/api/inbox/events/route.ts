import { Client } from "@neondatabase/serverless";
import { activeInboxAdmin } from "@/lib/inbox-member";
import { pageIdentifier } from "@/lib/messenger";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!await activeInboxAdmin()) return new Response(null, { status: 403 });
  const page = process.env.META_PAGE_ID;
  if (!pageIdentifier.test(page ?? "")) return new Response(null, { status: 503 });
  const url = new URL(process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL!);
  // LISTEN needs a session connection. Neon pooler hosts use transaction pooling.
  if (url.hostname.endsWith(".neon.tech")) url.hostname = url.hostname.replace("-pooler.", ".");
  const client = new Client({ connectionString: url.toString(), connectionTimeoutMillis: 5000 });
  let cancelled = false;
  let close = () => {};
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let ended = false;
      const encoder = new TextEncoder();
      const write = (line: string) => { if (!ended) controller.enqueue(encoder.encode(line)); };
      const heartbeat = setInterval(() => write(": keepalive\n\n"), 12000);
      const limit = setTimeout(() => close(), 50000);
      close = () => {
        if (ended) return;
        ended = true;
        clearTimeout(limit);
        clearInterval(heartbeat);
        request.signal.removeEventListener("abort", close);
        if (!cancelled) controller.close();
        void client.end().catch(() => {});
      };
      request.signal.addEventListener("abort", close, { once: true });
      if (request.signal.aborted) { close(); return; }
      client.on("error", close);
      client.on("end", close);
      client.on("notification", event => {
        if (event.payload === page) write("data: changed\n\n");
      });
      try {
        await client.connect();
        await client.query("LISTEN teknolikha_inbox");
        write("retry: 2000\ndata: ready\n\n");
      } catch { close(); }
    },
    cancel() { cancelled = true; close(); },
  });
  return new Response(stream, { headers: {
    "Content-Type": "text/event-stream", "Cache-Control": "private, no-cache, no-transform", "X-Accel-Buffering": "no",
  } });
}
