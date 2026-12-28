"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Popover } from "radix-ui";
import { AlarmClock, Bell, CheckCheck, FileText, PackageX, SquareKanban, Wallet } from "lucide-react";

// The bell in the top bar: new card assignments for everyone, invoice and payment news for admins.
// Checks every 30 seconds and whenever the tab comes back into view.

type Notification = { id: string; kind: string; title: string; body: string; view: string; ref: string | null; actorName: string; readAt: string | null; createdAt: string };
// New notifications arrive through live updates (refreshKey); this slower check also starts the scheduled reminders.
const CHECK_EVERY = 5 * 60_000;
const ICONS: Record<string, { icon: typeof Bell; color: string }> = {
  assignment: { icon: SquareKanban, color: "bg-brand-tint text-brand-strong" },
  payment: { icon: Wallet, color: "bg-emerald-50 text-emerald-700" },
  invoice: { icon: FileText, color: "bg-sky-50 text-sky-700" },
  reminder: { icon: AlarmClock, color: "bg-amber-50 text-amber-700" },
  stock: { icon: PackageX, color: "bg-rose-50 text-rose-700" },
};

function ago(value: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return minutes + " min ago";
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours + (hours === 1 ? " hour ago" : " hours ago");
  return new Date(value).toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" });
}

export function NotificationBell({ refreshKey, onOpen }: { refreshKey: string; onOpen: (view: string, ref: string | null) => void }) {
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const title = useRef<string | null>(null);

  const apply = (result: { notifications?: Notification[]; unread?: number }) => {
    setItems(result.notifications ?? []);
    setUnread(result.unread ?? 0);
  };
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (response.ok) apply(await response.json());
    } catch { /* offline: try again next round */ }
  }, []);
  async function send(payload: Record<string, unknown>) {
    try {
      const response = await fetch("/api/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (response.ok) apply(await response.json());
    } catch { /* keeps the current list */ }
  }

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const timer = setInterval(() => { if (document.visibilityState === "visible") void load(); }, CHECK_EVERY);
    const back = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", back);
    return () => { clearTimeout(first); clearInterval(timer); document.removeEventListener("visibilitychange", back); };
    // A new refreshKey checks again right away.
  }, [load, refreshKey]);

  // "(3) Teknolikha…" in the browser tab while something is unread.
  useEffect(() => {
    title.current ??= document.title.replace(/^\(\d+\+?\)\s*/, "");
    document.title = unread ? `(${unread > 99 ? "99+" : unread}) ${title.current}` : title.current;
  }, [unread]);

  function choose(item: Notification) {
    setOpen(false);
    if (!item.readAt) void send({ action: "read", ids: [item.id] });
    onOpen(item.view, item.ref);
  }

  return <Popover.Root open={open} onOpenChange={next => { setOpen(next); if (next) void load(); }}>
    <Popover.Trigger asChild>
      <button type="button" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        className="relative flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white hover:text-slate-900 data-[state=open]:bg-white">
        <Bell size={20} />
        {unread > 0 && <span className="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-paper">{unread > 99 ? "99+" : unread}</span>}
      </button>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content align="end" sideOffset={8} collisionPadding={12}
        className="z-50 w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <h2 className="font-bold text-slate-900">Notifications</h2>
          {unread > 0 && <button type="button" onClick={() => void send({ action: "readAll" })} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand hover:bg-brand-tint"><CheckCheck size={14} /> Mark all as read</button>}
        </div>
        {items.length ? <ul className="max-h-[min(28rem,70vh)] overflow-y-auto">{items.map(item => {
          const { icon: Icon, color } = ICONS[item.kind] ?? ICONS.invoice;
          return <li key={item.id}>
            <button type="button" onClick={() => choose(item)} className={`flex w-full items-start gap-3 border-b border-slate-50 px-4 py-3 text-left transition hover:bg-slate-50 ${item.readAt ? "" : "bg-brand-tint/40"}`}>
              <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${color}`}><Icon size={15} /></span>
              <span className="min-w-0 flex-1">
                <span className={`block text-sm ${item.readAt ? "font-medium text-slate-700" : "font-bold text-slate-900"}`}>{item.title}</span>
                {item.body && <span className="mt-0.5 line-clamp-2 block text-xs text-slate-500">{item.body}</span>}
                <span className="mt-1 block text-[11px] text-slate-400">{ago(item.createdAt)}</span>
              </span>
              {!item.readAt && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-brand" aria-label="Unread" />}
            </button>
          </li>;
        })}</ul> : <p className="px-4 py-10 text-center text-sm text-slate-400">No notifications yet.</p>}
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
