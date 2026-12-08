"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { AppSnapshot } from "../lib/invoice-data";
import { defaultTemplate, savedTemplate, templateSchema, type DocumentKind, type PdfTemplate } from "../lib/pdf-template";
import { loadDocumentLogo } from "../lib/document-print";

type Props = {
  organization: AppSnapshot["organization"];
  admin: boolean;
  busy: boolean;
  onSave: (kind: DocumentKind, template: PdfTemplate) => Promise<boolean>;
};
const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900";
const button = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50";

function TemplateForm({ kind, organization, admin, busy, onSave }: Props & { kind: DocumentKind }) {
  const saved = savedTemplate(kind, organization.pdfTemplates);
  const [defaults, setDefaults] = useState(saved);
  const [version, setVersion] = useState(0);
  const [preview, setPreview] = useState("");
  const [status, setStatus] = useState("");
  const [working, setWorking] = useState(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const action = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value;
    const form = new FormData(event.currentTarget);
    const values = admin ? Object.fromEntries(form) : saved;
    const result = templateSchema.safeParse(admin ? { ...values,
      size: Number(form.get("size")), showLogo: form.has("showLogo"),
      ...Object.fromEntries(["top", "bottom", "left", "right"].map(side => [side, Number(form.get(side))])),
    } : saved);
    if (!result.success) { setStatus("Check the font size, margins and terms."); return; }
    setStatus(""); setWorking(true);
    try {
      if (action === "save" && admin) {
        const ok = await onSave(kind, result.data);
        if (mounted.current) setStatus(ok ? kind + " template saved." : "Could not save the template.");
      } else {
        const [{ buildDocumentPdf }, logo] = await Promise.all([import("../lib/document-pdf"),
          result.data.showLogo ? loadDocumentLogo(organization.logoUrl) : Promise.resolve(undefined)]);
        const pdf = buildDocumentPdf(kind, {
          date: "2026-12-08", dueDate: "2027-01-07", number: "SAMPLE-001", subject: "Custom printing order",
          terms: result.data.terms, subtotal: 250000, discountType: "none", discountValue: 0,
          total: 250000, paidAmount: kind === "Invoice" ? 50000 : undefined,
        }, organization, { name: "Sample customer", contactName: "", billingAddress: "", tin: "" },
        [{ itemName: "Printed shirts", description: "Front print, assorted sizes", quantity: 10, unit: "pcs", unitPrice: 25000, amount: 250000 }], logo, result.data);
        if (mounted.current) setPreview(URL.createObjectURL(pdf.output("blob")));
      }
    } catch { if (mounted.current) setStatus("Unable to prepare the template. Please try again."); }
    finally { if (mounted.current) setWorking(false); }
  }

  return <form onSubmit={submit} className="mt-4 space-y-4" onChange={() => { setPreview(""); setStatus(""); }}>
    <fieldset key={version} disabled={!admin || working || busy} className="grid gap-4 text-sm font-medium sm:grid-cols-3">
      <label>Paper size<select className={input} name="paper" defaultValue={defaults.paper}><option value="a5">A5</option><option value="a4">A4</option><option value="letter">US Letter</option></select></label>
      <label>PDF font<select className={input} name="font" defaultValue={defaults.font}><option value="helvetica">Helvetica</option><option value="times">Times</option><option value="courier">Courier</option></select></label>
      <label>Base font size (pt)<input className={input} type="number" name="size" min={7} max={14} step={0.1} defaultValue={defaults.size} required /></label>
      {([["labelColor", "Label color"], ["textColor", "Text color"], ["tableFill", "Table header background"]] as const).map(([key, title]) =>
        <label key={key}>{title}<input className={input + " h-10 cursor-pointer p-1"} type="color" name={key} defaultValue={defaults[key]} /></label>)}
      <fieldset className="grid grid-cols-2 gap-3 sm:col-span-3 sm:grid-cols-4"><legend className="mb-2 font-semibold">Page margins (cm)</legend>
        {(["top", "bottom", "left", "right"] as const).map(side => <label className="capitalize" key={side}>{side}<input aria-label={side + " margin in centimeters"} className={input} type="number" name={side} min="0" max="2.5" step="0.01" required defaultValue={defaults[side]} /></label>)}
      </fieldset>
      <label className="flex items-center gap-2"><input type="checkbox" name="showLogo" defaultChecked={defaults.showLogo} />Show company logo</label>
      <label className="sm:col-span-3">Terms &amp; conditions<textarea className={input} name="terms" rows={3} maxLength={1000} defaultValue={defaults.terms} /><span className="mt-1 block text-xs font-normal text-slate-500">Filled in on every new document. You can still change it per order.</span></label>
    </fieldset>
    <div className="flex flex-wrap gap-2">
      <button type="submit" value="preview" disabled={working || busy} className={button}>Preview sample PDF</button>
      {admin && <><button type="submit" value="save" disabled={working || busy} className={button + " !border-neutral-900 !bg-neutral-900 text-white"}>Save template</button>
        <button type="button" disabled={working || busy} className={button} onClick={() => { setDefaults(defaultTemplate(kind)); setVersion(v => v + 1); setPreview(""); setStatus("Defaults loaded. Save to apply them."); }}>Restore defaults</button></>}
    </div>
    {status && <p role="status" className="text-sm">{status}</p>}
    {preview && <div className="space-y-2"><a className="text-sm font-semibold underline" href={preview} target="_blank" rel="noreferrer">Open sample PDF</a><iframe className="hidden h-[65vh] w-full rounded-lg border sm:block" title={kind + " template preview"} src={preview} /></div>}
  </form>;
}

export function PdfTemplateSettings(props: Props) {
  const [kind, setKind] = useState<DocumentKind>("Invoice");
  return <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70 sm:p-6 xl:col-span-2">
    <h2 className="font-bold text-slate-900">PDF template properties</h2>
    <p className="mt-1 text-sm text-slate-500">Choose a document to customize its PDF and print layout.</p>
    <div className="mt-4 inline-flex gap-1 rounded-xl bg-slate-100 p-1">{(["Invoice", "Quote"] as const).map(value =>
      <button type="button" key={value} aria-pressed={value === kind} className={"rounded-lg px-4 py-2 text-sm font-semibold " + (kind === value ? "bg-white shadow-sm" : "")} onClick={() => setKind(value)}>{value}</button>)}</div>
    <TemplateForm key={kind} {...props} kind={kind} />
  </section>;
}
