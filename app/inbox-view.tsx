"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, MessageCircle, Paperclip, SendHorizontal, X } from "lucide-react";

import { maxUploadSize, type InboxFile } from "../lib/inbox-attachments";

function Avatar({ name, photo, small = false }: { name: string; photo?: string | null; small?: boolean }) {
  const [failed, setFailed] = useState("");
  const words = name.trim().split(/\s+/);
  const initials = name.startsWith("Messenger customer ·") ? "?" : (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
  const colors = ["bg-blue-100 text-blue-800", "bg-violet-100 text-violet-800", "bg-teal-100 text-teal-800", "bg-amber-100 text-amber-800"];
  const color = colors[Array.from(name).reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % colors.length];
  return <span aria-hidden="true" className={"relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold " + color + (small ? " size-7 text-[10px]" : " size-11 text-sm")}>
    {initials}
    {photo && failed !== photo && (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={photo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(photo)} className="absolute inset-0 size-full object-cover" />
    )}
  </span>;
}

type Conversation = { contact: string; name: string | null; body: string; time: string };
type Message = { files?: InboxFile[]; id: string; body: string; time: string; direction: string; state: string; actor: string | null };
type List = { configured: boolean; profilesEnabled: boolean; conversations?: Conversation[] };
type Thread = { messages: Message[]; sendingEnabled: boolean; canReply: boolean };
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

function MessageFiles({ message }: { message: Message }) {
  const [resolved, setResolved] = useState<InboxFile[]>();
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/inbox/attachments?id=" + encodeURIComponent(message.id), { signal: controller.signal, cache: "no-store" });
        if (response.ok) {
          const data = await response.json();
          if (!controller.signal.aborted) setResolved(data.files);
        }
      } catch { /* Keep any attachment URLs already delivered with the conversation. */ }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load();
    return () => controller.abort();
  }, [message.id, message.state, revision]);
  return <div className="space-y-2">{(resolved ?? message.files ?? []).map((f, index) => <div key={index} className="text-left text-sm">
    {f.url ? <a className="block w-fit max-w-full break-words rounded-lg border border-slate-200 p-2 text-blue-700 underline" href={f.url} target="_blank" rel="noopener noreferrer">
      {f.type === "image" && !failedImages.includes(f.url) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={f.url} alt={f.name} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedImages(old => [...old, f.url!])} className="mb-1 max-h-52 max-w-full rounded-md object-contain" />
      )}{f.name}
    </a> : <span>{f.name} · {loading ? "Loading…" : "File unavailable"}</span>}
  </div>)}{!loading && (failedImages.length > 0 || (resolved ?? message.files)?.some(f => !f.url)) &&
    <button type="button" className="text-xs text-blue-700 underline" onClick={() => { setLoading(true); setFailedImages([]); setRevision(n => n + 1); }}>Refresh file links</button>}
  </div>;
}

