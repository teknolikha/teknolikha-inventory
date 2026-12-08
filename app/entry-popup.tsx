import { Dialog } from "radix-ui";
import type { ReactNode } from "react";

export function EntryPopup({ title, busy, onClose, children, wide = false }: {
  title: string;
  wide?: boolean;
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[60] bg-slate-950/40 animate-in fade-in duration-200" />
      <Dialog.Content aria-describedby={undefined} className={`entry-dialog fixed inset-x-0 bottom-0 z-[61] mx-auto flex max-h-[100dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl animate-in fade-in slide-in-from-bottom-8 duration-300 ease-out sm:slide-in-from-bottom-0 sm:zoom-in-95 sm:duration-200sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[92dvh] sm:w-[94vw] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`}>
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-4 py-2 sm:px-5">
          <Dialog.Title className="min-w-0 break-words text-lg font-bold">{title}</Dialog.Title>
          <Dialog.Close disabled={busy} className="min-h-11 shrink-0 rounded-lg px-3 text-sm">Close</Dialog.Close>
        </div>
        <div className="entry-dialog-body min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5">{children}</div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
