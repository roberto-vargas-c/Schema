// Text pasted on the board: what it could become (a sticky note, a note per line, plain text, a document, a table,
// task cards) and the board items for the one the person picks.
import { CSV_LIMITS } from "./csv";
import { pastedNotes } from "./miro";
import { rowsForLines } from "./table";
import { textToCells } from "./tableCells";
import { makeElement, type BoardElement, type DocElement, type TableElement } from "./types";

export type PasteKind = "sticky" | "stickies" | "text" | "doc" | "table" | "cards";

/** A document's body as the clipboard code writes it (see DocNode in the board's clip.ts). */
type Node = { t: { insert: string }[] } | { n: string; a?: Record<string, string | number>; c: Node[] };

export type PastedText = {
  /** The whole text, line breaks as \n, trimmed. */
  text: string;
  /** The text split into pieces: paragraphs, lines or the blocks of the copied HTML. */
  parts: string[];
  /** The text as rows and columns, when it has more than one line or is laid out in columns. */
  cells: string[][] | null;
  /** True when the text came in columns (from a spreadsheet, a Markdown table, or lines of comma separated values). */
  tabular: boolean;
  /** What it can become, in the order offered. */
  kinds: PasteKind[];
  /** The one offered first. */
  suggested: PasteKind;
};

const MAX_ITEMS = 200;

const square = (rows: string[][]) => {
  const cols = Math.min(CSV_LIMITS.tableCols, Math.max(1, ...rows.map((r) => r.length)));
  return rows.slice(0, CSV_LIMITS.tableRows).map((r) => Array.from({ length: cols }, (_, i) => (r[i] ?? "").trim()));
};

/** Rows of a Markdown table (`| a | b |` lines; the `|---|---|` line is dropped), or null. */
function markdownTable(lines: string[]): string[][] | null {
  if (lines.length < 2 || !lines.every((l) => /^\|.*\|$/.test(l.trim()))) return null;
  const rows = lines.map((l) => l.trim().slice(1, -1).split("|").map((c) => c.trim()));
  const body = rows.filter((r) => !r.every((c) => /^:?-{2,}:?$/.test(c)));
  return body.length && body[0].length > 1 ? body : null;
}

/** Rows of lines that all hold the same number of commas or semicolons (two columns or more), or null. */
function separatedLines(lines: string[]): string[][] | null {
  if (lines.length < 2) return null;
  for (const d of [";", ","]) {
    const rows = lines.map((l) => l.split(d));
    // Sentences have commas too: a comma followed by a space on most lines reads as writing, not as columns.
    const prose = d === "," && lines.filter((l) => /,\s/.test(l)).length > lines.length / 2;
    if (!prose && rows[0].length > 1 && rows.every((r) => r.length === rows[0].length)) return rows;
  }
  return null;
}

/** Reads pasted text (and the HTML copied with it): what it holds and what it can become. Null when there is no text. */
export function readPastedText(plain: string, html = ""): PastedText | null {
  const parts = pastedNotes(plain, html).slice(0, MAX_ITEMS);
  const text = plain.replace(/\r\n?/g, "\n").trim() || parts.join("\n");
  if (!text) return null;
  const lines = text.split("\n").filter((l) => l.trim());
  const columns = text.includes("\t") ? textToCells(text).filter((r) => r.some((c) => c.trim())) : markdownTable(lines) ?? separatedLines(lines);
  const tabular = !!columns && columns.some((r) => r.length > 1);
  // Without columns, a table still takes the text a line per row.
  const cells = tabular ? square(columns!) : lines.length > 1 ? square(lines.map((l) => [l])) : null;
  const many = parts.length > 1;
  const kinds: PasteKind[] = ["sticky", ...(many ? ["stickies" as const] : []), "text", "doc", ...(cells ? ["table" as const] : []), ...(many ? ["cards" as const] : [])];
  // Headings mark writing with a structure: a document keeps it.
  const suggested: PasteKind = tabular ? "table" : /^#{1,3}\s+\S/m.test(text) ? "doc" : many && parts.every((t) => t.length <= 280) ? "stickies" : text.length > 600 ? "doc" : many ? "stickies" : "sticky";
  return { text, parts, cells, tabular, kinds, suggested };
}

const stickyFont = (t: string) => (t.length > 400 ? 11 : t.length > 120 ? 13 : t.length > 60 ? 15 : 18);

/** A sticky note's side for one long text: bigger as the text grows, so it stays readable. */
const stickySide = (t: string) => (t.length > 900 ? 420 : t.length > 400 ? 340 : t.length > 160 ? 260 : 200);

