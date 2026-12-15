"use client";

import { TEXT_BASELINE, TEXT_LINE, textLines, type PdfTextMark } from "@/lib/board/pdfEdit";
import type { TextPicture } from "@/lib/board/pdfExport";

/** Dots per point: text drawn as a picture stays sharp in print. */
const DENSITY = 4;

/** Text markup as a see-through picture, for writing systems the PDF's built-in font can't write (Greek, Cyrillic, Chinese…). */
export async function textPicture(m: PdfTextMark): Promise<TextPicture | null> {
  const lines = textLines(m);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const font = `${m.size * DENSITY}px Helvetica, Arial, sans-serif`;
  ctx.font = font;
  const w = Math.max(1, ...lines.map((l) => ctx.measureText(l).width / DENSITY)) + m.size * 0.2;
  const h = lines.length * m.size * TEXT_LINE + m.size * 0.2;
  // Very large notes are drawn coarser, so the picture stays a reasonable size.
  const k = Math.min(DENSITY, 4096 / Math.max(w, h));
  canvas.width = Math.ceil(w * k);
  canvas.height = Math.ceil(h * k);
  ctx.font = `${m.size * k}px Helvetica, Arial, sans-serif`;
  ctx.fillStyle = m.color;
  lines.forEach((line, i) => ctx.fillText(line, 0, m.size * (TEXT_BASELINE + TEXT_LINE * i) * k));
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!blob) return null;
  return { png: new Uint8Array(await blob.arrayBuffer()), w, h };
}
