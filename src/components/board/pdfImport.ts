"use client";

import { pageText, type PdfTextRun } from "@/lib/board/pdfText";

export type RenderedPage = { blob: Blob; page: number; widthPt: number; heightPt: number };

const MAX_PAGES = 30;
const TARGET_PX = 4000; // longest side of each rendered sheet

/** Render each PDF page to a high-resolution PNG in the browser using pdf.js. */
/** `targetPx` is the longest side of each page, or a function of the page count that returns it. */
export async function renderPdf(file: File, onProgress?: (done: number, total: number) => void, targetPx: number | ((pages: number) => number) = TARGET_PX): Promise<RenderedPage[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const total = Math.min(doc.numPages, MAX_PAGES);
  const side = typeof targetPx === "function" ? targetPx(total) : targetPx;
  const out: RenderedPage[] = [];
  for (let n = 1; n <= total; n++) {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 }); // 1 unit = 1 PDF point
    const scale = Math.min(6, side / Math.max(base.width, base.height));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    // Full-resolution sheets stay lossless; smaller ones are compressed.
    let blob = side >= TARGET_PX
      ? await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"))
      : await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.85));
    if (!blob || blob.size > 24 * 1024 * 1024) blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
    if (!blob) throw new Error(`Could not render page ${n}`);
    out.push({ blob, page: n, widthPt: base.width, heightPt: base.height });
    onProgress?.(n, total);
    page.cleanup();
  }
  await task.destroy();
  return out;
}

/** An open PDF whose pages are rendered one at a time, when they're needed. */
export type OpenPdf = {
  numPages: number;
  /** Page sizes in PDF points, from page 1. */
  sizes: { w: number; h: number }[];
  /** Renders one page (from 1) with its longest side `side` pixels: lossless at full size, compressed below it. */
  render: (page: number, side: number) => Promise<Blob>;
  /** Renders one page to a picture address for showing right away (not uploaded). */
  preview: (page: number, side: number) => Promise<string>;
  /** One page's text in reading order ("" for a page that is only a picture). Nothing is drawn. */
  text: (page: number) => Promise<string>;
  /** One page as a small JPEG in base64, for the AI to read a page that has no text. */
  jpeg: (page: number, side: number) => Promise<string>;
  destroy: () => void;
};

/** Opens a PDF and reads its page sizes (cheap: no page is drawn). Reads at most `maxPages` pages. */
export async function openPdf(data: ArrayBuffer | Uint8Array, maxPages = Infinity): Promise<OpenPdf> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: data instanceof Uint8Array ? data : new Uint8Array(data) });
  const doc = await task.promise;
  const sizes: { w: number; h: number }[] = [];
  for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
    const page = await doc.getPage(n);
    const v = page.getViewport({ scale: 1 });
    sizes.push({ w: v.width, h: v.height });
  }
  // One page is drawn at a time, so a long document never holds many big canvases at once.
  let queue: Promise<unknown> = Promise.resolve();
  const draw = (n: number, side: number) => {
    const run = queue.then(async () => {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(6, side / Math.max(base.width, base.height)) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      page.cleanup();
      return canvas;
    });
    queue = run.catch(() => undefined);
    return run;
  };
  const toBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob | null>((r) => c.toBlob(r, type, q));
  return {
    numPages: doc.numPages,
    sizes,
    async render(n, side) {
      const canvas = await draw(n, side);
      let blob = side >= TARGET_PX ? await toBlob(canvas, "image/png") : await toBlob(canvas, "image/webp", 0.85);
      if (!blob || blob.size > 24 * 1024 * 1024) blob = await toBlob(canvas, "image/jpeg", 0.9);
      canvas.width = canvas.height = 0;
      if (!blob) throw new Error(`Could not render page ${n}`);
      return blob;
    },
    async preview(n, side) {
      const canvas = await draw(n, side);
      const blob = await toBlob(canvas, "image/webp", 0.85);
      canvas.width = canvas.height = 0;
      if (!blob) throw new Error(`Could not render page ${n}`);
      return URL.createObjectURL(blob);
    },
    async text(n) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      page.cleanup();
      return pageText(content.items as PdfTextRun[]);
    },
    async jpeg(n, side) {
      const canvas = await draw(n, side);
      const url = canvas.toDataURL("image/jpeg", 0.72);
      canvas.width = canvas.height = 0;
      const data = url.slice(url.indexOf(",") + 1);
      if (!data) throw new Error(`Could not render page ${n}`);
      return data;
    },
    destroy: () => void task.destroy(),
  };
}
