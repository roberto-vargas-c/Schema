import type { TableElement } from "./types";
import { darkFill, darkInk } from "./darkMode";
import { TABLE_LINE, tableDesign, type TableDesign, type TablePaint } from "./tableStyles";

export { TABLE_LINE, TABLE_STYLES, TABLE_STYLE_IDS, tableDesign, type TableDesign, type TablePaint, type TableStyleId } from "./tableStyles";

/**
 * Column widths and row heights of a table. A table keeps them as shares of its width and height (`colWidths`,
 * `rowHeights`), so resizing the whole table keeps its proportions. A table without them, or whose rows or columns no
 * longer match them (a plug-in rewrote its cells), has even ones.
 */

/** Smallest a column or row can be dragged to, in board pixels. */
export const MIN_COL = 24;
export const MIN_ROW = 20;

/** The `n` shares, adding up to 1: the saved ones when they fit, otherwise even ones. */
export function tracks(saved: number[] | undefined, n: number): number[] {
  if (saved && saved.length === n && saved.every((v) => Number.isFinite(v) && v > 0)) {
    const sum = saved.reduce((a, b) => a + b, 0);
    return saved.map((v) => v / sum);
  }
  return Array.from({ length: n }, () => 1 / n);
}

/** Positions of the lines from the first edge to the last (n + 1 of them), for shares of a length. */
export function lines(shares: number[], length: number): number[] {
  const out = [0];
  let at = 0;
  for (const s of shares) { at += s * length; out.push(at); }
  out[out.length - 1] = length;
  return out;
}

/** Index of the column or row a position falls in. */
export function trackAt(ls: number[], v: number): number {
  for (let i = 1; i < ls.length - 1; i++) if (v < ls[i]) return i - 1;
  return ls.length - 2;
}

export type TableGrid = { rows: number; cols: number; xs: number[]; ys: number[] };

/** The table's grid, in the table's own coordinates: x of each column line and y of each row line. */
export function tableGrid(t: Pick<TableElement, "cells" | "width" | "height" | "colWidths" | "rowHeights">): TableGrid {
  const rows = Math.max(1, t.cells.length), cols = Math.max(1, t.cells[0]?.length ?? 1);
  return { rows, cols, xs: lines(tracks(t.colWidths, cols), t.width), ys: lines(tracks(t.rowHeights, rows), t.height) };
}

/**
 * Moves the line between column `i` and column `i + 1` by `dx`: one gets wider by what the other loses, so the table
 * keeps its width. Neither gets narrower than MIN_COL (or than it already is, when the table is that narrow).
 */
export function moveColumnLine(shares: number[], i: number, dx: number, width: number): number[] {
  const px = shares.map((s) => s * width);
  const a = px[i], b = px[i + 1];
  if (a === undefined || b === undefined) return shares;
  const lo = -Math.max(0, a - Math.min(MIN_COL, a)), hi = Math.max(0, b - Math.min(MIN_COL, b));
  const d = Math.min(hi, Math.max(lo, dx));
  px[i] = a + d;
  px[i + 1] = b - d;
  return px.map((v) => v / width);
}

/**
 * Makes row `i` taller or shorter by `dy` (the line under it moves): the rows below move with it and the table's height
 * changes by as much. A row doesn't get shorter than MIN_ROW.
 */
export function resizeRow(shares: number[], i: number, dy: number, height: number): { rowHeights: number[]; height: number } {
  const px = shares.map((s) => s * height);
  if (px[i] === undefined) return { rowHeights: shares, height };
  px[i] = Math.max(Math.min(MIN_ROW, px[i]), px[i] + dy);
  const total = px.reduce((a, b) => a + b, 0);
  return { rowHeights: px.map((v) => v / total), height: total };
}

/** Shares after adding a track of average size at the end (the table grows by length / n). */
export function addTrack(saved: number[] | undefined, n: number, length: number): { shares: number[]; length: number } {
  const px = tracks(saved, n).map((s) => s * length);
  px.push(length / n);
  const total = length + length / n;
  return { shares: px.map((v) => v / total), length: total };
}

/** Shares after removing the last track (the table shrinks by its size). */
export function removeLastTrack(saved: number[] | undefined, n: number, length: number): { shares: number[]; length: number } {
  const px = tracks(saved, n).map((s) => s * length);
  const gone = px.pop() ?? 0;
  const total = Math.max(1, length - gone);
  return { shares: px.map((v) => v / total), length: total };
}

