// The text of a PDF, as the AI reads it (Summarize and Create a presentation). Pure functions; pdf.js does the reading.

/** A run of text as pdf.js gives it: `transform[5]` is its baseline, `hasEOL` says a line ends after it. */
export type PdfTextRun = { str?: string; hasEOL?: boolean; transform?: number[] };
export type PdfPageText = { page: number; text: string };
export type PdfPagePicture = { page: number; /** JPEG, base64 */ data: string };
/** What goes to the AI for one PDF: its text page by page or, for a PDF without text, pictures of its first pages. */
export type PdfAiInput = {
  name: string; totalPages: number; pages: PdfPageText[]; pictures: PdfPagePicture[];
  /** Not all of the document is in here (it was too long for one request). */
  cut: boolean;
};

/** As much text as one request carries: about 25,000 words. */
export const PDF_AI_MAX_CHARS = 90_000;
/** The most text taken from one page (a page of dense tables can hold far more than a page of prose). */
export const PDF_AI_PAGE_CHARS = 12_000;
/** Pages sent as pictures when a PDF has no text (a scan, or one made smaller into pictures). */
export const PDF_AI_MAX_PICTURES = 20;
/** Longest side of those pictures: enough to read body text on an A4 or letter page. */
export const PDF_AI_PICTURE_SIDE = 1100;

/** One page's text in reading order: runs joined into lines, lines broken where the PDF breaks them, hyphenated words rejoined. */
export function pageText(runs: PdfTextRun[]): string {
  let out = "", lastY: number | undefined;
  for (const r of runs) {
    const str = r.str ?? "", y = r.transform?.[5];
    // A run on another baseline starts a new line even when the PDF doesn't mark the line's end.
    if (str.trim() && y !== undefined && lastY !== undefined && Math.abs(y - lastY) > 2 && out && !out.endsWith("\n")) out += "\n";
    out += str;
    if (r.hasEOL) out += "\n";
    if (str.trim() && y !== undefined) lastY = y;
  }
  return out
    .replace(/\u0000/g, "")
    .replace(/(\p{Ll})[-­]\n(\p{Ll})/gu, "$1$2")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Whether a PDF's pages hold too little text to work from: a scan, a set of drawings exported as pictures, or a PDF that was
 * made smaller by turning its pages into pictures. `texts` has one entry for each page that was read.
 */
export function withoutText(texts: string[]): boolean {
  const letters = texts.reduce((n, t) => n + (t.match(/[\p{L}\p{N}]/gu)?.length ?? 0), 0);
  return letters < Math.max(80, texts.length * 25);
}

/**
 * The pages that fit in one request, in order: empty pages are left out, a very long page is shortened, and reading stops when
 * `maxChars` is reached (`cut` says something was left out).
 */
export function fitPages(pages: PdfPageText[], maxChars = PDF_AI_MAX_CHARS, pageChars = PDF_AI_PAGE_CHARS): { pages: PdfPageText[]; cut: boolean } {
  const out: PdfPageText[] = [];
  let n = 0, cut = false;
  for (const p of pages) {
    let text = p.text.trim();
    if (!text) continue;
    if (text.length > pageChars) { text = text.slice(0, pageChars); cut = true; }
    if (n + text.length > maxChars) {
      const room = maxChars - n;
      // A sliver of a page says little; leave it out unless it is a good part of one.
      if (room > 400) { out.push({ page: p.page, text: text.slice(0, room) }); n = maxChars; }
      cut = true;
      break;
    }
    out.push({ page: p.page, text });
    n += text.length;
  }
  return { pages: out, cut };
}

/** True once the pages read so far fill a request, so the rest of a long document needn't be read. */
export function isFull(pages: PdfPageText[], maxChars = PDF_AI_MAX_CHARS) {
  return pages.reduce((n, p) => n + Math.min(p.text.trim().length, PDF_AI_PAGE_CHARS), 0) >= maxChars;
}

/** The document as the model reads it: one <page> element a page, with nothing in the text able to close the tags around it. */
export function documentXml(doc: { name: string; totalPages: number; pages: PdfPageText[] }) {
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const body = doc.pages.map((p) => `<page n="${p.page}">\n${esc(p.text)}\n</page>`).join("\n");
  return `<document name="${esc(doc.name).replace(/"/g, "&quot;").slice(0, 200)}" pages="${doc.totalPages}">\n${body}\n</document>`;
}

/** A summary of a PDF, as the AI returns it. */
export type PdfSummary = { title: string; overview: string; points: string[]; next_steps: string[] };
