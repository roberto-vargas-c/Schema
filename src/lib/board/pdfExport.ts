import { HIGHLIGHT_OPACITY, TEXT_BASELINE, TEXT_LINE, markSegs, pageOrder, segsPath, textLines, toFileSpace, type PdfEdits, type PdfMark, type PdfTextMark } from "./pdfEdit";

/** Text drawn as a picture, for letters the PDF's built-in font doesn't have. Sizes are in points. */
export type TextPicture = { png: Uint8Array; w: number; h: number };

/** The file can't be rewritten (it is protected or damaged). */
export class PdfNotEditable extends Error {}

function rgbOf(lib: typeof import("@cantoo/pdf-lib"), color: string) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  return m ? lib.rgb(parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255) : lib.rgb(0, 0, 0);
}

/**
 * Writes the changes made in the editor into a copy of the PDF: pages in their new order (deleted ones left out), turned, with
 * the markup drawn on them as lines and text (not pictures), so it prints sharp. Everything else in the file is kept as it is.
 * `drawText` makes a picture of text the built-in font can't write (anything beyond Western European letters).
 */
export async function writePdfEdits(original: Uint8Array | ArrayBuffer, edits: PdfEdits, drawText?: (m: PdfTextMark) => Promise<TextPicture | null>): Promise<Uint8Array> {
  const lib = await import("@cantoo/pdf-lib");
  let doc: import("@cantoo/pdf-lib").PDFDocument;
  try {
    doc = await lib.PDFDocument.load(original);
  } catch (e) {
    throw new PdfNotEditable(e instanceof Error ? e.message : "The PDF can't be read");
  }
  let pages = doc.getPages();
  const order = pageOrder(pages.length, edits.order);
  if (order.length !== pages.length || order.some((n, i) => n !== i + 1)) {
    // Pages moved or taken out: a new file with only the pages that stay, so a deleted page's contents are really gone.
    const out = await lib.PDFDocument.create();
    const copied = await out.copyPages(doc, order.map((n) => n - 1));
    const byNumber: typeof pages = [];
    copied.forEach((page, i) => { out.addPage(page); byNumber[order[i] - 1] = page; });
    for (const [get, set] of [["getTitle", "setTitle"], ["getAuthor", "setAuthor"], ["getSubject", "setSubject"]] as const) {
      const v = doc[get]();
      if (v) out[set](v);
    }
    doc = out;
    pages = byNumber;
  }
  let font: import("@cantoo/pdf-lib").PDFFont | null = null;

  for (const n of order) {
    const page = pages[n - 1];
    const own = (((page.getRotation().angle % 360) + 360) % 360);
    const turn = edits.turns[n] ?? 0;
    if (turn) page.setRotation(lib.degrees((own + turn) % 360));
    const marks = edits.marks[n];
    if (!marks?.length) continue;

    // What the page already draws may leave its drawing state changed (scaled or flipped): close it off first.
    page.node.wrapContentStreams(doc.context.register(doc.context.stream("q\n")), doc.context.register(doc.context.stream("\nQ\n")));
    // The part of the page that shows: its crop box, within its media box.
    const media = page.getMediaBox(), crop = page.getCropBox();
    const x0 = Math.max(media.x, crop.x), y0 = Math.max(media.y, crop.y);
    const x1 = Math.min(media.x + media.width, crop.x + crop.width), y1 = Math.min(media.y + media.height, crop.y + crop.height);
    const at = toFileSpace(x1 > x0 && y1 > y0 ? { x0, y0, x1, y1, rotate: own } : { x0: media.x, y0: media.y, x1: media.x + media.width, y1: media.y + media.height, rotate: own });
    // drawSvgPath reads y downwards from its origin: hand it the file's coordinates with y negated.
    const path = (segs: Parameters<typeof segsPath>[0]) => segsPath(segs, (x, y) => { const [ux, uy] = at(x, y); return [ux, -uy]; });
    page.pushOperators(lib.setLineJoin(lib.LineJoinStyle.Round));

    for (const m of marks) {
      const color = rgbOf(lib, m.color);
      if (m.kind === "text") {
        font ??= await doc.embedFont(lib.StandardFonts.Helvetica);
        const lines = textLines(m);
        if (lines.every((l) => canWrite(font!, l))) {
          lines.forEach((line, i) => {
            if (!line) return;
            const [x, y] = at(m.x, m.y + m.size * (TEXT_BASELINE + TEXT_LINE * i));
            page.drawText(line, { x, y, size: m.size, font: font!, color, rotate: lib.degrees(own) });
          });
        } else {
          const pic = await drawText?.(m);
          if (!pic) continue;
          const image = await doc.embedPng(pic.png);
          const [x, y] = at(m.x, m.y + pic.h);
          page.drawImage(image, { x, y, width: pic.w, height: pic.h, rotate: lib.degrees(own) });
        }
        continue;
      }
      const segs = markSegs(m);
      const hl = isHighlight(m);
      page.drawSvgPath(path(segs.stroke), {
        x: 0, y: 0, borderColor: color, borderWidth: m.size, borderLineCap: hl ? lib.LineCapStyle.Butt : lib.LineCapStyle.Round,
        ...(hl && { borderOpacity: HIGHLIGHT_OPACITY, blendMode: lib.BlendMode.Multiply }),
      });
      if (segs.fill) page.drawSvgPath(path(segs.fill), { x: 0, y: 0, color, borderWidth: 0 });
    }
  }
  return doc.save();
}

const isHighlight = (m: PdfMark) => m.kind === "pen" && !!m.hl;

/** Whether the built-in font has every letter of the text (Western European letters and common punctuation). */
export function canWrite(_font: unknown, text: string) {
  return /^[\x20-\x7E\xA0-\xFF€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/.test(text);
}
