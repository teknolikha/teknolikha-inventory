"use client";

import { useEffect, useState } from "react";
type Conversation = { contact: string; body: string; time: string };
type Message = { id: string; body: string; time: string; direction: string; state: string; actor: string | null };
type List = { configured: boolean; conversations?: Conversation[] };
type Thread = { messages: Message[]; canReply: boolean };
const date = (s: string) => new Date(s).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
function useInbox<T>(url: string, revision: number) {
  const [result, setResult] = useState<T>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const res = await fetch(url, { cache: "no-store", signal: controller.signal });
        if (!res.ok) throw new Error(res.status === 403 ? "Sign in again to open the Inbox." : "Could not refresh the Inbox.");
        const data = await res.json();
        if (!controller.signal.aborted) { setResult(data); setError(""); }
      } catch (e) {
        if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not load messages.");
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 10000);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [url, revision]);
  return { result, error };
}

function ConversationView({ contact, back, refresh }: { contact: string; back: () => void; refresh: () => void }) {
  const [revision, setRevision] = useState(0);
  const { result, error } = useInbox<Thread>("/api/inbox?contact=" + contact, revision);
  const [draft, setDraft] = useState("");
  const [requestId, setRequestId] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  async function send() {
    if (busy || !draft.trim() || !result?.canReply) return;
    const id = requestId || crypto.randomUUID();
    setRequestId(id); setBusy(true); setNotice("");
    try {
      const res = await fetch("/api/inbox", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contact, requestId: id, text: draft }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not send reply.");
      if (data.state === "failed") {
        setRequestId(""); setNotice("Facebook rejected the reply. Check the Page connection before trying again.");
      } else {
        setDraft(""); setRequestId("");
        if (data.state !== "sent") setNotice("Delivery is unconfirmed. Check the Page conversation before sending again.");
      }
    } catch (e) { setNotice(e instanceof Error ? e.message : "Check the conversation before trying again."); }
    finally { setBusy(false); setRevision(n => n + 1); refresh(); }
  }
  return <section className="min-w-0 space-y-3 p-4">
    <button className="text-sm underline md:hidden" onClick={back}>Back to conversations</button>
    <h3 className="break-all font-semibold">Messenger contact {contact}</h3>
    {error && <p role="alert">{error}</p>}
    <div className="max-h-[48dvh] space-y-3 overflow-y-auto rounded-lg bg-slate-50 p-3" ref={node => {
      if (node && node.dataset.latest !== result?.messages?.at(-1)?.id) {
        node.scrollTop = node.scrollHeight; node.dataset.latest = result?.messages?.at(-1)?.id ?? "";
      }
    }}>
      {result?.messages?.map(m => <article key={m.id} className={"w-fit max-w-[90%] rounded-lg border p-3 text-sm " + (m.direction === "out" ? "ml-auto bg-blue-50" : "bg-white")}>
        <p className="whitespace-pre-wrap break-words">{m.body}</p>
        <small className="text-slate-600">{m.actor || "Customer"} · {date(m.time)}{m.direction === "out" && " · " + m.state}</small>
      </article>)}
    </div>
    <form onSubmit={e => { e.preventDefault(); void send(); }} className="space-y-2">
      <label className="block text-sm font-semibold" htmlFor="messenger-reply">Your reply</label>
      <textarea id="messenger-reply" className="w-full rounded-lg border p-3 text-base" rows={3} maxLength={2000} disabled={busy || !result?.canReply}
        value={draft} onChange={e => { setDraft(e.target.value); setRequestId(""); }} />
      {result && !result.canReply && <p className="text-sm">The 24-hour reply window is closed. You can reply when this customer messages again.</p>}
      <button disabled={busy || !result?.canReply || !draft.trim()} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{busy ? "Sending…" : "Send reply"}</button>
      {notice && <p role="status" className="text-sm">{notice}</p>}
    </form>
  </section>;
}
export function InboxView() {
  const [contact, setContact] = useState("");
  const [revision, setRevision] = useState(0);
  const { result, error } = useInbox<List>("/api/inbox", revision);
  return <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
    {error && <p role="alert" className="p-4">{error}</p>}
    {!result ? !error && <p className="p-5">Loading conversations…</p> : !result.configured
      ? <p className="p-5">Facebook Page setup is required. Once an administrator connects the TEKNOLIKHA Page, new messages will appear here.</p>
      : !result.conversations?.length ? <p className="p-5">No conversations yet. New messages to the connected Facebook Page will appear here.</p>
      : <div className="md:grid md:grid-cols-[minmax(12rem,32%)_1fr]">
        <section className={(contact ? "hidden md:block " : "") + "min-w-0 border-slate-200 md:border-r"}>
          <h3 className="border-b p-4 text-sm font-semibold">Conversations</h3>
          <div className="max-h-[65dvh] overflow-y-auto">{result.conversations.map(c => <button key={c.contact} onClick={() => setContact(c.contact)}
            aria-pressed={contact === c.contact} className={"block w-full border-b p-3 text-left " + (contact === c.contact ? "bg-slate-100" : "")}>
            <span className="block truncate text-sm font-semibold">Contact {c.contact}</span>
            <span className="block truncate text-sm text-slate-600">{c.body}</span><small>{date(c.time)}</small>
          </button>)}</div>
        </section>
        {contact ? <ConversationView key={contact} contact={contact} back={() => setContact("")} refresh={() => setRevision(n => n + 1)} />
        : <p className="hidden p-5 text-sm text-slate-600 md:block">Select a conversation to read and reply.</p>}
      </div>}
  </div>;
}