function ConversationView({ contact, name, photo, revision, back, refresh }: { contact: string; name: string; photo?: string | null; revision: number; back: () => void; refresh: () => void }) {
  const { result, error } = useInbox<Thread>("/api/inbox?contact=" + contact, revision);
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [draft, setDraft] = useState("");
  const [requestId, setRequestId] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  async function send() {
    if (busy || (!file && !draft.trim()) || !result?.canReply) return;
    const id = requestId || crypto.randomUUID();
    setRequestId(id); setBusy(true); setNotice("");
    try {
      let body: FormData | string;
      if (file) {
        body = new FormData();
        body.set("contact", contact);
        body.set("requestId", id);
        body.set("file", file);
      } else body = JSON.stringify({ contact, requestId: id, text: draft });
      const res = await fetch("/api/inbox", { method: "POST", headers: file ? undefined : { "Content-Type": "application/json" }, body });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not send reply.");
      if (data.state === "failed") {
        setRequestId(""); setNotice("Facebook rejected the reply. Check the Page connection before trying again.");
      } else {
        if (file) setFile(undefined); else setDraft("");
        setRequestId("");
        if (data.state !== "sent") setNotice("Delivery is unconfirmed. Check the Page conversation before sending again.");
      }
    } catch (e) { setNotice(e instanceof Error ? e.message : "Check the conversation before trying again."); }
    finally { setBusy(false); refresh(); }
  }
  return <section className="flex h-[clamp(20rem,65dvh,46rem)] min-w-0 flex-col">
    <header className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
      <button aria-label="Back to conversations" className="rounded-full p-2 text-blue-700 hover:bg-blue-50 md:hidden" onClick={back}><ArrowLeft size={20} /></button>
      <Avatar name={name} photo={photo} />
      <h3 className="min-w-0 truncate font-semibold text-slate-900">{name}</h3>
    </header>
    {error && <p role="alert">{error}</p>}
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 md:p-5" ref={node => {
      if (node && node.dataset.latest !== result?.messages?.at(-1)?.id) {
        node.scrollTop = node.scrollHeight; node.dataset.latest = result?.messages?.at(-1)?.id ?? "";
      }
    }}>
      {result?.messages?.map(m => {
        const outgoing = m.direction === "out";
        const hasFiles = !!m.files?.length;
        const text = hasFiles ? (outgoing ? "" : m.body.replace(/(?:^|\n)(?:\[\w+ attachment\][ \t]*)+$/, "").trim()) : m.body;
        return <article key={m.id} className={"flex items-end gap-2 " + (outgoing ? "justify-end" : "")}>
          {!outgoing && <Avatar small name={name} photo={photo} />}
          <div className={"max-w-[80%] min-w-0 " + (outgoing ? "text-right" : "")}>
            {hasFiles && <MessageFiles message={m} />}
            {text && <p className={"inline-block whitespace-pre-wrap rounded-2xl px-4 py-2 text-left text-sm leading-relaxed [overflow-wrap:anywhere] " +
              (outgoing ? "rounded-br-md bg-blue-600 text-white" : "rounded-bl-md bg-slate-100 text-slate-900")}>{text}</p>}
            <small className="mt-1 block text-[11px] text-slate-500">{outgoing && (m.actor || "Staff") + " · "}{date(m.time)}{outgoing && " · " + m.state}</small>
          </div>
        </article>;
      })}
    </div>
    <form onSubmit={e => { e.preventDefault(); void send(); }} className="space-y-2 border-t border-slate-100 p-3">
      <div className="flex items-end gap-2">
        <input ref={picker} type="file" className="hidden" onChange={e => {
          const selected = e.target.files?.[0]; e.target.value = "";
          if (!selected) return;
          if (!selected.size || selected.size > maxUploadSize) { setNotice("Choose a nonempty file up to 4 MiB."); return; }
          setFile(selected); setRequestId(""); setNotice("");
        }} />
        <button type="button" title="Attach a photo or file (up to 4 MiB)" aria-label="Attach a photo or file" disabled={busy || !result?.canReply} onClick={() => picker.current?.click()} className="grid size-11 shrink-0 place-items-center rounded-full text-blue-700 hover:bg-blue-50 disabled:text-slate-400"><Paperclip size={20} /></button>
        {file ? <div className="flex min-w-0 flex-1 items-center justify-between gap-1 rounded-xl bg-blue-50 p-2 text-sm">
          <span className="truncate">{file.name}</span><button type="button" disabled={busy} aria-label="Remove attachment" onClick={() => { setFile(undefined); setRequestId(""); }}><X size={18} /></button>
        </div> : <><label className="sr-only" htmlFor="messenger-reply">Your reply</label>
        <textarea id="messenger-reply" placeholder="Write a message…" className="min-h-11 min-w-0 flex-1 resize-y rounded-2xl bg-slate-100 px-4 py-2.5 text-base outline-blue-600 md:text-sm" rows={1} maxLength={2000} disabled={busy || !result?.canReply}
          value={draft} onChange={e => { setDraft(e.target.value); setRequestId(""); }} /></>}
        <button aria-label={busy ? "Sending reply" : "Send reply"} title="Send reply" disabled={busy || !result?.canReply || (!file && !draft.trim())} className="grid size-11 shrink-0 place-items-center rounded-full bg-blue-600 text-white hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500"><SendHorizontal size={19} /></button>
      </div>
      {result && !result.sendingEnabled && <p className="text-sm">To send replies here, add META_PAGE_ACCESS_TOKEN to this environment.</p>}
      {result?.sendingEnabled && !result.canReply && <p className="text-sm">The 24-hour reply window is closed. You can reply when this customer messages again.</p>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
    </form>
  </section>;
}
export function InboxView() {
  const [contact, setContact] = useState("");
  const [revision, setRevision] = useState(0);
  const { result, error } = useInbox<List>("/api/inbox", revision);
  const [profiles, setProfiles] = useState<Record<string, { name?: string; photo?: string | null }>>({});
  const attempts = useRef(new Map<string, number>());
  const contacts = (result?.conversations ?? []).map(c => c.contact).sort().join(",");
  useEffect(() => {
    if (!result?.profilesEnabled || !contacts) return;
    const controller = new AbortController();
    async function resolveProfiles() {
      for (const id of contacts.split(",")) {
        if (controller.signal.aborted) return;
        if ((attempts.current.get(id) ?? 0) > Date.now() - 300000) continue;
        try {
          const res = await fetch("/api/inbox/profile?contact=" + id, { signal: controller.signal, cache: "no-store" });
          const data = res.ok ? await res.json() : null;
          if (controller.signal.aborted) return;
          attempts.current.set(id, Date.now());
          if (data) setProfiles(previous => ({ ...previous, [id]: { name: data.name, photo: data.photo } }));
        } catch { if (!controller.signal.aborted) attempts.current.set(id, Date.now()); }
      }
    }
    void resolveProfiles();
    const timer = setInterval(resolveProfiles, 600000);
    return () => { clearInterval(timer); controller.abort(); };
  }, [contacts, result?.profilesEnabled]);
  useEffect(() => {
    if (!result?.configured) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stream: EventSource | undefined;
    const refresh = () => {
      if (timer !== undefined) return;
      timer = setTimeout(() => { timer = undefined; setRevision(n => n + 1); }, 120);
    };
    function connect() {
      stream?.close();
      if (document.visibilityState === "hidden") return;
      refresh();
      stream = new EventSource("/api/inbox/events");
      stream.onmessage = refresh;
    }
    connect();
    document.addEventListener("visibilitychange", connect);
    return () => { stream?.close(); clearTimeout(timer); document.removeEventListener("visibilitychange", connect); };
  }, [result?.configured]);
  const label = (id: string, name?: string | null) => name || profiles[id]?.name || "Messenger customer · " + id.slice(-6);
  return <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
    {error && <p role="alert" className="p-4">{error}</p>}
    {!result ? !error && <p className="p-5">Loading conversations…</p> : !result.configured
      ? <p className="p-5">Facebook Page setup is required. Once an administrator connects the TEKNOLIKHA Page, new messages will appear here.</p>
      : !result.conversations?.length ? <p className="p-5">No conversations yet. New messages to the connected Facebook Page will appear here.</p>
      : <div className="md:grid md:grid-cols-[minmax(14rem,32%)_minmax(0,1fr)]">
        <section className={(contact ? "hidden md:block " : "") + "min-w-0 border-slate-200 md:border-r"}>
          <h3 className="px-4 py-5 text-lg font-semibold tracking-tight">Conversations</h3>
          <div className="max-h-[55dvh] space-y-1 overflow-y-auto px-2 pb-3">{result.conversations.map(c => <button key={c.contact} onClick={() => setContact(c.contact)}
            aria-pressed={contact === c.contact} className={"flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left hover:bg-slate-50 " + (contact === c.contact ? "bg-blue-50" : "")}>
            <Avatar name={label(c.contact, c.name)} photo={profiles[c.contact]?.photo} />
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{label(c.contact, c.name)}</span>
            <span className="block truncate text-sm text-slate-600">{c.body}</span><small className="text-xs text-slate-500">{date(c.time)}</small></span>
          </button>)}</div>
        </section>
        {contact ? <ConversationView key={contact} contact={contact} revision={revision} photo={profiles[contact]?.photo} name={label(contact, result.conversations.find(c => c.contact === contact)?.name)} back={() => setContact("")} refresh={() => setRevision(n => n + 1)} />
        : <div className="hidden h-[clamp(20rem,65dvh,46rem)] flex-col items-center justify-center gap-3 text-sm text-slate-500 md:flex"><MessageCircle size={36} className="text-blue-500" />Select a conversation to read and reply.</div>}
      </div>}
  </div>;
}