// ── Text ───────────────────────────────────────────────────────────────────

/** A cell's text on one line (its line breaks become spaces), for places that list a table row by row. */
export function cellLine(text: string): string {
  return text.replace(/\s*\n\s*/g, " ").trim();
}

/** The lines a cell's text is written on. */
export function cellLines(text: string): string[] {
  return text.split("\n");
}

/**
 * Heights for a new table whose cells may hold line breaks: each row is `rowH` tall, or taller when one of its cells has
 * more lines than fit in that. Without line breaks the rows are even and no shares are given.
 */
export function rowsForLines(cells: string[][], rowH: number, fontSize = 14): { height: number; rowHeights?: number[] } {
  const px = cells.map((row) => Math.max(rowH, Math.ceil(8 + Math.max(1, ...row.map((c) => cellLines(c).length)) * fontSize * 1.25)));
  const height = px.reduce((a, b) => a + b, 0);
  return px.every((v) => v === rowH) ? { height } : { height, rowHeights: px.map((v) => v / height) };
}

/** What changes on a table when a row or column is added at its end or its last one is removed. */
export type TableEdit = Pick<TableElement, "cells" | "width" | "height"> & { colWidths?: number[]; rowHeights?: number[]; colors?: TableColors | null; cellStyles?: TableElement["cellStyles"] | null };
type EditableTable = Pick<TableElement, "cells" | "width" | "height" | "colWidths" | "rowHeights" | "colors" | "cellStyles">;

/** Colors without those set on row or column `index` and its cells (the track that is going away). */
function colorsWithout(colors: TableColors | undefined, axis: "row" | "col", index: number): TableColors | undefined {
  if (!colors) return undefined;
  const next: TableColors = { ...colors };
  const group = axis === "row" ? "rows" : "cols";
  if (next[group]) {
    const { [String(index)]: _gone, ...rest } = next[group]!;
    if (Object.keys(rest).length) next[group] = rest; else delete next[group];
  }
  if (next.cells) {
    const cells = Object.fromEntries(Object.entries(next.cells).filter(([k]) => Number(k.split(",")[axis === "row" ? 0 : 1]) !== index));
    if (Object.keys(cells).length) next.cells = cells; else delete next.cells;
  }
  return Object.keys(next).length ? next : undefined;
}

/**
 * Adds an empty row (`axis` "row") or column ("col") at the end of a table, or with `by` -1 removes its last one. The
 * other rows and columns keep their size on the board: the table grows or shrinks by the one that comes or goes. Returns
 * null when there is nothing to remove (a table keeps at least one row and one column).
 */
export function changeTracks(t: EditableTable, axis: "row" | "col", by: 1 | -1): TableEdit | null {
  const { rows, cols } = tableGrid(t);
  const n = axis === "row" ? rows : cols;
  if (by < 0 && n <= 1) return null;
  const length = axis === "row" ? t.height : t.width, saved = axis === "row" ? t.rowHeights : t.colWidths;
  const g = by > 0 ? addTrack(saved, n, length) : removeLastTrack(saved, n, length);
  const cells = axis === "row"
    ? (by > 0 ? [...t.cells, Array<string>(cols).fill("")] : t.cells.slice(0, -1))
    : t.cells.map((r) => (by > 0 ? [...r, ""] : r.slice(0, -1)));
  const edit: TableEdit = { cells, width: t.width, height: t.height };
  if (axis === "row") { edit.height = g.length; edit.rowHeights = g.shares; } else { edit.width = g.length; edit.colWidths = g.shares; }
  // Colors set on the row or column that goes away go with it, so one added later starts clean.
  if (by < 0 && t.colors) edit.colors = colorsWithout(t.colors, axis, n - 1) ?? null;
  // So do the text styles of its cells.
  if (by < 0 && t.cellStyles) {
    const kept = Object.entries(t.cellStyles).filter(([k]) => Number(k.split(",")[axis === "row" ? 0 : 1]) !== n - 1);
    edit.cellStyles = kept.length ? Object.fromEntries(kept) : null;
  }
  return edit;
}

// ── Edge buttons ───────────────────────────────────────────────────────────

