import type { TableElement, TextStyle } from "./types";
import { cellBold, withPaint, type TableColors, type TablePaint } from "./table";
import { shiftFormula } from "./tableFormulas";

// Several cells of a table picked at once: the block between the cell first clicked and the one dragged or Shift-clicked to.
// What is done to a block (color, text style, alignment, clearing, copy and paste) is worked out here.

/**
 * The cell last clicked in a table. With `r2` and `c2` the table's cells are being worked on: they are the far corner of
 * the picked block (the same cell for a single one). Without them the click only picked the table.
 */
export type TablePick = { id: string; r: number; c: number; r2?: number; c2?: number };
/** A block of cells, both ends included. */
export type CellRange = { r0: number; c0: number; r1: number; c1: number };
/** What a single cell's text can be drawn as, on top of the table's own style. */
export type CellStyle = TextStyle & { align?: "left" | "center" | "right" };

type Cells = Pick<TableElement, "cells">;
const key = (r: number, c: number) => `${r},${c}`;

/** The block a pick covers, kept inside the table; null when no cells are picked or the first one is gone. */
export function pickRange(pick: TablePick | null | undefined, t: Cells & { id: string }): CellRange | null {
  if (!pick || pick.id !== t.id || pick.r2 === undefined || pick.c2 === undefined) return null;
  const rows = t.cells.length, cols = t.cells[0]?.length ?? 0;
  if (pick.r < 0 || pick.c < 0 || pick.r >= rows || pick.c >= cols) return null;
  const r2 = Math.min(rows - 1, Math.max(0, pick.r2)), c2 = Math.min(cols - 1, Math.max(0, pick.c2));
  return { r0: Math.min(pick.r, r2), c0: Math.min(pick.c, c2), r1: Math.max(pick.r, r2), c1: Math.max(pick.c, c2) };
}

/** Every cell of a block, row by row. */
export function rangeCells(g: CellRange): [number, number][] {
  const out: [number, number][] = [];
  for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) out.push([r, c]);
  return out;
}

/** The pick after an arrow key: the picked cell moves one step, or with `extend` (Shift) the block's far corner does. */
export function movePick(pick: TablePick, dr: number, dc: number, extend: boolean, t: Cells): TablePick {
  const rows = t.cells.length, cols = t.cells[0]?.length ?? 1;
  const clamp = (v: number, n: number) => Math.min(n - 1, Math.max(0, v));
  if (extend) return { ...pick, r2: clamp((pick.r2 ?? pick.r) + dr, rows), c2: clamp((pick.c2 ?? pick.c) + dc, cols) };
  const r = clamp(pick.r + dr, rows), c = clamp(pick.c + dc, cols);
  return { id: pick.id, r, c, r2: r, c2: c };
}

type Styled = Pick<TableElement, "header" | "style" | "cellStyles" | "bold" | "italic" | "underline" | "strike" | "align">;
/** What a cell without a style of its own is drawn as: the table's style, bold in the header row (and the first column in looks that set it apart), aligned left. */
function tableStyle(t: Styled, r: number, c: number): Required<CellStyle> {
  return { bold: !!t.bold || cellBold(t, r, c), italic: !!t.italic, underline: !!t.underline, strike: !!t.strike, align: t.align ?? "left" };
}
/** The style a cell is drawn with: its own where it has one, the table's for the rest. */
export function cellStyle(t: Styled, r: number, c: number): Required<CellStyle> {
  return { ...tableStyle(t, r, c), ...t.cellStyles?.[key(r, c)] };
}

/**
 * The table's cell styles after `patch` is given to every cell of a block. Only what differs from the table's own style
 * is kept, so a table whose cells all follow it saves nothing (undefined).
 */
export function withCellStyles(t: Styled, g: CellRange, patch: CellStyle): Record<string, CellStyle> | undefined {
  const next: Record<string, CellStyle> = { ...t.cellStyles };
  for (const [r, c] of rangeCells(g)) {
    const base = tableStyle(t, r, c), merged: CellStyle = { ...next[key(r, c)], ...patch };
    for (const k of Object.keys(merged) as (keyof CellStyle)[]) if (merged[k] === undefined || merged[k] === base[k]) delete merged[k];
    if (Object.keys(merged).length) next[key(r, c)] = merged; else delete next[key(r, c)];
  }
  return Object.keys(next).length ? next : undefined;
}

/** The patch a style button gives a block: the style on, or off when every cell already has it. */
export function toggleCellStyle(t: Styled, g: CellRange, k: keyof TextStyle): CellStyle {
  return { [k]: !rangeCells(g).every(([r, c]) => cellStyle(t, r, c)[k]) };
}

/** The cells with the block's text removed. */
export function clearCells(cells: string[][], g: CellRange): string[][] {
  return cells.map((row, r) => (r < g.r0 || r > g.r1 ? row : row.map((v, c) => (c < g.c0 || c > g.c1 ? v : ""))));
}

// ── Copy and paste ─────────────────────────────────────────────────────────

/** Clipboard type for a copy of table cells (text, styles and colors); the text also goes as tab-separated plain text. */
export const CELLS_CLIP = "application/x-schema-cells";
/** A copied block: its text, and each cell's own style and color (null for none). */
export type CellsClip = {
  v: 1; cells: string[][]; styles: (CellStyle | null)[][]; paints: (TablePaint | null)[][];
  /** Row and column of the block's top left cell where it was copied: equations pasted elsewhere move the cells they name by as much. */
  at?: [number, number];
};

