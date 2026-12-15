// Writes a PDF whose pages are JPEG pictures, and the steps a heavy PDF is taken down by until it fits the upload limit.
// No DOM here, so it runs in tests; the pages are drawn in pdfShrink.ts.

/** One page: a JPEG as it is, shown edge to edge on a page of this size in PDF points. */
export type JpegPage = { jpeg: Uint8Array; widthPt: number; heightPt: number };

/** Pixel size and channels of a JPEG, read from its frame header. */
export function jpegInfo(b: Uint8Array): { width: number; height: number; channels: number } {
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new Error("Not a JPEG");
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    // Markers without a length: restart markers, start and end of image.
    if ((m >= 0xd0 && m <= 0xd9) || m === 0x01) { i += 2; continue; }
    const len = (b[i + 2] << 8) | b[i + 3];
    // Start of frame (every kind but the tables that share the range).
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8], channels: b[i + 9] };
    }
    i += 2 + len;
  }
  throw new Error("JPEG has no frame header");
}

const num = (n: number) => String(Math.round(n * 100) / 100);

/** Bytes the PDF adds around the pictures of `pages` pages (a little over what it really is). */
export const pdfOverhead = (pages: number) => 1024 + pages * 512;

/** The PDF as pieces for a Blob: one picture per page, each stored exactly as given (nothing is encoded again). */
export function jpegPdf(pages: JpegPage[]): Uint8Array[] {
  if (!pages.length) throw new Error("The PDF has no pages");
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let at = 0;
  const put = (v: string | Uint8Array) => { const u = typeof v === "string" ? enc.encode(v) : v; parts.push(u); at += u.byteLength; };
  const obj = (id: number, body: string) => { offsets[id] = at; put(`${id} 0 obj\n${body}\nendobj\n`); };
  put("%PDF-1.4\n");
  put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // tells readers the file holds binary data
  // Objects 1 and 2 are the catalog and the page list; each page then takes three: the page, its picture, its drawing.
  const pageId = (i: number) => 3 + i * 3;
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(" ")}] >>`);
  pages.forEach((p, i) => {
    const id = pageId(i);
    const info = jpegInfo(p.jpeg);
    const space = info.channels === 1 ? "/DeviceGray" : info.channels === 4 ? "/DeviceCMYK" : "/DeviceRGB";
    const w = num(p.widthPt), h = num(p.heightPt);
    obj(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`);
    offsets[id + 1] = at;
    put(`${id + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} /ColorSpace ${space} /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.byteLength} >>\nstream\n`);
    put(p.jpeg);
    put("\nendstream\nendobj\n");
    const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    obj(id + 2, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  });
  const count = 3 + pages.length * 3;
  const xref = at;
  let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let id = 1; id < count; id++) table += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  put(`${table}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return parts;
}

/** How pages are drawn at each step down: the longest side in pixels and the JPEG quality. The first that fits is used. */
export const SHRINK_STEPS: { side: number; quality: number }[] = [
  { side: 5000, quality: 0.82 }, { side: 4000, quality: 0.8 }, { side: 3200, quality: 0.78 }, { side: 2600, quality: 0.75 },
  { side: 2000, quality: 0.7 }, { side: 1600, quality: 0.65 }, { side: 1200, quality: 0.6 }, { side: 900, quality: 0.55 },
];
/** Share of the limit the pictures aim for, so a few heavier pages than the ones measured still fit. */
export const SHRINK_AIM = 0.92;
/** Under this much per page the sheets turn unreadable, so a longer document is refused instead. */
export const MIN_PAGE_BYTES = 25 * 1024;
/** Most pixels one page is drawn with: phones refuse larger canvases. */
const MAX_PAGE_PIXELS = 16_000_000;
/** Print sharpness; drawing a small page beyond it only adds bytes. */
const MAX_SCALE = 300 / 72;

/** Pixels per PDF point for a page of `w`×`h` points drawn with its longest side `side` pixels. */
export function pageScale(w: number, h: number, side: number) {
  return Math.min(side / Math.max(w, h, 1), MAX_SCALE, Math.sqrt(MAX_PAGE_PIXELS / Math.max(1, w * h)));
}

/** Bytes the pictures of a `pages`-page document may add up to, under a limit of `maxBytes`. */
export const shrinkBudget = (maxBytes: number, pages: number) => maxBytes * SHRINK_AIM - pdfOverhead(pages);

/** The most pages a PDF can have and still be made to fit `maxBytes`. */
export const shrinkMaxPages = (maxBytes: number) => Math.floor((maxBytes * SHRINK_AIM - 1024) / (MIN_PAGE_BYTES + 512));

/**
 * The step to try after `step` came out at about `bytes` against `budget`: bytes follow the pixel count, so steps that would
 * clearly still be too heavy are passed over. Always at least one step down; may return SHRINK_STEPS.length (nothing left).
 */
export function nextStep(step: number, bytes: number, budget: number) {
  let j = step + 1;
  while (j < SHRINK_STEPS.length - 1 && bytes * (SHRINK_STEPS[j].side / SHRINK_STEPS[step].side) ** 2 > budget * 1.3) j++;
  return j;
}
