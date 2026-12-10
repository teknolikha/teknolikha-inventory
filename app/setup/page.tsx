"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import Link from "next/link";

export default function SetupPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [complete, setComplete] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, setupToken }),
      });
      const result = (await response.json()) as { error?: string };

      if (!response.ok) {
        throw new Error(result.error || "Unable to complete the initial setup.");
      }

      setComplete(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to complete the initial setup.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-night px-4 py-10 text-slate-900">
      <section className="w-full max-w-md rounded-2xl bg-white p-8 shadow-2xl shadow-slate-950/30 sm:p-10">
        <div className="mb-8">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-brand">Teknolikha</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Set up billing</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Create the first Administrator account. This page only works before any account has been created.
          </p>
        </div>

        {complete ? (
          <div className="space-y-5">
            <p className="rounded-lg bg-emerald-50 px-3 py-3 text-sm leading-6 text-emerald-800">
              Your Administrator account is ready. Sign in to start using Teknolikha Business Center.
            </p>
            <Link
              className="block w-full rounded-lg bg-brand px-4 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-brand-strong"
              href="/login"
            >
              Go to sign in
            </Link>
          </div>
        ) : (
          <form className="space-y-5" onSubmit={handleSubmit}>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-800" htmlFor="name">Your name</label>
              <input autoComplete="name" className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-950 outline-none transition focus:border-brand focus:ring-4 focus:ring-brand-tint" id="name" onChange={(event) => setName(event.target.value)} required value={name} />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-800" htmlFor="email">Email address</label>
              <input autoComplete="email" className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-950 outline-none transition focus:border-brand focus:ring-4 focus:ring-brand-tint" id="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-800" htmlFor="password">Password</label>
              <input autoComplete="new-password" className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-950 outline-none transition focus:border-brand focus:ring-4 focus:ring-brand-tint" id="password" minLength={8} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
              <p className="mt-1.5 text-xs text-slate-500">Use at least 8 characters.</p>
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-800" htmlFor="setup-token">Setup token</label>
              <input autoComplete="off" className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-950 outline-none transition focus:border-brand focus:ring-4 focus:ring-brand-tint" id="setup-token" onChange={(event) => setSetupToken(event.target.value)} required type="password" value={setupToken} />
              <p className="mt-1.5 text-xs text-slate-500">This is the one-time value stored as SETUP_TOKEN in Vercel.</p>
            </div>

            {error ? <p aria-live="polite" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}

            <button className="w-full rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-strong focus:outline-none focus:ring-4 focus:ring-brand-soft disabled:cursor-not-allowed disabled:opacity-60" disabled={isSubmitting} type="submit">
              {isSubmitting ? "Creating account…" : "Create Administrator account"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
