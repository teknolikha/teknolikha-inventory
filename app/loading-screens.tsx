import type { ReactNode } from "react";

// What people see while waiting: the branded opening screen (whole app) and page outlines (one menu).
// Everything is timed with CSS (see "Loading screens" in globals.css), so the opening screen works before any script loads.

const retryClass = "mt-2 inline-flex min-h-10 items-center rounded-xl bg-brand-strong px-4 text-sm font-semibold text-white hover:opacity-90";

// Appears by itself after 8 seconds.
function SlowNote({ children }: { children: ReactNode }) {
  return <div className="loading-slow text-center text-sm text-slate-600">
    <div className="pb-4"><p>Still loading, your connection may be slow.</p>
    {children}</div>
  </div>;
}

export function OpeningScreen({ path }: { path: string }) {
  return <div className="relative flex min-h-dvh flex-col items-center justify-center px-6">
    <div role="status" className="loading-appear flex flex-col items-center">
      <div className="opening-logo flex h-24 w-24 items-center justify-center rounded-3xl bg-white shadow-lg ring-1 ring-brand/12">
        {/* eslint-disable-next-line @next/next/no-img-element -- a small local SVG */}
        <img src="/teknolikha-logo.svg" alt="" width={64} height={42} fetchPriority="high" className="h-11 w-16 object-contain" />
      </div>
      <p className="mt-5 font-bold text-slate-900">Teknolikha <span className="font-medium text-slate-500">Business Center</span></p>
      <span className="opening-line mt-4 block h-1 w-40 overflow-hidden rounded-full bg-brand-soft" />
      <span className="sr-only">Loading</span>
    </div>
    {/* Placed below the logo without moving it. A plain link reloads even if the scripts never arrived. */}
    <div className="absolute inset-x-6 top-[calc(50%+7.5rem)]">
      <SlowNote><a href={path} className={retryClass}>Try again</a></SlowNote>
    </div>
  </div>;
}

const Bone = ({ className }: { className: string }) => <span className={"bone block " + className} />;
const panel = "rounded-2xl bg-white shadow-sm ring-1 ring-brand/12";
const times = (count: number) => Array.from({ length: count }, (_, index) => index);

function TableShape() {
  return <div className={panel + " overflow-hidden"}>
    <div className="flex gap-6 border-b border-slate-100 px-5 py-4">{times(4).map(i => <Bone key={i} className="h-3 flex-1" />)}</div>
    {times(8).map(row => <div key={row} className="flex items-center gap-6 border-b border-slate-100 px-5 py-4 last:border-0">
      <Bone className="h-4 flex-[2]" /><Bone className="h-4 flex-1" /><Bone className="h-4 flex-1" /><Bone className="h-4 w-12" />
    </div>)}
  </div>;
}

const shapes = {
  rows: () => <TableShape />,
  table: () => <><div className="flex items-end gap-3"><Bone className="h-10 flex-1 rounded-xl" /><Bone className="h-10 w-28 rounded-xl" /></div><TableShape /></>,
  board: () => <>
    <div className={panel + " flex items-center gap-3 p-3"}><Bone className="h-9 flex-1 rounded-xl" /><Bone className="h-9 w-28 rounded-xl" /></div>
    <div className="flex gap-3 overflow-hidden xl:grid xl:grid-cols-5">{[3, 2, 3, 1, 2].map((cards, column) =>
      <div key={column} className="w-[82vw] max-w-sm shrink-0 rounded-2xl bg-slate-100/80 p-2 sm:w-72 xl:w-auto xl:max-w-none">
        <Bone className="mx-1 my-2 h-3 w-24" />
        <div className="grid min-h-28 content-start gap-2 xl:min-h-[55vh]">{times(cards).map(card => <div key={card} className="grid gap-3 rounded-xl bg-white p-3 shadow-sm">
          <Bone className="h-4 w-3/4" /><Bone className="h-3 w-1/2" /><div className="flex justify-between"><Bone className="h-5 w-20" /><Bone className="h-6 w-6 rounded-full" /></div>
        </div>)}</div>
      </div>)}</div>
  </>,
  calendar: () => <>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{times(4).map(i => <div key={i} className={panel + " flex items-center gap-3 p-4"}>
      <Bone className="h-10 w-10 shrink-0 rounded-xl" /><div className="grid flex-1 gap-2"><Bone className="h-3 w-2/3" /><Bone className="h-5 w-1/2" /></div></div>)}</div>
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className={panel + " overflow-hidden"}>
        <div className="border-b border-slate-100 px-5 py-4"><Bone className="h-6 w-40" /></div>
        <div className="grid grid-cols-7">{times(35).map(i => <div key={i} className="h-16 border-b border-r border-slate-100 p-2 sm:h-24"><Bone className="h-4 w-4 rounded-full" /></div>)}</div>
      </div>
      <div className={panel + " grid gap-4 p-5"}><Bone className="h-5 w-32" />{times(4).map(i => <Bone key={i} className="h-4 w-full" />)}</div>
    </div>
  </>,
  closing: () => <>
    <div className={panel + " flex items-center justify-between p-3"}><Bone className="h-9 w-10 rounded-xl" /><Bone className="h-5 w-56 max-w-[50%]" /><Bone className="h-9 w-10 rounded-xl" /></div>
    {times(2).map(i => <div key={i} className={panel + " grid gap-4 p-5"}><Bone className="h-5 w-36" />{times(3).map(row => <div key={row} className="flex justify-between gap-6"><Bone className="h-4 w-1/3" /><Bone className="h-4 w-20" /></div>)}</div>)}
  </>,
};

// Shaped like the page that is opening. `attempt` restarts the 8 seconds after Try again.
export function PageOutline({ shape, label, error, attempt = 0, onRetry }: {
  shape: keyof typeof shapes; label: string; error?: string; attempt?: number; onRetry: () => void;
}) {
  const retry = <button type="button" onClick={onRetry} className={retryClass}>Try again</button>;
  if (error) return <div role="alert" className={panel + " p-6 text-center text-sm text-red-700"}><p>{error}</p>{retry}</div>;
  return <div key={attempt} className="grid">
    <SlowNote>{retry}</SlowNote>
    <p role="status" className="sr-only">Loading {label}…</p>
    <div aria-hidden="true" className="loading-appear grid gap-4">{shapes[shape]()}</div>
  </div>;
}

// A few lines inside a small box, such as the Today panel on the Dashboard.
export function LinesOutline() {
  return <span role="status" className="loading-appear grid gap-3 py-1"><span className="sr-only">Loading…</span>
    <Bone className="h-3.5 w-full" /><Bone className="h-3.5 w-3/4" /></span>;
}