/** What a copy of a block takes. A cell brings the color it shows from its own, its row's or its column's. */
export function copyCells(t: Styled & Cells & Pick<TableElement, "colors">, g: CellRange): CellsClip {
  const rows: number[] = [], cols: number[] = [];
  for (let r = g.r0; r <= g.r1; r++) rows.push(r);
  for (let c = g.c0; c <= g.c1; c++) cols.push(c);
  const k = t.colors;
  return {
    v: 1, at: [g.r0, g.c0],
    cells: rows.map((r) => cols.map((c) => t.cells[r]?.[c] ?? "")),
    styles: rows.map((r) => cols.map((c) => t.cellStyles?.[key(r, c)] ?? null)),
    paints: rows.map((r) => cols.map((c) => {
      const p = { ...k?.cols?.[c], ...k?.rows?.[r], ...k?.cells?.[key(r, c)] };
      return p.fill || p.ink ? p : null;
    })),
  };
}

/** Rows of text as spreadsheets put them on the clipboard: tabs between cells, a line each, quotes around text with either. */
export function cellsToText(cells: string[][]): string {
  return cells.map((row) => row.map((v) => (/["\t\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join("\t")).join("\n");
}

/** Rows of text from what a spreadsheet (or cellsToText) put on the clipboard. Empty cells and rows are kept. */
export function textToCells(text: string): string[][] {
  const src = text.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (src[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === "\t") { row.push(field); field = ""; }
    else if (ch === "\n") { row.push(field); field = ""; rows.push(row); row = []; }
    else field += ch;
  }
  row.push(field);
  rows.push(row);
  return rows;
}

const STYLE_KEYS = ["bold", "italic", "underline", "strike"] as const;
/** A cell style read from the clipboard, with anything that isn't one dropped. */
function cleanStyle(v: unknown): CellStyle | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>, out: CellStyle = {};
  for (const k of STYLE_KEYS) if (typeof o[k] === "boolean") out[k] = o[k] as boolean;
  if (o.align === "left" || o.align === "center" || o.align === "right") out.align = o.align;
  return Object.keys(out).length ? out : null;
}
function cleanPaint(v: unknown): TablePaint | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>, hex = /^#[0-9a-f]{6}$/i, out: TablePaint = {};
  if (typeof o.fill === "string" && hex.test(o.fill)) out.fill = o.fill;
  if (typeof o.ink === "string" && hex.test(o.ink)) out.ink = o.ink;
  return out.fill || out.ink ? out : null;
}

/** A copied block read back from the clipboard's own type; null when it isn't one. */
export function readCellsClip(json: string): CellsClip | null {
  try {
    const d = JSON.parse(json) as Partial<CellsClip>;
    if (d?.v !== 1 || !Array.isArray(d.cells) || !d.cells.length || !d.cells.every((r) => Array.isArray(r) && r.every((v) => typeof v === "string"))) return null;
    const grid = <T,>(src: unknown, clean: (v: unknown) => T | null) =>
      d.cells!.map((row, r) => row.map((_, c) => clean((src as unknown[][] | undefined)?.[r]?.[c])));
    const at = Array.isArray(d.at) && d.at.length === 2 && d.at.every((v) => Number.isInteger(v) && v >= 0) ? { at: [d.at[0], d.at[1]] as [number, number] } : {};
    return { v: 1, cells: d.cells, styles: grid(d.styles, cleanStyle), paints: grid(d.paints, cleanPaint), ...at };
  } catch { return null; }
}

/**
 * The table after pasting a copied block with its top left cell at the block's. One copied cell fills the whole picked
 * block; anything larger is laid out from there and what would fall outside the table is left out. Styles and colors come
 * along when the copy has them (a copy from a spreadsheet is text only and keeps the cells' looks). Equations move the
 * cells they name with them. `range` is what the paste covered.
 */
export function pasteCells(t: Styled & Cells & Pick<TableElement, "colors">, at: CellRange, clip: Pick<CellsClip, "cells"> & Partial<CellsClip>):
  { cells: string[][]; cellStyles: Record<string, CellStyle> | undefined; colors: TableColors | undefined; range: CellRange } {
  const rows = t.cells.length, cols = t.cells[0]?.length ?? 0;
  const one = clip.cells.length === 1 && clip.cells[0].length === 1;
  const h = one ? at.r1 - at.r0 + 1 : clip.cells.length, w = one ? at.c1 - at.c0 + 1 : Math.max(...clip.cells.map((r) => r.length));
  const range = { r0: at.r0, c0: at.c0, r1: Math.min(rows - 1, at.r0 + h - 1), c1: Math.min(cols - 1, at.c0 + w - 1) };
  const cells = t.cells.map((row) => [...row]);
  let cellStyles = t.cellStyles ? { ...t.cellStyles } : undefined, colors = t.colors;
  for (const [r, c] of rangeCells(range)) {
    const i = one ? 0 : r - at.r0, j = one ? 0 : c - at.c0;
    const text = clip.cells[i]?.[j] ?? "";
    // An equation copied from another cell names the cells as far from it as before (=B2*C2 one row down is =B3*C3).
    cells[r][c] = clip.at ? shiftFormula(text, r - (clip.at[0] + i), c - (clip.at[1] + j)) : text;
    if (clip.styles) {
      const st = clip.styles[i]?.[j];
      if (st) (cellStyles ??= {})[key(r, c)] = st; else if (cellStyles) delete cellStyles[key(r, c)];
    }
    if (clip.paints) colors = withPaint(colors, { cell: [r, c] }, null), colors = withPaint(colors, { cell: [r, c] }, clip.paints[i]?.[j] ?? null);
  }
  if (cellStyles && !Object.keys(cellStyles).length) cellStyles = undefined;
  return { cells, cellStyles, colors, range };
}
