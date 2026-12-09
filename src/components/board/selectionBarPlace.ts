import type { BoardElement, ConnectorElement } from "@/lib/board/types";

export interface Rect { x: number; y: number; width: number; height: number }
export interface Camera { x: number; y: number; scale: number }

/** Board-space box around the items, rotation, connectors and strokes included. */
export function selectionBox(items: BoardElement[]): Rect | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x: number, y: number) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const e of items) {
    if (e.type === "connector") {
      const c = e as ConnectorElement;
      add(c.from.x, c.from.y); add(c.to.x, c.to.y);
      continue;
    }
    // Items turn around their top-left corner.
    const r = ((e.rotation || 0) * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
    for (const [dx, dy] of [[0, 0], [e.width, 0], [0, e.height], [e.width, e.height]]) add(e.x + dx * cos - dy * sin, e.y + dx * sin + dy * cos);
  }
  return Number.isFinite(x0) && Number.isFinite(y0) ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null;
}

export interface BarPlaceInput {
  /** The selection on screen, in the bar's container pixels. */
  sel: Rect;
  /** The bar's own size. */
  bar: { width: number; height: number };
  /** The container's size. */
  view: { width: number; height: number };
  /** Room kept free at the top for the board header, and at the bottom for the tool bar. */
  top: number; bottom: number;
  /** Room kept at the sides, and at the left for the tool rail. */
  side?: number; left?: number;
  /** Space between the selection and the bar when it sits above (clears the rotate handle) and below (clears the size label). */
  gapAbove: number; gapBelow: number;
  /** Phone: the bar spans the width, so only its top is placed. */
  fullWidth?: boolean;
}

export interface BarPlace { left: number; top: number; /** The bar's panels open upward: there's more room above it. */ up: boolean; where: "above" | "below" | "pinned" }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Where the selection's edit bar goes: centered just above the selection, or just below it when there's no room above, always
 * inside the visible board. When neither fits (the selection fills the screen or is partly off it) the bar stays on the edge of
 * the screen closest to where it would be.
 */
export function placeSelectionBar(p: BarPlaceInput): BarPlace {
  const side = p.side ?? 12, leftMin = Math.max(side, p.left ?? side);
  const minTop = p.top, maxTop = Math.max(minTop, p.view.height - p.bottom - p.bar.height);
  const above = p.sel.y - p.gapAbove - p.bar.height;
  const below = p.sel.y + p.sel.height + p.gapBelow;
  let top: number, where: BarPlace["where"];
  if (above >= minTop && above <= maxTop) { top = above; where = "above"; }
  else if (below >= minTop && below <= maxTop) { top = below; where = "below"; }
  else { top = clamp(above, minTop, maxTop); where = "pinned"; }
  const visibleCx = (clamp(p.sel.x, 0, p.view.width) + clamp(p.sel.x + p.sel.width, 0, p.view.width)) / 2;
  const left = p.fullWidth ? side : clamp(visibleCx - p.bar.width / 2, leftMin, Math.max(leftMin, p.view.width - side - p.bar.width));
  return { left: Math.round(left), top: Math.round(top), up: top + p.bar.height / 2 > p.view.height / 2, where };
}
