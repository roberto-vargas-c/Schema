/**
 * The minimized call: a small bubble with only the cameras, which can be dragged anywhere on the screen.
 * Positions are the bubble's top-left corner in viewport pixels.
 */

export type Point = { x: number; y: number };
export type Size = { w: number; h: number };

/** Room kept between the bubble and the edge of the screen. */
export const BUBBLE_MARGIN = 8;
/** A press that moves less than this is a tap (opens the call again), not a drag. */
export const BUBBLE_TAP_SLOP = 6;
/** Tiles shown in the bubble before the rest become a "+N". */
export const BUBBLE_MAX_TILES = 3;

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

/** The bubble can be resized from its corner. Sizes are the width of one camera tile, in pixels (tiles are 4:3). */
export const BUBBLE_TILE_MIN = 56;
export const BUBBLE_TILE_MAX = 360;
export const BUBBLE_TILE_GAP = 4;
/** The size a bubble starts at: a little smaller on phones. */
export const bubbleStartWidth = (viewW: number) => (viewW >= 640 ? 128 : 96);

/** Keeps a tile width within its limits and the whole row of tiles within the screen. */
export function clampTileWidth(w: number, tiles: number, viewW: number, margin = BUBBLE_MARGIN): number {
  const n = Math.max(1, tiles);
  const room = Math.floor((viewW - 2 * margin - (n - 1) * BUBBLE_TILE_GAP) / n);
  return Math.round(Math.max(BUBBLE_TILE_MIN, Math.min(w, BUBBLE_TILE_MAX, room)));
}

/**
 * What the bubble shows at a size. The smallest is the bare camera; growing it adds who is muted, then names,
 * then the controls you reach for most (microphone, camera, full panel, leave) and how many are in the call.
 */
export type BubbleInfo = { level: "tiny" | "camera" | "names" | "controls"; muted: boolean; names: boolean; controls: boolean };
export function bubbleInfo(tileW: number): BubbleInfo {
  const level = tileW < 88 ? "tiny" : tileW < 160 ? "camera" : tileW < 232 ? "names" : "controls";
  return { level, muted: level !== "tiny", names: level === "names" || level === "controls", controls: level === "controls" };
}
