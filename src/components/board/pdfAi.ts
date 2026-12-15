"use client";

import {
  fitPages, isFull, withoutText, PDF_AI_MAX_PICTURES, PDF_AI_PICTURE_SIDE, type PdfAiInput, type PdfPagePicture, type PdfPageText,
} from "@/lib/board/pdfText";
import type { OpenPdf } from "./pdfImport";
import { tr } from "@/lib/i18n";

/** Thrown when the person stops the reading of a PDF. */
export class PdfAiStopped extends Error {}

/**
 * Reads a PDF for the AI: the text of its pages, as much as fits in one request. A PDF with no text (a scan, or one whose pages
 * were turned into pictures to make it smaller) gives pictures of its first pages instead, which the AI reads by looking.
 * `stopped` is asked between pages; when it says yes, PdfAiStopped is thrown.
 */
export async function readPdfForAi(pdf: OpenPdf, name: string, onProgress?: (msg: string) => void, stopped?: () => boolean): Promise<PdfAiInput> {
  const count = Math.min(pdf.numPages, pdf.sizes.length || pdf.numPages);
  const texts: PdfPageText[] = [];
  let full = false;
  for (let n = 1; n <= count; n++) {
    if (stopped?.()) throw new PdfAiStopped();
    if (n === 1 || n % 5 === 0) onProgress?.(tr("Reading page {n} of {count}…", { n, count }));
    texts.push({ page: n, text: await pdf.text(n).catch(() => "") });
    if (n % 10 === 0 && isFull(texts)) { full = n < count; break; }
  }
  if (!withoutText(texts.map((t) => t.text))) {
    const fit = fitPages(texts);
    return { name, totalPages: pdf.numPages, pages: fit.pages, pictures: [], cut: fit.cut || full || count < pdf.numPages };
  }
  const shown = Math.min(count, PDF_AI_MAX_PICTURES);
  const pictures: PdfPagePicture[] = [];
  for (let n = 1; n <= shown; n++) {
    if (stopped?.()) throw new PdfAiStopped();
    onProgress?.(tr("No text in this PDF: taking a picture of page {n} of {count}…", { n, count: shown }));
    pictures.push({ page: n, data: await pdf.jpeg(n, PDF_AI_PICTURE_SIDE) });
  }
  return { name, totalPages: pdf.numPages, pages: [], pictures, cut: shown < pdf.numPages };
}

/** Sends a PDF read by readPdfForAi to the board's AI route and returns what it answers. */
export async function askAboutPdf<T>(boardId: string, q: string, action: "pdf-summary" | "pdf-deck", input: PdfAiInput, more: Record<string, unknown> = {}): Promise<T> {
  const { name, totalPages, pages, pictures } = input;
  const res = await fetch(`/api/boards/${boardId}/ai${q}`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, pdf: { name: name.slice(0, 300), totalPages, pages, pictures }, ...more }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data.error && tr(data.error)) ?? tr("Something went wrong"));
  return data as T;
}

/** What to tell the person about how much of the PDF the AI read; "" when it read all of it as text. */
export function pdfReadNote(input: PdfAiInput): string {
  if (input.pictures.length) {
    return input.cut
      ? tr("This PDF has no text, so Claude looked at pictures of its first {n} pages (of {total}).", { n: input.pictures.length, total: input.totalPages })
      : tr("This PDF has no text, so Claude looked at pictures of its pages.");
  }
  return input.cut ? tr("The PDF is long: Claude read up to page {n} of {total}.", { n: input.pages[input.pages.length - 1]?.page ?? 0, total: input.totalPages }) : "";
}
