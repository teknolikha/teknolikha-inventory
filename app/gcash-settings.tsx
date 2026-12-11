"use client";

/* eslint-disable @next/next/no-img-element */

import { useState } from "react";

type GcashFields = { gcashName: string; gcashNumber: string; gcashQr: string };

const inputClass = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/15";

// Shrinks a QR screenshot to at most 720px and keeps it as a PNG data URL (crisp edges, small file).
async function qrPicture(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 720 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas");
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const png = canvas.toDataURL("image/png");
  return png.length <= 650_000 ? png : canvas.toDataURL("image/jpeg", 0.9);
}

// GCash details shown to customers on invoice links ("Pay via GCash"). Saved with the organization profile.
export function GcashSettings({ value, onChange }: { value: GcashFields; onChange: (patch: Partial<GcashFields>) => void }) {
  const [error, setError] = useState("");
  async function pick(file: File | undefined) {
    if (!file) return;
    setError("");
    if (!file.type.startsWith("image/")) return setError("Choose a picture (PNG or JPG) of your GCash QR.");
    try {
      onChange({ gcashQr: await qrPicture(file) });
    } catch {
      setError("That picture could not be read. Try a PNG or JPG screenshot.");
    }
  }
  return <div className="space-y-3 rounded-xl border border-sky-100 bg-sky-50/50 p-4">
    <div>
      <p className="text-sm font-bold text-slate-900">GCash payments</p>
      <p className="mt-0.5 text-xs leading-5 text-slate-500">Customers see a “Pay via GCash” box with this QR on invoice links that still have a balance. Leave the QR and number empty to hide it.</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block text-sm"><span className="mb-1.5 block font-semibold text-slate-700">GCash account name <span className="font-normal text-slate-400">(optional)</span></span>
        <input className={inputClass} value={value.gcashName} onChange={(event) => onChange({ gcashName: event.target.value })} placeholder="e.g. TE*****A L." /></label>
      <label className="block text-sm"><span className="mb-1.5 block font-semibold text-slate-700">GCash number <span className="font-normal text-slate-400">(optional, shown to customers)</span></span>
        <input className={inputClass} inputMode="tel" value={value.gcashNumber} onChange={(event) => onChange({ gcashNumber: event.target.value })} placeholder="09XX XXX XXXX" /></label>
    </div>
    <div className="flex flex-wrap items-center gap-4">
      {value.gcashQr
        ? <img src={value.gcashQr} alt="GCash QR" className="h-32 w-32 rounded-lg bg-white object-contain ring-1 ring-slate-200" />
        : <div className="flex h-32 w-32 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white px-3 text-center text-xs text-slate-400">No QR yet</div>}
      <div className="space-y-2 text-sm">
        <label className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50">
          {value.gcashQr ? "Replace QR picture" : "Upload GCash QR"}
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => { void pick(event.target.files?.[0]); event.target.value = ""; }} />
        </label>
        {value.gcashQr && <button type="button" className="block text-xs font-semibold text-rose-600 hover:underline" onClick={() => onChange({ gcashQr: "" })}>Remove QR</button>}
        <p className="max-w-xs text-xs leading-5 text-slate-500">In GCash, open <b>Profile → My QR Codes</b> (or <b>Receive → QR</b>), save it as a picture, then upload it here. Click <b>Save organization profile</b> after.</p>
      </div>
    </div>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </div>;
}