/** One of the + and − buttons at a table's edge: what it changes, and its center in the table's own coordinates. */
export type EdgeButton = { axis: "row" | "col"; by: 1 | -1; x: number; y: number };

/**
 * Where the + and − buttons of a table sit: a pill outside the middle of its right edge for columns (+ over −) and one
 * under the middle of its bottom edge for rows (+ before −). They keep their size on screen, so every length is divided
 * by `scale` (screen pixels per board pixel); `coarse` makes them big enough for a finger. `reach` is how far past the
 * table's edge they go.
 */
export function edgeControls(width: number, height: number, scale: number, coarse: boolean) {
  const size = (coarse ? 34 : 24) / scale, gap = (coarse ? 20 : 14) / scale;
  const cx = width + gap + size / 2, cy = height + gap + size / 2;
  const buttons: EdgeButton[] = [
    { axis: "col", by: 1, x: cx, y: height / 2 - size / 2 },
    { axis: "col", by: -1, x: cx, y: height / 2 + size / 2 },
    { axis: "row", by: 1, x: width / 2 - size / 2, y: cy },
    { axis: "row", by: -1, x: width / 2 + size / 2, y: cy },
  ];
  const pills = [
    { x: cx - size / 2, y: height / 2 - size, width: size, height: size * 2 },
    { x: width / 2 - size, y: cy - size / 2, width: size * 2, height: size },
  ];
  return { size, buttons, pills, reach: gap + size + 6 / scale };
}

// ── Colors ─────────────────────────────────────────────────────────────────

/**
 * Colors set on a table, keyed by row index, column index, or "row,col" for a cell. A cell takes its own color first,
 * then its row's, then its column's, then the header's (in the header row), then the table's style.
 */
export type TableColors = {
  header?: TablePaint;
  rows?: Record<string, TablePaint>;
  cols?: Record<string, TablePaint>;
  cells?: Record<string, TablePaint>;
};

/** Cell fills to pick from: pale ones that keep dark text readable, then strong ones for white text. */
export const TABLE_FILLS = ["#f1f5f9", "#fef3c7", "#fde68a", "#fed7aa", "#fecaca", "#fbcfe8", "#ddd6fe", "#bfdbfe", "#a5f3fc", "#bbf7d0",
  "#0f766e", "#1d4ed8", "#15803d", "#b45309", "#be123c", "#6d28d9", "#334155", "#0f172a"];
/** Text colors to pick from. */
export const TABLE_INKS = ["#0f172a", "#ffffff", "#475569", "#b91c1c", "#c2410c", "#a16207", "#15803d", "#0f766e", "#1d4ed8", "#6d28d9", "#be185d"];

