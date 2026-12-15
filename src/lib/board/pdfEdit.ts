/**
 * Changes made to a PDF in its editor: markup drawn on its pages, pages turned, moved or taken out. The original file is never
 * rewritten: the changes are kept beside it (in the board's "pdfEdits" map, by file) and put into the PDF when it is downloaded.
 *
 * Markup is measured in PDF points from the top left of the page as it reads before any turn made here, so it stays in place
 * whichever way the page is then turned.
 */

type MarkBase = {
  id: string;
  color: string;
  /** Line width in points; for text, the letter size. */
  size: number;
  /** When it was drawn: later markup sits on top. */
  z: number;
};
export type PdfPenMark = MarkBase & { kind: "pen"; /** x0, y0, x1, y1… */ pts: number[]; /** A highlighter: wide and see-through. */ hl?: boolean };
export type PdfShapeMark = MarkBase & { kind: "rect" | "ellipse" | "line" | "arrow"; x1: number; y1: number; x2: number; y2: number };
export type PdfTextMark = MarkBase & { kind: "text"; x: number; y: number; text: string };
export type PdfMark = PdfPenMark | PdfShapeMark | PdfTextMark;

export type PdfTurn = 0 | 90 | 180 | 270;

/** Everything changed in one PDF. Pages are numbered as in the original file, from 1. */
export type PdfEdits = {
  /** The pages in the order they now read; a page left out was deleted. Missing when nothing moved. */
  order?: number[];
  /** Quarter turns clockwise, by page. */
  turns: Record<number, PdfTurn>;
  marks: Record<number, PdfMark[]>;
};

export const NO_PDF_EDITS: PdfEdits = { turns: {}, marks: {} };

/** How see-through a highlighter stroke is. */
export const HIGHLIGHT_OPACITY = 0.4;
/** Line spacing of text markup, in letter sizes. */
export const TEXT_LINE = 1.2;
/** Where the first line's baseline sits below the top of a text mark, in letter sizes. */
export const TEXT_BASELINE = 0.9;

// ── Where the changes are kept: one flat map, so two people drawing at once never overwrite each other ──

export const orderKey = (file: string) => `${file}|order`;
export const turnKey = (file: string, page: number) => `${file}|turn|${page}`;
export const markKey = (file: string, page: number, id: string) => `${file}|m|${page}|${id}`;

const MARK_KEY = /^(.*)\|m\|(\d+)\|([\w-]+)$/, TURN_KEY = /^(.*)\|turn\|(\d+)$/, ORDER_KEY = /^(.*)\|order$/;

const isTurn = (v: unknown): v is PdfTurn => v === 0 || v === 90 || v === 180 || v === 270;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Whether a stored value is markup that can be drawn (anything else is skipped, so one bad entry never breaks a page). */
export function isPdfMark(v: unknown): v is PdfMark {
  if (!v || typeof v !== "object") return false;
  const m = v as Record<string, unknown>;
  if (typeof m.id !== "string" || typeof m.color !== "string" || !num(m.size) || !num(m.z)) return false;
  if (m.kind === "pen") return Array.isArray(m.pts) && m.pts.length >= 2 && m.pts.length % 2 === 0 && m.pts.every(num);
  if (m.kind === "text") return num(m.x) && num(m.y) && typeof m.text === "string";
  return (m.kind === "rect" || m.kind === "ellipse" || m.kind === "line" || m.kind === "arrow") && num(m.x1) && num(m.y1) && num(m.x2) && num(m.y2);
}

/**
 * Reads the stored entries into the changes of each file. `previous` is the last reading: a page whose markup hasn't changed
 * keeps the same list, so what draws it needn't draw again.
 */
export function readPdfEdits(entries: Iterable<[string, unknown]>, previous?: Map<string, PdfEdits>): Map<string, PdfEdits> {
  const out = new Map<string, PdfEdits>();
  const of = (file: string) => {
    let e = out.get(file);
    if (!e) out.set(file, (e = { turns: {}, marks: {} }));
    return e;
  };
  for (const [key, value] of entries) {
    let m = MARK_KEY.exec(key);
    if (m) {
      if (isPdfMark(value)) (of(m[1]).marks[+m[2]] ??= []).push(value);
      continue;
    }
    m = TURN_KEY.exec(key);
    if (m) {
      if (isTurn(value) && value) of(m[1]).turns[+m[2]] = value;
      continue;
    }
    m = ORDER_KEY.exec(key);
    if (m && Array.isArray(value) && value.every((n) => Number.isInteger(n) && n > 0)) of(m[1]).order = value as number[];
  }
  for (const [file, e] of out) {
    const before = previous?.get(file);
    for (const page of Object.keys(e.marks)) {
      const list = e.marks[+page].sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
      const old = before?.marks[+page];
      if (old && old.length === list.length && old.every((x, i) => x === list[i])) e.marks[+page] = old;
    }
  }
  return out;
}

/** Whether anything was changed. */
export function hasPdfEdits(e: PdfEdits | undefined): e is PdfEdits {
  return !!e && (!!e.order || Object.values(e.turns).some(Boolean) || Object.values(e.marks).some((l) => l.length > 0));
}

