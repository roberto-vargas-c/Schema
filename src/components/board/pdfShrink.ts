// Makes a PDF over the board's upload limit fit, in the browser: each page is drawn with pdf.js and saved as a JPEG in a new PDF,
// at the best quality that fits. The text in it becomes part of the pictures. Loaded on demand, like the video one.
import { tr } from "@/lib/i18n";
import { MIN_PAGE_BYTES, SHRINK_STEPS, jpegPdf, nextStep, pageScale, shrinkBudget, shrinkMaxPages, type JpegPage } from "@/lib/board/pdfWrite";

/** How many pages will be redrawn, or why the PDF can't be made smaller here. */
export type PdfShrinkPlan = { ok: true; pages: number } | { ok: false; reason: string };

async function open(file: Blob) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  return { task, doc: await task.promise };
}

/** Opens the PDF and counts its pages, without drawing any. */
export async function planPdfShrink(file: Blob, maxBytes: number): Promise<PdfShrinkPlan> {
  let opened: Awaited<ReturnType<typeof open>>;
  try {
    opened = await open(file);
  } catch (e) {
    if (e instanceof Error && e.name === "PasswordException") return { ok: false, reason: tr("it's protected with a password") };
    return { ok: false, reason: tr("it couldn't be read") };
  }
  const pages = opened.doc.numPages;
  void opened.task.destroy();
  if (shrinkBudget(maxBytes, pages) / pages < MIN_PAGE_BYTES) {
    return { ok: false, reason: tr("it has too many pages to fit (PDFs up to about {max} pages can be made smaller)", { max: shrinkMaxPages(maxBytes) }) };
  }
  return { ok: true, pages };
}

/** Redraws every page as a picture so the PDF fits under `maxBytes`, at the sharpest step that does. */
export async function shrinkPdf(file: File, maxBytes: number, onProgress: (page: number, total: number) => void): Promise<File> {
  const { task, doc } = await open(file);
  try {
    const total = doc.numPages;
    const budget = shrinkBudget(maxBytes, total);
    const draw = async (n: number, step: number): Promise<JpegPage> => {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: pageScale(base.width, base.height, SHRINK_STEPS[step].side) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      page.cleanup();
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", SHRINK_STEPS[step].quality));
      canvas.width = canvas.height = 0;
      if (!blob) throw new Error(tr("Page {n} couldn't be drawn", { n }));
      return { jpeg: new Uint8Array(await blob.arrayBuffer()), widthPt: base.width, heightPt: base.height };
    };

    // Three pages spread over the document tell which step is likely to fit, before every page is drawn.
    const sample = [...new Set([1, Math.ceil(total / 2), total])];
    let step = 0;
    let drawn = new Map<number, JpegPage>();
    onProgress(0, total);
    for (;;) {
      drawn = new Map();
      let bytes = 0;
      for (const n of sample) { const p = await draw(n, step); drawn.set(n, p); bytes += p.jpeg.byteLength; }
      const estimate = (bytes / sample.length) * total;
      if (estimate <= budget || step === SHRINK_STEPS.length - 1) break;
      step = Math.min(nextStep(step, estimate, budget), SHRINK_STEPS.length - 1);
    }

    // Then all of them; if the rest turned out heavier than the ones measured, one step down and again.
    while (step < SHRINK_STEPS.length) {
      const pages: JpegPage[] = [];
      let bytes = 0;
      for (let n = 1; n <= total && bytes <= budget; n++) {
        const p = drawn.get(n) ?? await draw(n, step);
        pages.push(p);
        bytes += p.jpeg.byteLength;
        onProgress(n, total);
      }
      if (bytes <= budget) {
        const out = new File(jpegPdf(pages) as BlobPart[], file.name || "document.pdf", { type: "application/pdf" });
        if (out.size <= maxBytes) return out;
      }
      step = nextStep(step, (bytes / pages.length) * total, budget);
      drawn = new Map();
    }
    throw new Error(tr("its pages are too heavy to fit, even at the lowest quality"));
  } finally {
    void task.destroy();
  }
}
