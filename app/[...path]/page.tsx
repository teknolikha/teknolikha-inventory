import { auth } from "@/auth";
import { notFound, redirect } from "next/navigation";
import InvoiceApp from "../invoice-app";
import { getSnapshot } from "../../lib/invoice-data";
import { routeFromSegments } from "../../lib/app-routes";

export const dynamic = "force-dynamic";

// One page serves every menu address (/dashboard, /items, /joborders/jo-001, ...). The home page (/) is the public site.
export default async function Home({ params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  if (!routeFromSegments(path)) notFound();

  const session = await auth();
  const user = session?.user;

  if (!user?.id || !user.email) {
    const back = "/" + path.join("/");
    redirect(back === "/dashboard" ? "/login" : "/login?callbackUrl=" + encodeURIComponent(back));
  }

  const data = await getSnapshot({
    userId: user.id,
    displayName: user.name || user.email,
    email: user.email,
  });

  return <InvoiceApp initialData={data} initialPath={"/" + path.join("/")} />;
}