/** The document's title and body (which opens with the title): a short first line names it; `#` lines are headings and `-`/`*`/`•` lines a list. */
export function pastedDoc(text: string): { title: string; body: Node[]; preview: string } {
  const lines = text.split("\n");
  const first = lines.findIndex((l) => l.trim());
  const head = (lines[first] ?? "").trim().replace(/^#{1,6}\s+/, "");
  const more = lines.slice(first + 1).some((l) => l.trim());
  const titled = more && head.length <= 80;
  const title = titled ? head : head.length > 60 ? head.slice(0, 60).trimEnd() + "…" : head;
  const rest = titled ? lines.slice(first + 1) : lines;
  const leaf = (n: string, s: string, a?: Record<string, string | number>): Node => ({ n, ...(a ? { a } : {}), c: s ? [{ t: [{ insert: s }] }] : [] });
  // The editor's documents always open with their title, as a heading.
  const body: Node[] = [leaf("heading", title.slice(0, 120), { level: 1 })];
  let list: Node | null = null;
  let para: string[] = [];
  const flush = () => { if (para.length) body.push(leaf("paragraph", para.join(" "))); para = []; };
  for (const raw of rest) {
    const line = raw.trim();
    const h = line.match(/^(#{1,3})\s+(.+)$/);
    const li = line.match(/^(?:[-*•]|\d+[.)])\s+(.+)$/);
    if (!li) list = null;
    if (!line) flush();
    else if (h) { flush(); body.push(leaf("heading", h[2], { level: Math.max(2, h[1].length) })); }
    else if (li) {
      flush();
      if (!list) { list = { n: "bulletList", c: [] }; body.push(list); }
      (list as { c: Node[] }).c.push({ n: "listItem", c: [leaf("paragraph", li[1])] });
    } else if (text.includes("\n\n")) para.push(line); // Blank lines separate paragraphs: the lines between them are one.
    else body.push(leaf("paragraph", line));
  }
  flush();
  // The card's preview, as the editor writes it: the text under the title, list items with a bullet.
  const textOf = (n: Node): string => ("t" in n ? n.t.map((d) => d.insert).join("") : n.c.map(textOf).join(""));
  const preview = body.slice(1).map((n) => ("n" in n && n.n === "bulletList" ? n.c.map((li) => `• ${textOf(li)}`).join("\n") : textOf(n))).filter(Boolean).join("\n").slice(0, 600);
  return { title: title.slice(0, 120), body, preview };
}

export type PastedItems = { elements: BoardElement[]; /** Bodies of new documents, by item id. */ docs: Record<string, Node[]> };

/** The board items for pasted text as `kind`, centered on `c`. */
export function pastedTextItems(p: PastedText, kind: PasteKind, c: { x: number; y: number }): PastedItems {
  const z = Date.now();
  const grid = (items: string[], w: number, h: number, gap: number, make: (t: string, x: number, y: number, i: number) => BoardElement, wide = 1) => {
    const cols = Math.max(1, Math.ceil(Math.sqrt(items.length * wide)));
    const rows = Math.ceil(items.length / cols);
    const x0 = c.x - (cols * (w + gap) - gap) / 2, y0 = c.y - (rows * (h + gap) - gap) / 2;
    return items.map((t, i) => make(t, x0 + (i % cols) * (w + gap), y0 + Math.floor(i / cols) * (h + gap), i));
  };
  switch (kind) {
    case "stickies":
      return { docs: {}, elements: grid(p.parts, 200, 200, 24, (t, x, y, i) => makeElement("sticky", x, y, { width: 200, height: 200, text: t, z: z + i, fontSize: stickyFont(t) })) };
    case "cards":
      return { docs: {}, elements: grid(p.parts, 260, 120, 20, (t, x, y, i) => makeElement("card", x, y, { text: t.replace(/\s*\n\s*/g, " ").slice(0, 300), z: z + i }), 0.6) };
    case "text": {
      const fontSize = p.text.length > 80 ? 16 : 24;
      const width = p.text.length > 80 ? 460 : Math.max(120, Math.min(460, Math.max(...p.text.split("\n").map((l) => l.length)) * fontSize * 0.6 + 16));
      const perLine = Math.max(8, Math.floor(width / (fontSize * 0.55)));
      const wrapped = p.text.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0);
      const height = Math.ceil(wrapped * fontSize * 1.35) + 8;
      return { docs: {}, elements: [makeElement("text", c.x - width / 2, c.y - height / 2, { width, height, text: p.text, fontSize, align: "left", z })] };
    }
    case "doc": {
      const d = pastedDoc(p.text);
      const el = makeElement("doc", c.x - 170, c.y - 200, { width: 340, height: 400, text: d.preview, z, ...(d.title ? { title: d.title } : {}) } as Partial<DocElement>);
      return { docs: { [el.id]: d.body }, elements: [el] };
    }
    case "table": {
      const cells = p.cells ?? [[p.text]];
      const width = Math.max(240, cells[0].length * 160);
      const size = rowsForLines(cells, 40);
      const el = makeElement("table", c.x - width / 2, c.y - size.height / 2, { width, ...size, cells, header: p.tabular && cells.length > 1, z } as Partial<TableElement>);
      return { docs: {}, elements: [el] };
    }
    default: {
      const side = stickySide(p.text);
      return { docs: {}, elements: [makeElement("sticky", c.x - side / 2, c.y - side / 2, { width: side, height: side, text: p.text, z, fontSize: stickyFont(p.text) })] };
    }
  }
}
