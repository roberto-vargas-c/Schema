import type { BoardElement, ImageElement, PdfPage } from "./types";

/** The most pages a PDF on the board keeps; longer documents show their first pages and say so. */
export const PDF_MAX_PAGES = 300;
/** Pages rendered in the background as soon as a PDF is added; the rest are rendered when someone expands or reads it. */
export const PDF_EAGER_PAGES = 12;

/** A PDF shown as one item on the board (its first page), with all its pages behind it. */
export function isPdfDoc(el: BoardElement | undefined): el is ImageElement {
  return !!el && el.type === "image" && ((el as ImageElement).plan?.pages?.length ?? 0) > 1;
}

/** A page laid out by Expand; `plan.of` names the PDF item it came from. */
export function isPdfPageOf(el: BoardElement, docId: string): el is ImageElement {
  return el.type === "image" && (el as ImageElement).plan?.of === docId;
}

/** The PDF item a selected element belongs to: itself when it is one, or the item a laid-out page came from. */
export function pdfDocOf(el: BoardElement | undefined, byId: (id: string) => BoardElement | undefined): ImageElement | undefined {
  if (!el || el.type !== "image") return undefined;
  if (isPdfDoc(el)) return el;
  const of = (el as ImageElement).plan?.of;
  const doc = of ? byId(of) : undefined;
  return isPdfDoc(doc) ? doc : undefined;
}

/** Board units per PDF point for this item: pages keep their sizes relative to each other. */
export function unitsPerPoint(doc: ImageElement) {
  const first = doc.plan!.pages![0];
  return doc.width / Math.max(1, first.w);
}

/**
 * Where Expand puts each page after the first (which stays where the item is): in reading order, one row for short documents and
 * rows about as wide as a landscape screen for long ones. Pages keep their sizes, so a fold-out plan sits wider in its row.
 */
export function expandLayout(doc: ImageElement): { page: number; x: number; y: number; width: number; height: number }[] {
  const pages = doc.plan?.pages ?? [];
  if (pages.length < 2) return [];
  const k = unitsPerPoint(doc);
  const n = pages.length;
  const avgW = (pages.reduce((a, p) => a + p.w, 0) / n) * k, avgH = (pages.reduce((a, p) => a + p.h, 0) / n) * k;
  const gap = Math.round(Math.max(avgW, avgH) * 0.06);
  const cols = n <= 6 ? n : Math.ceil(Math.sqrt((n * avgH * 16) / (avgW * 9)));
  const out = [];
  let x = doc.x, y = doc.y, rowH = 0;
  for (let i = 0; i < n; i++) {
    const w = pages[i].w * k, h = pages[i].h * k;
    if (i && i % cols === 0) { x = doc.x; y += rowH + gap; rowH = 0; }
    if (i) out.push({ page: i + 1, x, y, width: w, height: h });
    x += w + gap;
    rowH = Math.max(rowH, h);
  }
  return out;
}

/**
 * PDFs added before they could be expanded: their pages are separate pictures that share the original file. Returns them in page
 * order when there are two or more and none is locked (imported plans are locked and measured one sheet at a time).
 */
export function legacyPdfPages(el: BoardElement | undefined, all: BoardElement[]): ImageElement[] | null {
  if (!el || el.type !== "image") return null;
  const plan = (el as ImageElement).plan;
  if (!plan?.source || !plan.page || plan.pages || plan.of) return null;
  const group = all.filter((e): e is ImageElement => e.type === "image" && (e as ImageElement).plan?.source === plan.source && !!(e as ImageElement).plan?.page
    && !(e as ImageElement).plan?.pages && !(e as ImageElement).plan?.of);
  if (group.length < 2 || group.some((e) => e.locked)) return null;
  group.sort((a, b) => a.plan!.page! - b.plan!.page!);
  // Two copies of the same document share their file; leave those alone rather than mix them up.
  if (group[0].plan!.page !== 1 || group.some((e, i) => i && e.plan!.page === group[i - 1].plan!.page)) return null;
  return group;
}

/** The pages of a legacy group, in the form a PDF item keeps them. */
export function pagesFromLegacy(group: ImageElement[]): PdfPage[] {
  return group.map((e) => {
    const w = e.plan!.paperWidthPt ?? e.width;
    return { w, h: (w * e.height) / Math.max(1, e.width), src: e.src };
  });
}

/** A PDF page that stands on its own on the board (a one-page PDF, or one sheet of a PDF added page by page), with its file kept. */
export function isPdfSheet(el: BoardElement | undefined): el is ImageElement {
  if (!el || el.type !== "image" || el.locked) return false;
  const plan = (el as ImageElement).plan;
  return !!plan?.source && !!plan.page && !plan.pages && !plan.of && !!plan.paperWidthPt;
}

/** The name a PDF's changes are kept under: its stored file, so copies of the item and its laid-out pages share them. */
export function pdfFileKey(source: string) {
  return /^\/api\/assets\/([0-9a-f]+)/.exec(source)?.[1] ?? source;
}

/** For an image that shows a PDF page: which file and page, and how wide that page is in points. Undefined for other pictures. */
export function pdfPageShown(el: ImageElement): { file: string; page: number; widthPt: number } | undefined {
  const plan = el.plan;
  if (!plan?.source) return undefined;
  if (plan.pages && plan.pages.length > 1) return { file: pdfFileKey(plan.source), page: 1, widthPt: plan.pages[0].w };
  if (plan.page && plan.paperWidthPt) return { file: pdfFileKey(plan.source), page: plan.page, widthPt: plan.paperWidthPt };
  return undefined;
}
