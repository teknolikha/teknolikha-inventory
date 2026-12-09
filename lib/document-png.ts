// Turns a generated PDF into one PNG image (pages stacked top to bottom), so the
// image always matches the PDF exactly.
const DPI = 200;
const PAGE_GAP = 24; // pixels between pages

export async function pdfToPng(data: ArrayBuffer): Promise<Blob> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data });
  try {
    const doc = await task.promise;
    const pages: HTMLCanvasElement[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: DPI / 72 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport, background: "#ffffff" }).promise;
      pages.push(canvas);
    }
    const out = document.createElement("canvas");
    out.width = Math.max(...pages.map(p => p.width));
    out.height = pages.reduce((sum, p) => sum + p.height, 0) + PAGE_GAP * (pages.length - 1);
    const ctx = out.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available");
    ctx.fillStyle = "#d4d4d4"; // shows where one page ends and the next begins
    ctx.fillRect(0, 0, out.width, out.height);
    let y = 0;
    for (const page of pages) {
      ctx.drawImage(page, 0, y);
      y += page.height + PAGE_GAP;
    }
    return await new Promise<Blob>((resolve, reject) => out.toBlob(b => (b ? resolve(b) : reject(new Error("PNG export failed"))), "image/png"));
  } finally {
    await task.destroy();
  }
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
