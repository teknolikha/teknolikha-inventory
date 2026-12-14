"use client";

/* eslint-disable @next/next/no-img-element */

import { useEffect, useState } from "react";
import { copyText } from "../../lib/customer-link";

// "Pay via GCash" button on a customer invoice link; it opens a popup with the QR and short steps.
// GCash has no public link that fills in the amount, so "Open GCash" copies the amount and opens the app;
// the customer uploads the saved QR there and pastes the amount.

const PLAY_STORE = "https://play.google.com/store/apps/details?id=com.globe.gcash.android";
const APP_STORE = "https://apps.apple.com/ph/app/gcash/id520020791";
// Android: open GCash directly; if it is missing, Chrome goes to its Play Store page instead.
const ANDROID_OPEN = `intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=com.globe.gcash.android;S.browser_fallback_url=${encodeURIComponent(PLAY_STORE)};end`;

type Platform = "android" | "ios" | "desktop";

// Messenger, Facebook, Instagram and other apps show links in their own built-in browser. On Android it cannot
// open other apps: the GCash link ends on a "Web page not available" error. There we guide the customer instead.
const IN_APP_BROWSER = /FBAN|FBAV|FB_IAB|FB4A|FBIOS|Messenger|Instagram|Line\/|TikTok|musical_ly|; wv\)/i;

const amountText = (cents: number) => (cents / 100).toFixed(2);
const peso = (cents: number) => "₱" + (cents / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const gcashBlue = "bg-[#007cff] text-white hover:bg-[#006ae0]";

export function GcashPay({ balance, reference, name, number, qr }: { balance: number; reference: string; name: string; number: string; qr: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" onClick={() => setOpen(true)}
      className={`flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-base font-bold shadow-lg shadow-sky-500/25 ${gcashBlue}`}>
      Pay {peso(balance)} via GCash
    </button>
    {open && <GcashPopup balance={balance} reference={reference} name={name} number={number} qr={qr} onClose={() => setOpen(false)} />}
  </>;
}

function GcashPopup({ balance, reference, name, number, qr, onClose }: { balance: number; reference: string; name: string; number: string; qr: string; onClose: () => void }) {
  const [platform, setPlatform] = useState<Platform>("desktop");
  const [inApp, setInApp] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [copied, setCopied] = useState("");

  useEffect(() => {
    const agent = navigator.userAgent;
    // The phone type is only known in the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInApp(IN_APP_BROWSER.test(agent));
    setPlatform(/android/i.test(agent) ? "android" : /iphone|ipad|ipod/i.test(agent) || (/macintosh/i.test(agent) && navigator.maxTouchPoints > 1) ? "ios" : "desktop");
    // Esc closes; the page behind does not scroll while the popup is open.
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; };
  }, [onClose]);

  async function copy(what: string, text: string) {
    const ok = await copyText(text);
    setCopied(ok ? what : "");
    if (ok) setTimeout(() => setCopied(current => (current === what ? "" : current)), 2500);
  }
  async function openGcash() {
    await copy("amount", amountText(balance));
    if (platform === "android" && inApp) { setBlocked(true); return; }
    window.location.href = platform === "ios" ? APP_STORE : ANDROID_OPEN;
  }

  const phone = platform !== "desktop";
  const chip = "rounded-lg border border-sky-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#005ce6] hover:bg-sky-50";
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4" onClick={onClose}>
    <div role="dialog" aria-modal="true" aria-labelledby="gcash-title" onClick={(event) => event.stopPropagation()}
      className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:max-w-sm sm:rounded-3xl">
      <div className="relative bg-linear-110 from-[#005ce6] to-[#0a8bff] px-5 pb-4 pt-5 text-center text-white">
        <button type="button" aria-label="Close" onClick={onClose} className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-lg leading-none hover:bg-white/25">×</button>
        <h2 id="gcash-title" className="text-sm font-semibold uppercase tracking-wider text-white/85">Pay via GCash</h2>
        <p className="mt-1 text-3xl font-bold">{peso(balance)}</p>
        <p className="mt-0.5 text-xs text-white/80">{reference}</p>
      </div>

      <div className="space-y-4 p-5">
        {qr && <div className="flex flex-col items-center gap-2">
          <img src={qr} alt="GCash QR code" className="h-60 w-60 rounded-xl bg-white object-contain ring-1 ring-slate-200" />
          {phone
            ? <a href={qr} download={`gcash-qr-${reference}.png`} className={chip}>Save QR to phone</a>
            : <p className="text-center text-xs text-slate-500">Scan this with GCash on your phone</p>}
        </div>}

        {phone && <button type="button" onClick={() => void openGcash()} className={`w-full rounded-xl px-4 py-3 text-base font-bold ${gcashBlue}`}>Open GCash</button>}
        {copied === "amount" && <p role="status" className="-mt-2 text-center text-xs font-semibold text-emerald-700">Amount copied. Paste it in GCash.</p>}
        {blocked && <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
          <p className="font-semibold">Messenger can&apos;t open the GCash app from here.</p>
          <p className="mt-1">Tap <b>⋮</b> or <b>⋯</b> at the top right, choose <b>Open in browser</b> (Chrome), then tap <b>Open GCash</b> again.</p>
          <p className="mt-1">Or open GCash yourself: {qr ? <>long-press the QR above to save it, then in GCash tap <b>QR → Upload QR</b>.</> : <>tap <b>Send Money</b> and use the number below.</>}</p>
        </div>}

        <ol className="list-decimal space-y-1 pl-5 text-sm leading-6 text-slate-600">
          {phone && qr ? <li>Save the QR, then in GCash tap <b>QR → Upload QR</b>.</li> : <li>In GCash, tap <b>QR</b> and scan the code{!qr && number ? <>, or <b>Send Money</b> to the number below</> : null}.</li>}
          <li>Pay <b>{peso(balance)}</b> with <b>{reference}</b> as the message.</li>
          <li>Send us the receipt screenshot.</li>
        </ol>

        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1.5 rounded-xl bg-slate-50 px-4 py-3 text-sm">
          {name && <><dt className="text-slate-500">Name</dt><dd className="font-semibold text-slate-900">{name}</dd></>}
          {number && <><dt className="text-slate-500">Number</dt><dd className="flex items-center justify-between gap-2 font-semibold text-slate-900">{number}
            <button type="button" className={chip} onClick={() => void copy("number", number.replace(/\s+/g, ""))}>{copied === "number" ? "Copied" : "Copy"}</button></dd></>}
          <dt className="text-slate-500">Amount</dt><dd className="flex items-center justify-between gap-2 font-semibold text-slate-900">{peso(balance)}
            <button type="button" className={chip} onClick={() => void copy("amount", amountText(balance))}>{copied === "amount" ? "Copied" : "Copy"}</button></dd>
        </dl>
        <p className="text-center text-[11px] text-slate-400">Also works with Maya and bank apps that scan InstaPay QR.</p>
      </div>
    </div>
  </div>;
}
