import { Dialog } from "radix-ui";
import type { ReactNode } from "react";

export function EntryPopup({ title, busy, onClose, children }: {
  title: string;
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[60] bg-slate-950/40" />
      <Dialog.Content aria-describedby={undefined} className="fixed left-1/2 top-1/2 z-[61] max-h-[90dvh] w-[min(32rem,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between gap-4">
          <Dialog.Title className="text-lg font-bold">{title}</Dialog.Title>
          <Dialog.Close disabled={busy} className="rounded-lg px-2 py-1 text-sm">Close</Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