// ── Pages ──

/** The pages of a `count`-page file in the order they now read. A saved order that no longer fits is repaired, never trusted. */
export function pageOrder(count: number, order?: number[]): number[] {
  const all = Array.from({ length: count }, (_, i) => i + 1);
  if (!order) return all;
  const seen = new Set<number>();
  const kept = order.filter((n) => Number.isInteger(n) && n >= 1 && n <= count && !seen.has(n) && !!seen.add(n));
  return kept.length ? kept : all;
}

/** The order after moving the page at `from` to `to` (both positions in the current order). */
export function movePage(order: number[], from: number, to: number): number[] {
  if (from < 0 || from >= order.length) return order;
  const next = order.slice();
  const [n] = next.splice(from, 1);
  next.splice(Math.min(Math.max(0, to), next.length), 0, n);
  return next;
}

export const turnOf = (e: PdfEdits, page: number): PdfTurn => e.turns[page] ?? 0;
export const turned = (turn: PdfTurn, by: 90 | -90): PdfTurn => ((((turn + by) % 360) + 360) % 360) as PdfTurn;

/** A page's size as it shows once turned. */
export function turnedSize(size: { w: number; h: number }, turn: PdfTurn) {
  return turn === 90 || turn === 270 ? { w: size.h, h: size.w } : { w: size.w, h: size.h };
}

/** The SVG transform that draws an unturned page (and its markup) turned. */
export function turnTransform(size: { w: number; h: number }, turn: PdfTurn): string | undefined {
  if (turn === 90) return `translate(${size.h} 0) rotate(90)`;
  if (turn === 180) return `translate(${size.w} ${size.h}) rotate(180)`;
  if (turn === 270) return `translate(0 ${size.w}) rotate(270)`;
  return undefined;
}

/** Line widths and letter sizes are picked relative to the sheet, so they read the same on A4 and on A0: 1 on an A4 page. */
export const sheetUnit = (size: { w: number; h: number }) => Math.max(0.25, Math.max(size.w, size.h) / 842);

// ── Markup geometry ──

export type Seg = ["M", number, number] | ["L", number, number] | ["Q", number, number, number, number]
  | ["C", number, number, number, number, number, number] | ["Z"];

const KAPPA = 0.5522847498;

/** The outline of a mark, and for an arrow its head (which is filled). Text has none. */
export function markSegs(m: PdfMark): { stroke: Seg[]; fill?: Seg[] } {
  if (m.kind === "pen") {
    const p = m.pts, n = p.length / 2;
    if (n === 1) return { stroke: [["M", p[0], p[1]], ["L", p[0] + 0.01, p[1]]] };
    const s: Seg[] = [["M", p[0], p[1]]];
    // Through the middle of each pair of points, bending at the points: a smooth line however it was drawn.
    for (let i = 1; i < n - 1; i++) s.push(["Q", p[i * 2], p[i * 2 + 1], (p[i * 2] + p[i * 2 + 2]) / 2, (p[i * 2 + 1] + p[i * 2 + 3]) / 2]);
    s.push(["L", p[n * 2 - 2], p[n * 2 - 1]]);
    return { stroke: s };
  }
  if (m.kind === "text") return { stroke: [] };
  const { x1, y1, x2, y2 } = m;
  if (m.kind === "rect") return { stroke: [["M", x1, y1], ["L", x2, y1], ["L", x2, y2], ["L", x1, y2], ["Z"]] };
  if (m.kind === "ellipse") {
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, rx = Math.abs(x2 - x1) / 2, ry = Math.abs(y2 - y1) / 2, kx = rx * KAPPA, ky = ry * KAPPA;
    return { stroke: [["M", cx + rx, cy], ["C", cx + rx, cy + ky, cx + kx, cy + ry, cx, cy + ry], ["C", cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy],
      ["C", cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry], ["C", cx + kx, cy - ry, cx + rx, cy - ky, cx + rx, cy], ["Z"]] };
  }
  if (m.kind === "line") return { stroke: [["M", x1, y1], ["L", x2, y2]] };
  // An arrow: the line stops inside its head, so the tip stays sharp.
  const len = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / len, uy = (y2 - y1) / len;
  const head = Math.min(len, Math.max(m.size * 4, 6)), half = head * 0.38;
  const bx = x2 - ux * head, by = y2 - uy * head;
  return {
    stroke: [["M", x1, y1], ["L", x2 - ux * head * 0.8, y2 - uy * head * 0.8]],
    fill: [["M", x2, y2], ["L", bx - uy * half, by + ux * half], ["L", bx + uy * half, by - ux * half], ["Z"]],
  };
}

/** Segments as SVG path data, each point passed through `map` (to turn page points into another space). */
export function segsPath(segs: Seg[], map: (x: number, y: number) => [number, number] = (x, y) => [x, y]): string {
  const f = (v: number) => String(Math.round(v * 100) / 100);
  return segs.map((s) => {
    if (s[0] === "Z") return "Z";
    const out: string[] = [s[0]];
    for (let i = 1; i < s.length; i += 2) {
      const [x, y] = map(s[i] as number, s[i + 1] as number);
      out.push(f(x), f(y));
    }
    return out.join(" ");
  }).join(" ");
}