const HEX = /^#[0-9a-f]{6}$/i;
/** A strong fill gets white text when no text color was chosen, so it stays readable. */
function autoInk(fill: string | undefined): string | undefined {
  if (!fill || !HEX.test(fill)) return undefined;
  const n = parseInt(fill.slice(1), 16), [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.25 ? "#ffffff" : undefined;
}

/** The fill and text color of a cell; undefined for each the board's own table colors apply to. */
export function cellPaint(t: Pick<TableElement, "header" | "colors" | "style">, r: number, c: number): TablePaint {
  const k = t.colors, style = tableDesign(t.style);
  const head = t.header && r === 0;
  const banded = !!style.band && (t.header ? r % 2 === 0 : r % 2 === 1);
  const layers: (TablePaint | undefined)[] = [
    k?.cells?.[`${r},${c}`], k?.rows?.[r], k?.cols?.[c],
    head ? k?.header : undefined,
    ...(head ? [style.header] : [c === 0 ? style.firstCol : undefined, banded ? { fill: style.band } : undefined, style.body]),
  ];
  let fill: string | undefined, ink: string | undefined;
  for (const l of layers) {
    if (!l) continue;
    // Text color that comes with a fill belongs to that fill: it isn't used on a fill chosen above it.
    if (ink === undefined && l.ink && (fill === undefined || !l.fill)) ink = l.ink;
    if (fill === undefined && l.fill) { fill = l.fill; if (ink === undefined) ink = autoInk(l.fill); }
  }
  return { fill, ink };
}

/** Colors with one paint changed; `paint` null clears it. Empty groups are dropped, so a cleared table saves nothing. */
/** Where a color goes: the header row, a row, a column or one cell. */
export type TablePlace = { header: true } | { row: number } | { col: number } | { cell: [number, number] };
export function withPaint(colors: TableColors | undefined, where: TablePlace,
  paint: TablePaint | null): TableColors | undefined {
  const next: TableColors = { ...colors };
  const merge = (old: TablePaint | undefined): TablePaint | undefined => {
    if (!paint) return undefined;
    const p = { ...old, ...paint };
    if (!p.fill) delete p.fill;
    if (!p.ink) delete p.ink;
    return p.fill || p.ink ? p : undefined;
  };
  if ("header" in where) {
    const p = merge(next.header);
    if (p) next.header = p; else delete next.header;
  } else {
    const [group, key] = "row" in where ? ["rows", String(where.row)] as const : "col" in where ? ["cols", String(where.col)] as const : ["cells", where.cell.join(",")] as const;
    const map = { ...next[group] };
    const p = merge(map[key]);
    if (p) map[key] = p; else delete map[key];
    if (Object.keys(map).length) next[group] = map; else delete next[group];
  }
  return Object.keys(next).length ? next : undefined;
}

/**
 * A cell's colors as drawn: in dark mode a pale fill turns into a dark tone of its hue and the text on it (or on no fill)
 * is lifted to stay readable; strong fills keep their text color.
 */
export function drawnPaint(t: Pick<TableElement, "header" | "colors" | "style">, r: number, c: number, dark: boolean): TablePaint {
  const p = cellPaint(t, r, c);
  if (!dark) return p;
  const fill = p.fill && darkFill(p.fill);
  let ink = p.ink && (!p.fill || fill !== p.fill) ? darkInk(p.ink) : p.ink;
  // A darkened tint is lighter than the board's dark surface: lift the text further until it reads on it.
  if (ink && fill && fill !== p.fill && HEX.test(ink) && HEX.test(fill)) for (let i = 0; i < 12 && contrast(ink, fill) < 4.5; i++) ink = mix(ink, "#ffffff", 0.2);
  return { fill, ink };
}

function lum(c: string): number {
  const n = parseInt(c.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
function mix(a: string, b: string, k: number): string {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  return `#${[16, 8, 0].map((sh) => Math.round(((x >> sh) & 255) * (1 - k) + ((y >> sh) & 255) * k).toString(16).padStart(2, "0")).join("")}`;
}

/** How a table's look is drawn besides its cell colors: its lines, corners and the weight of its text. */
export type TableLook = {
  design: TableDesign;
  /** The header row has no fill of its own and none of the board's header grey either. */
  bareHeader: boolean;
  grid: "all" | "rows" | "none";
  frame: boolean; frameWidth: number; radius: number; shadow: boolean; caps: boolean;
  /** Color of the heavier line under the header, when there is one. */
  rule?: string;
  /** Color of the heavier lines along the top and bottom, when there are any. */
  edges?: string;
};

export function tableLook(t: Pick<TableElement, "header" | "style">, dark: boolean): TableLook {
  const d = tableDesign(t.style);
  const ink = (c: string | undefined) => (c && dark && !d.fixed ? darkInk(c) : c);
  return {
    design: d, bareHeader: !!d.bare, grid: d.grid ?? "all", frame: !d.open, frameWidth: d.frameWidth ?? 1.2, radius: d.radius ?? 4,
    shadow: !!d.shadow, caps: !!d.caps && t.header, rule: t.header ? ink(d.rule) : undefined, edges: ink(d.edges),
  };
}

/** Whether a cell's text is bold: the header row, and the first column in looks that set it apart. */
export function cellBold(t: Pick<TableElement, "header" | "style">, r: number, c: number): boolean {
  return (t.header && r === 0) || (c === 0 && !!tableDesign(t.style).firstCol?.bold);
}

/**
 * What picking a look changes on a table: its style, its line color, and the header color set by hand (so the look's own
 * header shows). Cells, sizes and the colors given to rows, columns and cells stay as they are.
 */
export function applyTableStyle(t: Pick<TableElement, "colors">, id: string): { style: string | undefined; stroke: string; colors: TableColors | null } {
  const d = tableDesign(id);
  return { style: d.id === "plain" ? undefined : d.id, stroke: d.line ?? TABLE_LINE, colors: withPaint(t.colors, { header: true }, null) ?? null };
}
