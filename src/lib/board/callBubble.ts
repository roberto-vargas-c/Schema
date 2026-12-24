/**
 * The minimized call: a small panel with everyone's camera in a grid and the call's buttons under it, which can be
 * dragged anywhere on the screen and resized from its corner. Positions are its top-left corner in viewport pixels.
 */

export type Point = { x: number; y: number };
export type Size = { w: number; h: number };

/** Room kept between the bubble and the edge of the screen. */
export const BUBBLE_MARGIN = 8;
/** A press that moves less than this is a tap (opens the call again), not a drag. */
export const BUBBLE_TAP_SLOP = 6;
/** Tiles shown in the bubble before the rest become a "+N". */
export const BUBBLE_MAX_TILES = 6;

/** Keeps the whole bubble on screen. A bubble larger than the screen sticks to the top-left margin. */
export function clampBubble(p: Point, size: Size, view: Size, margin = BUBBLE_MARGIN): Point {
  const fit = (v: number, len: number, room: number) => Math.round(Math.max(margin, Math.min(v, room - len - margin)));
  return { x: fit(p.x, size.w, view.w), y: fit(p.y, size.h, view.h) };
}

/** Whether the pointer has travelled far enough from where it went down to count as dragging. */
export const isBubbleDrag = (dx: number, dy: number, slop = BUBBLE_TAP_SLOP) => Math.hypot(dx, dy) >= slop;

/** Who shows in the bubble: the first few of the others, and how many are left out. I am always shown as well. */
export function bubbleTiles<T>(others: T[], max = BUBBLE_MAX_TILES): { shown: T[]; more: number } {
  const shown = others.slice(0, Math.max(0, max - 1));
  return { shown, more: others.length - shown.length };
}

/** The bubble can be resized from its corner. Sizes are the width of the whole panel, in pixels. */
export const BUBBLE_MIN = 96;
export const BUBBLE_MAX = 560;
/** Room around the tiles, between them, and the height of the row of buttons. */
export const BUBBLE_PAD = 6;
export const BUBBLE_TILE_GAP = 4;
export const BUBBLE_BAR = 36;
/** The narrowest panel that still fits the buttons. */
export const BUBBLE_CONTROLS_MIN = 200;
/** The size a bubble starts at: a little smaller on phones. Both show the buttons. */
export const bubbleStartWidth = (viewW: number) => (viewW >= 640 ? 264 : 216);

/**
 * How the tiles are arranged: one above the other for two, two across from three on.
 * A tile left alone on the last row takes the whole row.
 */
export function bubbleGrid(tiles: number): { cols: number; rows: number; wideLast: boolean } {
  const n = Math.max(1, tiles), cols = n >= 3 ? 2 : 1;
  return { cols, rows: Math.ceil(n / cols), wideLast: cols === 2 && n % 2 === 1 };
}

/**
 * What the bubble shows at a size. The smallest is the bare camera; growing it adds who is muted, then names,
 * then the buttons (microphone, camera, share screen, more, leave).
 */
export type BubbleInfo = { level: "tiny" | "camera" | "names" | "controls"; muted: boolean; names: boolean; controls: boolean };
export function bubbleInfo(width: number, tiles = 1): BubbleInfo {
  const { cols } = bubbleGrid(tiles);
  const tileW = (width - 2 * BUBBLE_PAD - (cols - 1) * BUBBLE_TILE_GAP) / cols;
  const controls = width >= BUBBLE_CONTROLS_MIN;
  const level = controls ? "controls" : tileW >= 132 ? "names" : tileW >= 64 ? "camera" : "tiny";
  return { level, muted: level !== "tiny", names: controls ? tileW >= 84 : level === "names", controls };
}

/** The sizes of everything in a bubble this wide. Tiles are 4:3; the wide one on the last row is 2:1. */
export type BubbleLayout = { tile: Size; wide: Size; height: number; info: BubbleInfo };
export function bubbleLayout(width: number, tiles: number): BubbleLayout {
  const { cols, rows, wideLast } = bubbleGrid(tiles);
  const inner = width - 2 * BUBBLE_PAD;
  const w = Math.floor((inner - (cols - 1) * BUBBLE_TILE_GAP) / cols);
  const tile = { w, h: Math.round(w * 0.75) }, wide = { w: inner, h: Math.round(inner * 0.5) };
  const info = bubbleInfo(width, tiles);
  const height = 2 * BUBBLE_PAD + (rows - 1) * (tile.h + BUBBLE_TILE_GAP) + (wideLast ? wide.h : tile.h) + (info.controls ? BUBBLE_TILE_GAP + BUBBLE_BAR : 0);
  return { tile, wide, height, info };
}

/** Keeps the bubble's width within its limits and all of it within the screen, however many people it shows. */
export function clampBubbleWidth(w: number, tiles: number, view: Size, margin = BUBBLE_MARGIN): number {
  let width = Math.round(Math.max(BUBBLE_MIN, Math.min(w, BUBBLE_MAX, view.w - 2 * margin)));
  while (width > BUBBLE_MIN && bubbleLayout(width, tiles).height > view.h - 2 * margin) width -= 2;
  return width;
}