export const textLines = (m: PdfTextMark) => m.text.split("\n");

/** How wide a line of text is at a letter size. The default is a fair guess for Helvetica; the editor measures for real. */
export type MeasureText = (text: string, size: number) => number;
const guessWidth: MeasureText = (text, size) => text.length * size * 0.5;

export type Box = { x: number; y: number; w: number; h: number };

export function markBounds(m: PdfMark, measure: MeasureText = guessWidth): Box {
  if (m.kind === "text") {
    const lines = textLines(m);
    return { x: m.x, y: m.y, w: Math.max(m.size * 0.5, ...lines.map((l) => measure(l, m.size))), h: lines.length * m.size * TEXT_LINE };
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x: number, y: number) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  if (m.kind === "pen") for (let i = 0; i < m.pts.length; i += 2) add(m.pts[i], m.pts[i + 1]);
  else { add(m.x1, m.y1); add(m.x2, m.y2); }
  const pad = m.size / 2;
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + m.size, h: y1 - y0 + m.size };
}

/** The same mark moved by (dx, dy). */
export function movedMark<M extends PdfMark>(m: M, dx: number, dy: number): M {
  if (m.kind === "pen") return { ...m, pts: m.pts.map((v, i) => round2(v + (i % 2 ? dy : dx))) };
  if (m.kind === "text") return { ...m, x: round2(m.x + dx), y: round2(m.y + dy) };
  return { ...m, x1: round2(m.x1 + dx), y1: round2(m.y1 + dy), x2: round2(m.x2 + dx), y2: round2(m.y2 + dy) };
}

const round2 = (v: number) => Math.round(v * 100) / 100;

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** How far (x, y) is from the ink of a mark: 0 on it. Text counts as its whole box. */
export function distanceToMark(m: PdfMark, x: number, y: number, measure: MeasureText = guessWidth): number {
  if (m.kind === "text") {
    const b = markBounds(m, measure);
    return Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h));
  }
  let pts: number[];
  if (m.kind === "pen") pts = m.pts.length === 2 ? [...m.pts, ...m.pts] : m.pts;
  else if (m.kind === "rect") pts = [m.x1, m.y1, m.x2, m.y1, m.x2, m.y2, m.x1, m.y2, m.x1, m.y1];
  else if (m.kind === "ellipse") {
    const cx = (m.x1 + m.x2) / 2, cy = (m.y1 + m.y2) / 2, rx = Math.abs(m.x2 - m.x1) / 2, ry = Math.abs(m.y2 - m.y1) / 2;
    pts = [];
    for (let i = 0; i <= 48; i++) pts.push(cx + rx * Math.cos((i / 48) * Math.PI * 2), cy + ry * Math.sin((i / 48) * Math.PI * 2));
  } else pts = [m.x1, m.y1, m.x2, m.y2];
  let d = Infinity;
  for (let i = 0; i + 3 < pts.length; i += 2) d = Math.min(d, distToSegment(x, y, pts[i], pts[i + 1], pts[i + 2], pts[i + 3]));
  return Math.max(0, d - m.size / 2);
}

/** The topmost mark within `reach` of (x, y). */
export function markAt(marks: PdfMark[], x: number, y: number, reach: number, measure?: MeasureText): PdfMark | undefined {
  for (let i = marks.length - 1; i >= 0; i--) if (distanceToMark(marks[i], x, y, measure) <= reach) return marks[i];
  return undefined;
}

/** A drawn line with the points closer than `step` to the one before dropped, rounded for storing. Keeps its two ends. */
export function thinPoints(pts: number[], step: number): number[] {
  const out = [round2(pts[0]), round2(pts[1])];
  for (let i = 2; i < pts.length - 2; i += 2) {
    if (Math.hypot(pts[i] - out[out.length - 2], pts[i + 1] - out[out.length - 1]) >= step) out.push(round2(pts[i]), round2(pts[i + 1]));
  }
  if (pts.length > 2) out.push(round2(pts[pts.length - 2]), round2(pts[pts.length - 1]));
  return out;
}

// ── Into the file ──

/** A page's visible box in the file's own coordinates (origin bottom left, y up) and the turn the file already gives it. */
export type PageBox = { x0: number; y0: number; x1: number; y1: number; rotate: number };

/**
 * Maps a point measured from the top left of the page as it reads (how markup is kept) to the file's own coordinates, which
 * ignore the turn the file gives the page.
 */
export function toFileSpace(box: PageBox): (x: number, y: number) => [number, number] {
  const r = (((box.rotate % 360) + 360) % 360);
  if (r === 90) return (x, y) => [box.x0 + y, box.y0 + x];
  if (r === 180) return (x, y) => [box.x1 - x, box.y0 + y];
  if (r === 270) return (x, y) => [box.x1 - y, box.y1 - x];
  return (x, y) => [box.x0 + x, box.y1 - y];
}
