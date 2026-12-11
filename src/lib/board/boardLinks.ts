import type { BoardElement, EmbedElement } from "./types";

/**
 * Board links: a card on one board that opens another board (or one frame of it), so a project spread over several boards
 * can be walked through. The card keeps only the other board's id (and the frame's): its name, cover and drawing are asked
 * for by whoever looks at the card (/api/boards/<id>/card), so someone who can't open that board sees a locked card and
 * learns nothing of it, not even its name. Which boards link to a board ("Linked from") is read from the boards' previews,
 * which always keep their board links (see preview.ts).
 */

/** The board a card opens, and the frame on it to land on. */
export type BoardRef = { id: string; frame?: string };

/** Board ids are cuids; element ids are short base-36 strings. Both are checked loosely, only to keep junk out of addresses. */
const ID = /^[A-Za-z0-9_-]{6,64}$/;
export const isBoardId = (s: unknown): s is string => typeof s === "string" && ID.test(s);

/** The size of a new board link card. */
export const BOARD_LINK_SIZE = { width: 320, height: 240 } as const;
/** Height of the bar under the drawing, with the board's name. */
export const BOARD_LINK_BAR = 52;

/** Hosts Schema answers on, besides the page's own: a link copied from the live site still counts when the board is opened elsewhere. */
const APP_HOSTS = ["schematrace.app", "www.schematrace.app"];

/**
 * The board (and frame) a pasted address points at: `<origin>/board/<id>`, with `?at=<frame id>` for a frame. Only addresses on
 * this site (`origin`) or the live site count. A share link's token is not kept: the card opens for people who can open the board.
 */
export function boardRefFromUrl(raw: string, origin?: string): BoardRef | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  let own = APP_HOSTS.includes(u.hostname);
  if (!own && origin) { try { own = new URL(origin).host === u.host; } catch { /* not a URL */ } }
  if (!own) return null;
  const m = u.pathname.match(/^\/board\/([^/]+)\/?$/);
  if (!m || !isBoardId(m[1])) return null;
  const at = u.searchParams.get("at");
  return { id: m[1], ...(at && isBoardId(at) ? { frame: at } : {}) };
}

/** The address that opens a board link's board, on its frame when it has one. */
export function boardLinkPath(ref: BoardRef): string {
  return `/board/${encodeURIComponent(ref.id)}${ref.frame ? `?at=${encodeURIComponent(ref.frame)}` : ""}`;
}

/** The board a card links to, if it is a board link. */
export function boardRefOf(el: BoardElement | undefined | null): BoardRef | null {
  if (!el || el.type !== "embed") return null;
  const b = (el as EmbedElement).board;
  return b && isBoardId(b.id) ? b : null;
}

/** The boards these elements link to, each once, in the order they were found. */
export function linkedBoardIds(elements: BoardElement[]): string[] {
  const out = new Set<string>();
  for (const e of elements) { const r = boardRefOf(e); if (r) out.add(r.id); }
  return [...out];
}

/**
 * What a board's preview JSON holds when it links to `boardId`, to find the boards that do with a plain text search. preview.ts
 * writes a board link's ref with its id first, so this is always how it starts.
 */
export const backlinkNeedle = (boardId: string) => `"board":{"id":${JSON.stringify(boardId)}`;

/** What a board link card is told about the board it opens (/api/boards/<id>/card). */
export type LinkedBoardInfo =
  | { locked: true }
  | {
      locked?: false;
      title: string;
      /** Its cover picture, when it has one. */
      cover: string | null;
      /** When it last changed (ms): the preview is asked for with it, so it is fetched again only after a change. */
      version: number;
      /** The frame the card opens on: its title and where it is, so the card can draw that part of the board. Missing when it is gone. */
      frame?: { id: string; title: string; x: number; y: number; width: number; height: number } | null;
    };

/** The card's name for the board it opens: the board's, then the frame's when it opens on one. */
export function boardLinkLabel(info: LinkedBoardInfo | undefined, untitled: string): { title: string; sub: string | null } {
  if (!info || info.locked) return { title: "", sub: null };
  return { title: info.title.trim() || untitled, sub: info.frame?.title?.trim() || null };
}

/** Frames listed for picking where a link lands, top to bottom and left to right. */
export function framesToPick(elements: BoardElement[]): { id: string; title: string }[] {
  return elements
    .filter((e) => e.type === "frame" && isBoardId(e.id))
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((e) => ({ id: e.id, title: (e.text ?? "").trim() }));
}
