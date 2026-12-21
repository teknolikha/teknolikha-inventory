/* eslint-disable @next/next/no-img-element */
import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb } from "../db";
import { organizations } from "../db/schema";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Teknolikha · Coming soon",
  description: "Teknolikha is working on something new. Reach us by email or phone in the meantime.",
};

const ORGANIZATION_ID = "teknolikha";

// The public home page: a "working on it" page with the business's contact details from Settings.
// Signed-in staff go straight to the Dashboard. The desktop and Android apps open this address too,
// so they are sent to sign in instead of seeing the public page.
export default async function HomePage() {
  if ((await auth())?.user?.id) redirect("/dashboard");
  const request = await headers();
  const fromDesktopApp = /\bElectron\//.test(request.get("user-agent") ?? "");
  const fromAndroidApp = (request.get("referer") ?? "").startsWith("android-app://");
  if (fromDesktopApp || fromAndroidApp) redirect("/login");

  let business = { name: "Teknolikha", email: "", phone: "", address: "", logoUrl: "/teknolikha-logo.svg" };
  try {
    const [row] = await getDb().select({ name: organizations.name, email: organizations.email, phone: organizations.phone, address: organizations.address, logoUrl: organizations.logoUrl })
      .from(organizations).where(eq(organizations.id, ORGANIZATION_ID)).limit(1);
    if (row) business = { ...row, name: row.name || business.name, logoUrl: row.logoUrl || business.logoUrl };
  } catch (error) {
    // The page still shows, without contact details, if the database cannot be reached.
    console.error("Home page details unavailable", error);
  }
  const contacts = [
    business.email && { label: "Email", value: business.email, href: "mailto:" + business.email },
    business.phone && { label: "Phone", value: business.phone, href: "tel:" + business.phone.replace(/[^\d+]/g, "") },
    business.address && { label: "Visit", value: business.address, href: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(business.address) },
  ].filter(Boolean) as { label: string; value: string; href: string }[];
  const year = new Date().getFullYear();

  return <main className="relative flex min-h-dvh flex-col overflow-hidden bg-linear-to-b from-brand-strong to-brand-purple text-white">
    {/* Soft brand glow behind the content. */}
    <div aria-hidden className="pointer-events-none absolute -left-40 -top-40 h-[32rem] w-[32rem] rounded-full bg-white/10 blur-3xl home-drift" />
    <div aria-hidden className="pointer-events-none absolute -bottom-48 -right-32 h-[34rem] w-[34rem] rounded-full bg-brand-pink/25 blur-3xl home-drift-slow" />
    <div aria-hidden className="pointer-events-none absolute right-1/4 top-10 h-64 w-64 rounded-full bg-brand-cyan/10 blur-3xl home-drift" />

    <section className="relative mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-6 py-16 text-center">
      <img src={business.logoUrl} alt={business.name} className="h-20 w-20 rounded-2xl bg-white object-contain p-3 shadow-xl shadow-black/15 ring-1 ring-white/30 home-logo sm:h-24 sm:w-24" />
      <p style={{ "--delay": "250ms" } as CSSProperties} className="home-rise mt-8 inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.2em] text-white shadow-sm ring-1 ring-white/25">
        <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" /> Working on it
      </p>
      <h1 style={{ "--delay": "400ms" } as CSSProperties} className="home-rise mt-6 text-4xl font-extrabold tracking-tight text-white sm:text-6xl">
        Something new is<br /><span className="home-shimmer bg-gradient-to-r from-pink-200 via-amber-100 to-pink-200 bg-clip-text text-transparent">coming soon.</span>
      </h1>
      <p style={{ "--delay": "550ms" } as CSSProperties} className="home-rise mt-5 max-w-xl text-base text-white/80 sm:text-lg">
        {business.name} is building a better website. We&apos;re still open for orders. Get in touch and we&apos;ll be happy to help.
      </p>

      {contacts.length > 0 && <ul className="mt-10 grid w-full gap-3 sm:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
        {contacts.map((contact, index) => <li key={contact.label} style={{ "--delay": `${700 + index * 120}ms` } as CSSProperties} className="home-rise">
          <a href={contact.href} target={contact.label === "Visit" ? "_blank" : undefined} rel="noreferrer"
            className="block h-full rounded-2xl bg-white/12 px-5 py-4 text-left shadow-sm ring-1 ring-white/20 backdrop-blur transition hover:-translate-y-0.5 hover:bg-white/20 hover:shadow-md hover:ring-white/40">
            <span className="block text-xs font-bold uppercase tracking-widest text-white/65">{contact.label}</span>
            <span className="mt-1 block break-words font-semibold text-white">{contact.value}</span>
          </a>
        </li>)}
      </ul>}
    </section>

    <footer style={{ "--delay": "1100ms" } as CSSProperties} className="home-rise relative pb-6 text-center text-xs text-white/60">© {year} {business.name}</footer>
  </main>;
}
