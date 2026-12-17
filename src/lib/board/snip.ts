/** What the screenshot tool is about to take, in board units. */
export type SnipBox = { x: number; y: number; width: number; height: number };
export type SnipTarget = { rect: SnipBox; of: "area" | "item" | "frame" | "view" };

/** A box dragged smaller than this many screen pixels on a side counts as a click. */
export const SNIP_MIN_DRAG = 8;

/**
 * The part of the board a screenshot takes: the dragged box, or for a click (or before any drag) the item under the pointer, or
 * the whole view on empty space. The outline shown while pointing and the picture taken both come from here, so they can't differ.
 */
export function snipTarget(drag: SnipBox | null, hit: { box: SnipBox; frame?: boolean } | null | undefined, view: SnipBox, scale: number): SnipTarget {
  if (drag && drag.width * scale > SNIP_MIN_DRAG && drag.height * scale > SNIP_MIN_DRAG) return { rect: drag, of: "area" };
  if (hit && hit.box.width > 0 && hit.box.height > 0) return { rect: hit.box, of: hit.frame ? "frame" : "item" };
  return { rect: view, of: "view" };
}

/** The part of the board on screen, in board units. */
export function snipView(camera: { x: number; y: number; scale: number }, size: { width: number; height: number }): SnipBox {
  return { x: -camera.x / camera.scale, y: -camera.y / camera.scale, width: size.width / camera.scale, height: size.height / camera.scale };
}

/**
 * The four bands around `rect` inside `view`, which are dimmed so the part being taken stands out. Empty bands are left out, and
 * a rect that covers the view (or lies outside it) leaves nothing to dim around it.
 */
export function snipShade(rect: SnipBox, view: SnipBox): SnipBox[] {
  const vx1 = view.x + view.width, vy1 = view.y + view.height;
  const x0 = Math.max(view.x, Math.min(vx1, rect.x)), x1 = Math.max(view.x, Math.min(vx1, rect.x + rect.width));
  const y0 = Math.max(view.y, Math.min(vy1, rect.y)), y1 = Math.max(view.y, Math.min(vy1, rect.y + rect.height));
  return [
    { x: view.x, y: view.y, width: view.width, height: y0 - view.y },
    { x: view.x, y: y1, width: view.width, height: vy1 - y1 },
    { x: view.x, y: y0, width: x0 - view.x, height: y1 - y0 },
    { x: x1, y: y0, width: vx1 - x1, height: y1 - y0 },
  ].filter((b) => b.width > 0 && b.height > 0);
}

/** Whether part of `rect` lies outside the view, so the outline on the board can't show all of what is taken. */
export function snipBeyondView(rect: SnipBox, view: SnipBox): boolean {
  const e = 0.5;
  return rect.x < view.x - e || rect.y < view.y - e || rect.x + rect.width > view.x + view.width + e || rect.y + rect.height > view.y + view.height + e;
}

/** The size in pixels of the picture taken of `rect` (see the capture in GenFlow: at most 4 pixels a unit and 2560 on the long side). */
export function snipPixels(rect: SnipBox): { width: number; height: number; pixelsPerUnit: number } {
  const side = Math.max(rect.width, rect.height);
  const k = side > 0 ? Math.min(4, 2560 / side) : 0;
  return { width: Math.round(rect.width * k), height: Math.round(rect.height * k), pixelsPerUnit: k };
}
