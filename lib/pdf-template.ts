import { z } from "zod";

export type DocumentKind = "Invoice" | "Quote";
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const margin = z.number().min(0).max(2.5);
export const defaultTerms = "Please review the printed proof before production.";
export const templateSchema = z.object({
  paper: z.enum(["a5", "a4", "letter"]),
  font: z.enum(["helvetica", "times", "courier"]),
  size: z.number().min(7).max(14),
  labelColor: color, textColor: color, tableFill: color,
  top: margin, right: margin, bottom: margin, left: margin,
  showLogo: z.boolean(),
  terms: z.string().max(1000).default(defaultTerms),
});
export type PdfTemplate = z.infer<typeof templateSchema>;
export type PdfTemplates = Partial<Record<DocumentKind, PdfTemplate>>;
export function defaultTemplate(kind: DocumentKind): PdfTemplate {
  return { paper: kind === "Invoice" ? "a5" : "a4", font: "helvetica", size: 8.5,
    labelColor: "#202020", textColor: "#262626", tableFill: "#ffffff",
    top: 1, right: 1.5, bottom: 1.5, left: 1.5, showLogo: true, terms: defaultTerms };
}
export function savedTemplate(kind: DocumentKind, saved?: PdfTemplates | null) {
  const result = templateSchema.safeParse(saved?.[kind]);
  return result.success ? result.data : defaultTemplate(kind);
}
