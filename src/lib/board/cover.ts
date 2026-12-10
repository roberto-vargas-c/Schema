import type { BoardElement, FolderElement, GenElement, ImageElement } from "./types";

/**
 * A board's cover: a picture its card in the boards list shows instead of the drawing of the board. Either a picture already on
 * the board or one uploaded for it; both are stored as a copy sized for the card (COVER_MAX_PX), uploaded to the board like any
 * other file, and `Board.cover` keeps its address.
 */

/** Longest side of a stored cover, in pixels: sharp on a card at twice the screen's pixels, light to load in a long list. */
export const COVER_MAX_PX = 1200;
/** The most pictures the cover picker lists (the biggest ones on the board). */
export const COVER_MAX_PICTURES = 150;

const ASSET = /^\/api\/assets\/[0-9a-f]{32}$/;
/** A cover address: one of the app's own files, never an outside address. */
export const isCoverSrc = (src: unknown): src is string => typeof src === "string" && ASSET.test(src);

export type CoverPicture = { src: string; width: number; height: number };

const STILL = /^image\/(png|jpeg|gif|webp)$/;

/**
 * The pictures on a board that can become its cover, biggest first, each once: pictures and PDF pages, and pictures kept in
 * folders. Private notes' pictures and outside addresses are left out.
 */
export function coverPictures(elements: Iterable<BoardElement>): CoverPicture[] {
  const found = new Map<string, CoverPicture>();
  const add = (src: string, width: number, height: number) => {
    const area = Math.abs(width * height) || 1;
    const had = found.get(src);
    if (!had || Math.abs(had.width * had.height) < area) found.set(src, { src, width: Math.abs(width) || 1, height: Math.abs(height) || 1 });
  };
  for (const e of elements) {
    if (!e || typeof e !== "object" || e.privateOwner) continue;
    if (e.type === "image") {
      const i = e as ImageElement;
      if (isCoverSrc(i.src)) add(i.src, Number(i.width) || 1, Number(i.height) || 1);
    } else if (e.type === "gen") {
      for (const g of (e as GenElement).pictures ?? []) if (g && isCoverSrc(g.src)) add(g.src, Number(g.w) || 1, Number(g.h) || 1);
    } else if (e.type === "folder") {
      for (const f of (e as FolderElement).files ?? []) {
        if (f && isCoverSrc(f.url) && STILL.test(f.type ?? "")) add(f.url, 1, 1);
      }
    }
  }
  return [...found.values()].sort((a, b) => b.width * b.height - a.width * a.height).slice(0, COVER_MAX_PICTURES);
}
