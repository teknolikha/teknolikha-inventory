export async function loadDocumentLogo(url: string): Promise<string | undefined> {
  const image = new Image();
  image.crossOrigin = "anonymous";
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(undefined), 3500);
    image.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 160;
        const ctx = canvas.getContext("2d");
        if (!ctx || !image.naturalWidth || !image.naturalHeight) return resolve(undefined);
        const scale = 160 / Math.max(image.naturalWidth, image.naturalHeight);
        const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
        ctx.drawImage(image, (160 - width) / 2, (160 - height) / 2, width, height);
        resolve(canvas.toDataURL("image/png"));
      } catch {
        resolve(undefined);
      }
    };
    image.onerror = () => { window.clearTimeout(timer); resolve(undefined); };
    image.src = url || "/teknolikha-logo.svg";
  });
}

export function showPrintablePdf(popup: Window, blob: Blob, title: string) {
  if (popup.closed) return;
  const doc = popup.document;
  doc.title = title;
  doc.body.style.cssText = "margin:0;height:100vh;display:flex;flex-direction:column;background:#fff";
  const frame = doc.createElement("iframe");
  const url = URL.createObjectURL(blob);
  const print = () => {
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } catch {
      // The native PDF toolbar remains available in browsers that restrict scripted printing.
    }
  };
  frame.title = title;
  frame.style.cssText = "width:100%;flex:1;border:0";
  frame.addEventListener("load", print, { once: true });
  frame.src = url;
  doc.body.replaceChildren(frame);
  popup.addEventListener("pagehide", () => URL.revokeObjectURL(url), { once: true });
}
