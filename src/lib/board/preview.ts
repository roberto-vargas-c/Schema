import * as Y from "yjs";
import { shownCells } from "./tableFormulas";
import { hiddenByCalendars, isDay } from "./calendar";
import { boardRefOf } from "./boardLinks";
import type { BoardElement, CalendarElement, CardElement, DocElement, EmbedElement, FolderElement, GenElement, ImageElement, PenElement, TableElement, WallElement } from "./types";

/**
 * A board's preview: a light copy of what is on it, for the drawing on its card in the boards list. It is worked out from the
 * board's elements whenever the board is saved (server/room.ts), and kept in `Board.preview` as JSON, so the list never
 * opens the board itself. Small things that would not show at card size are left out, long strokes keep fewer points,
 * texts are cut short, and only the board's own pictures are kept (drawn from their small previews).
 */
export type BoardPreview = { v: 1; elements: BoardElement[] };

/** The most elements a preview keeps: the biggest ones, when a board has more. */
export const PREVIEW_MAX_ELEMENTS = 250;
/** The most points a stroke, wall or area keeps. */
const MAX_POINTS = 40;
/** Text is cut to this many characters (a card shows a few words of each item at most). */
const MAX_TEXT = 90;
/** Items smaller than this share of the board's longest side are left out. */
const MIN_SHARE = 0.004;

const ASSET = /^\/api\/assets\/[0-9a-f]{32}$/;
const TEXTURE = /^\/textures\/[\w-]+\.webp$/;
/** Pictures a preview may show: the board's own files and bundled textures, never an outside address. */
const ownPicture = (src: unknown): src is string => typeof src === "string" && (ASSET.test(src) || TEXTURE.test(src));

const hostOf = (url: unknown) => {
  try { return new URL(String(url)).hostname.replace(/^www\./, ""); } catch { return undefined; }
};
const round = (n: number) => Math.round(n * 10) / 10;
const cut = (s: unknown, n = MAX_TEXT) => (typeof s === "string" ? (s.length > n ? `${s.slice(0, n - 1)}…` : s) : undefined);

/** Every other point of a long list, until it fits (points are x, y pairs). The last point is always kept. */
function fewer(points: number[], max = MAX_POINTS): number[] {
  const n = points.length / 2;
  if (n <= max) return points.map(round);
  const step = n / max, out: number[] = [];
  for (let i = 0; i < max - 1; i++) { const k = Math.floor(i * step) * 2; out.push(round(points[k]), round(points[k + 1])); }
  out.push(round(points[points.length - 2]), round(points[points.length - 1]));
  return out;
}

const finite = (e: BoardElement) =>
  e && typeof e === "object" && [e.x, e.y, e.width, e.height].every((v) => typeof v === "number" && Number.isFinite(v));

/** The parts of an element its preview draws. */
function slim(e: BoardElement): BoardElement | null {
  const base = {
    id: e.id, type: e.type, x: round(e.x), y: round(e.y), width: round(e.width), height: round(e.height),
    rotation: e.rotation ? round(e.rotation) : 0, z: e.z ?? 0, fill: e.fill, stroke: e.stroke,
    ...(e.text ? { text: cut(e.text) } : {}),
    ...(e.fontSize ? { fontSize: e.fontSize } : {}),
    ...(e.opacity !== undefined && e.opacity < 1 ? { opacity: e.opacity } : {}),
    ...(e.font ? { font: e.font } : {}),
    ...(e.bold ? { bold: true } : {}),
    ...(e.italic ? { italic: true } : {}),
    ...(e.underline ? { underline: true } : {}),
    ...(e.strike ? { strike: true } : {}),
    ...(e.align ? { align: e.align } : {}),
    ...(e.valign ? { valign: e.valign } : {}),
    ...(e.textColor ? { textColor: e.textColor } : {}),
    ...(e.weight ? { weight: e.weight } : {}),
    ...(e.pattern ? { pattern: e.pattern } : {}),
  } as BoardElement;
  const o = e as unknown as Record<string, unknown>;
  const add = (extra: Record<string, unknown>) => Object.assign(base, extra) as BoardElement;
  switch (e.type) {
    case "pen": {
      const p = e as PenElement;
      if (!Array.isArray(p.points) || p.points.length < 4) return null;
      return add({ points: fewer(p.points), strokeWidth: p.strokeWidth, ...(p.tip ? { tip: p.tip } : {}) });
    }
    case "dimension":
    case "area":
      return Array.isArray(o.points) ? add({ points: fewer(o.points as number[]) }) : null;
    case "wall": {
      const w = e as WallElement;
      return add(Array.isArray(w.points) ? { points: fewer(w.points), thickness: w.thickness, closed: w.closed } : {});
    }
    case "image": {
      const i = e as ImageElement;
      if (!ownPicture(i.src)) return add({ src: "" });
      return add({ src: i.src, ...(i.crop ? { crop: i.crop } : {}), ...(i.flipX ? { flipX: true } : {}), ...(i.flipY ? { flipY: true } : {}) });
    }
    case "embed": {
      const m = e as EmbedElement;
      // A board link keeps which board it opens (id first: "Linked from" looks for it this way, see backlinkNeedle).
      const ref = boardRefOf(m);
      if (ref) return add({ url: "", board: { id: ref.id, ...(ref.frame ? { frame: ref.frame } : {}) } });
      // The address itself is left out, so a link with no site name keeps its host to show.
      return add({ url: "", title: cut(m.title, 60), site: cut(m.site || hostOf(m.url), 40), ...(ownPicture(m.image) ? { image: m.image } : {}), ...(m.chip ? { chip: true } : {}) });
    }
    case "video":
      return add({ src: "" });
    case "model": {
      // The model file isn't needed to draw a small picture of the board; its poster is.
      const poster = (o as { poster?: string }).poster;
      return add({ src: "", ...(ownPicture(poster) ? { poster } : {}) });
    }
    case "connector": {
      const from = o.from as { id?: string; x: number; y: number } | undefined, to = o.to as typeof from;
      if (!from || !to) return null;
      return add({ from, to, arrowEnd: !!o.arrowEnd, arrowStart: !!o.arrowStart, ...(o.style ? { style: o.style } : {}) });
    }
    case "card":
      return add({ status: (e as CardElement).status });
    case "table": {
      const t = e as TableElement;
      if (!Array.isArray(t.cells) || !t.cells.length) return null;
      // Every row and column keeps its place (the grid is drawn whole); only the text in them is cut.
      const cells = shownCells(t.cells).slice(0, 40).map((row) => (Array.isArray(row) ? row.slice(0, 16).map((c) => cut(c, 24) ?? "") : []));
      return add({ cells, header: !!t.header, ...(t.colWidths && t.cells[0]?.length <= 16 ? { colWidths: t.colWidths } : {}),
        ...(t.rowHeights && t.cells.length <= 40 ? { rowHeights: t.rowHeights } : {}),
        ...(t.style ? { style: t.style } : {}), ...(t.colors && JSON.stringify(t.colors).length <= 2000 ? { colors: t.colors } : {}),
        ...(t.cellStyles && JSON.stringify(t.cellStyles).length <= 2000 ? { cellStyles: t.cellStyles } : {}) });
    }
    case "doc":
      return add({ title: cut((e as DocElement).title, 60) ?? "" });
    case "folder":
      return add({ title: cut((e as FolderElement).title, 40) ?? "", files: [] });
    case "gen": {
      // only the picture it shows, when it is one of the board's own files
      const g = e as GenElement;
      const pic = Array.isArray(g.pictures) ? g.pictures[Math.min(Math.max(0, Number(g.shown) || 0), g.pictures.length - 1)] : undefined;
      return add({ pictures: pic && ownPicture(pic.src) ? [{ src: pic.src, w: Number(pic.w) || 1, h: Number(pic.h) || 1 }] : [], shown: 0 });
    }
    case "calendar": {
      const c = e as CalendarElement;
      if (!isDay(c.start)) return null;
      return add({ view: c.view === "week" ? "week" : "month", start: c.start, weekStart: c.weekStart === 0 ? 0 : 1, ...(c.title ? { title: cut(c.title, 40) } : {}) });
    }
    case "shape":
      return add({ shape: o.shape });
    case "symbol":
      return add({ symbol: o.symbol });
    case "topic":
      return add({ root: o.root, level: o.level });
    case "sticker":
      return add({ ...(o.sticker ? { sticker: o.sticker } : {}), ...(o.emoji ? { emoji: o.emoji } : {}) });
    default:
      return base;
  }
}

