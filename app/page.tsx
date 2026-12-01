import { auth } from "@/auth";
import { redirect } from "next/navigation";
import InvoiceApp from "./invoice-app";
import { getSnapshot } from "../lib/invoice-data";

export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await auth();
  const user = session?.user;

  if (!user?.id || !user.email) {
    redirect("/login");
  }

  const data = await getSnapshot({
    userId: user.id,
    displayName: user.name || user.email,
    email: user.email,
  });

  return <InvoiceApp initialData={data} />;
}
