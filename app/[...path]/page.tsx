import { Suspense } from "react";
import { auth } from "@/auth";
import { notFound, redirect } from "next/navigation";
import InvoiceApp from "../invoice-app";
import { OpeningScreen } from "../loading-screens";
import { getSnapshot, type AppIdentity } from "../../lib/invoice-data";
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

  // Only the data waits behind the opening screen; signed-out people are redirected above, before anything is sent.
  const address = "/" + path.join("/");
  return <Suspense fallback={<OpeningScreen path={address} />}>
    <LoadedApp path={address} identity={{ userId: user.id, displayName: user.name || user.email, email: user.email }} />
  </Suspense>;
}

async function LoadedApp({ path, identity }: { path: string; identity: AppIdentity }) {
  return <InvoiceApp initialData={await getSnapshot(identity)} initialPath={path} />;
}