/** The preview of a board with these elements. Private notes (face-down for everyone else) are left out. */
export function buildPreview(all: BoardElement[]): BoardPreview {
  // Items on a calendar's other months or weeks are put away, as on the board.
  const away = hiddenByCalendars(all);
  const els = all.filter((e) => finite(e) && !e.privateOwner && !away.has(e.id));
  const solid = els.filter((e) => e.type !== "connector");
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of solid) { x0 = Math.min(x0, e.x); y0 = Math.min(y0, e.y); x1 = Math.max(x1, e.x + e.width); y1 = Math.max(y1, e.y + e.height); }
  const side = solid.length ? Math.max(x1 - x0, y1 - y0, 1) : 1;
  const min = side * MIN_SHARE;
  // Board links are always kept, however small or many: the boards they open find them here ("Linked from").
  const links = els.filter((e) => !!boardRefOf(e));
  let keep = els.filter((e) => !boardRefOf(e) && (e.type === "connector" || e.type === "frame" || Math.max(Math.abs(e.width), Math.abs(e.height)) >= min));
  if (keep.length + links.length > PREVIEW_MAX_ELEMENTS) {
    const area = (e: BoardElement) => (e.type === "connector" ? 0 : Math.abs(e.width * e.height));
    keep = [...keep].sort((a, b) => area(b) - area(a)).slice(0, Math.max(0, PREVIEW_MAX_ELEMENTS - links.length));
  }
  keep = [...keep, ...links];
  const ids = new Set(keep.map((e) => e.id));
  const out: BoardElement[] = [];
  for (const e of keep.sort((a, b) => (a.z ?? 0) - (b.z ?? 0))) {
    // A connector is kept only when what it joins is.
    if (e.type === "connector") {
      const c = e as unknown as { from?: { id?: string }; to?: { id?: string } };
      if ((c.from?.id && !ids.has(c.from.id)) || (c.to?.id && !ids.has(c.to.id))) continue;
    }
    const s = slim(e);
    if (s) out.push(s);
  }
  return { v: 1, elements: out };
}

/** The preview of a board document. */
export function previewOfDoc(doc: Y.Doc): BoardPreview {
  const els: BoardElement[] = [];
  doc.getMap<BoardElement>("elements").forEach((e) => { els.push(e); });
  return buildPreview(els);
}

/** The preview of a board's saved content (an encoded Yjs update), or an empty one. */
export function previewOfContent(content: Uint8Array | null | undefined): BoardPreview {
  if (!content?.length) return { v: 1, elements: [] };
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, content);
    return previewOfDoc(doc);
  } finally {
    doc.destroy();
  }
}

/** Reads a stored preview; null when there is none or it can't be read. */
export function parsePreview(json: string | null | undefined): BoardPreview | null {
  if (!json) return null;
  try {
    const p = JSON.parse(json) as BoardPreview;
    return p && p.v === 1 && Array.isArray(p.elements) ? p : null;
  } catch {
    return null;
  }
}
