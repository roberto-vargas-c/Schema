import type { BoardElement, ConnectorElement, ConnectorEnd, ConnectorSide, PenElement } from "@/lib/board/types";

export type Rect = { x: number; y: number; width: number; height: number };
export type Camera = { x: number; y: number; scale: number };

export const MIN_SCALE = 0.01;
export const MAX_SCALE = 8;
export const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

export function bounds(el: BoardElement): Rect {
  return { x: el.x, y: el.y, width: el.width, height: el.height };
}

export function contains(outer: Rect, inner: Rect) {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
}

export function intersects(a: Rect, b: Rect) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export function normRect(x1: number, y1: number, x2: number, y2: number): Rect {
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
}

export function unionRect(rects: Rect[]): Rect | null {
  if (!rects.length) return null;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const r of rects) {
    x1 = Math.min(x1, r.x); y1 = Math.min(y1, r.y);
    x2 = Math.max(x2, r.x + r.width); y2 = Math.max(y2, r.y + r.height);
  }
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

const center = (r: Rect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

/** Point where the segment from the rect's center toward `toward` leaves the rect (plus a small gap). */
function edgePoint(r: Rect, toward: { x: number; y: number }, gap = 6) {
  const c = center(r);
  const dx = toward.x - c.x, dy = toward.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const hw = r.width / 2 + gap, hh = r.height / 2 + gap;
  const t = Math.min(hw / Math.abs(dx || 1e-9), hh / Math.abs(dy || 1e-9));
  return { x: c.x + dx * Math.min(t, 1), y: c.y + dy * Math.min(t, 1) };
}

/** Where an end sits on its own: the connection point it was dropped on, or the element's center, or its free point. */
function endAnchor(end: ConnectorEnd, el: BoardElement | undefined) {
  if (!el) return { x: end.x, y: end.y };
  return end.side ? sidePoint(bounds(el), end.side) : center(bounds(el));
}

/** Resolve a connector's endpoints, following the elements it's attached to. */
export function connectorPoints(c: ConnectorElement, byId: Map<string, BoardElement>) {
  const a = c.from.id ? byId.get(c.from.id) : undefined;
  const b = c.to.id ? byId.get(c.to.id) : undefined;
  const pa = endAnchor(c.from, a), pb = endAnchor(c.to, b);
  const start = a && !c.from.side ? edgePoint(bounds(a), pb) : pa;
  const end = b && !c.to.side ? edgePoint(bounds(b), pa) : pb;
  return [start.x, start.y, end.x, end.y];
}

/** How close, in screen pixels, the pointer must come to a connection point to take it. */
export const CONNECTION_POINT_REACH = 14;
/** How close, in screen pixels, the pointer must come to an element's outline to attach there. */
export const CONNECTION_EDGE_REACH = 7;

/** The four connection points of a box: the middle of each side. */
export function connectionPoints(r: Rect): { side: ConnectorSide; x: number; y: number }[] {
  return (["t", "r", "b", "l"] as ConnectorSide[]).map((side) => ({ side, ...sidePoint(r, side, 0) }));
}

/**
 * What a connector end at world point `p` would attach to. It attaches only where the user aims: on one of an element's
 * connection points (it then stays on that point), or on the element's outline (it then meets the edge facing the other
 * end). Anywhere else, including inside an element, the end stays a free point where it was dropped: a connector
 * drawn over a frame, a picture or a plan no longer snaps to it. `near` is the element under the pointer, attached or
 * not, so its points can be shown as a hint. Reaches are in screen pixels, so they feel the same at any zoom.
 */
export function connectorTarget(
  els: BoardElement[], p: { x: number; y: number }, zoom: number, excludeId?: string,
): { near?: BoardElement; id?: string; side?: ConnectorSide } {
  const reach = CONNECTION_POINT_REACH / zoom, edge = CONNECTION_EDGE_REACH / zoom;
  let near: BoardElement | undefined;
  for (let i = els.length - 1; i >= 0; i--) {
    const e = els[i];
    if (e.id === excludeId || e.type === "connector" || e.type === "pen") continue;
    const r = bounds(e);
    if (p.x < r.x - reach || p.x > r.x + r.width + reach || p.y < r.y - reach || p.y > r.y + r.height + reach) continue;
    let best: { side: ConnectorSide; d: number } | undefined;
    for (const q of connectionPoints(r)) {
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d <= reach && (!best || d < best.d)) best = { side: q.side, d };
    }
    if (best) return { near: e, id: e.id, side: best.side };
    const inside = p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
    const toEdge = inside
      ? Math.min(p.x - r.x, r.x + r.width - p.x, p.y - r.y, r.y + r.height - p.y)
      : Math.hypot(Math.max(r.x - p.x, 0, p.x - r.x - r.width), Math.max(r.y - p.y, 0, p.y - r.y - r.height));
    if (toEdge <= edge) return { near: e, id: e.id };
    // Inside an element but away from its outline: the end is free, and nothing below it is taken either.
    if (inside) { near = e; break; }
  }
  return { near };
}

/**
 * Whether a circle of radius `r` around world point `p` touches a pen stroke's line (its width counts).
 * Used by the eraser.
 */
export function penStrokeHit(el: PenElement, p: { x: number; y: number }, r: number): boolean {
  const pad = r + (el.strokeWidth ?? 2) / 2;
  // Quick reject with the stroke's box (rotation turns around x,y, so pad the box by its diagonal).
  const reach = el.rotation ? Math.hypot(el.width, el.height) : 0;
  if (p.x < el.x - reach - pad || p.x > el.x + el.width + reach + pad || p.y < el.y - reach - pad || p.y > el.y + el.height + reach + pad) return false;
  // Into the stroke's own frame: points are relative to x,y and rotate around it.
  let lx = p.x - el.x, ly = p.y - el.y;
  if (el.rotation) {
    const a = (-el.rotation * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    [lx, ly] = [lx * c - ly * s, lx * s + ly * c];
  }
  const pts = el.points;
  if (pts.length < 2) return false;
  if (pts.length < 4) return Math.hypot(lx - pts[0], ly - pts[1]) <= pad;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const ax = pts[i], ay = pts[i + 1], bx = pts[i + 2], by = pts[i + 3];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((lx - ax) * dx + (ly - ay) * dy) / len2)) : 0;
    if (Math.hypot(lx - (ax + t * dx), ly - (ay + t * dy)) <= pad) return true;
  }
  return false;
}

type Side = ConnectorSide;
function sidePoint(r: Rect, side: Side, gap = 6) {
  const c = center(r);
  if (side === "l") return { x: r.x - gap, y: c.y };
  if (side === "r") return { x: r.x + r.width + gap, y: c.y };
  if (side === "t") return { x: c.x, y: r.y - gap };
  return { x: c.x, y: r.y + r.height + gap };
}
const OUT: Record<Side, [number, number]> = { l: [-1, 0], r: [1, 0], t: [0, -1], b: [0, 1] };

/**
 * Points to draw a connector with. Curved and elbow connectors leave and enter elements through
 * the middle of a side; curved ones are a cubic Bézier (draw with `bezier`), elbows are orthogonal.
 */
export function connectorPath(c: ConnectorElement, byId: Map<string, BoardElement>): { points: number[]; bezier: boolean } {
  const style = c.style ?? "straight";
  if (style === "straight") return { points: connectorPoints(c, byId), bezier: false };
  const a = c.from.id ? byId.get(c.from.id) : undefined;
  const b = c.to.id ? byId.get(c.to.id) : undefined;
  const pa = endAnchor(c.from, a), pb = endAnchor(c.to, b);
  const dx = pb.x - pa.x, dy = pb.y - pa.y;
  const horiz = Math.abs(dx) >= Math.abs(dy);
  // An end dropped on a connection point keeps that side; otherwise the side facing the other end is used.
  const sa: Side = (a && c.from.side) || (horiz ? (dx >= 0 ? "r" : "l") : (dy >= 0 ? "b" : "t"));
  const sb: Side = (b && c.to.side) || (horiz ? (dx >= 0 ? "l" : "r") : (dy >= 0 ? "t" : "b"));
  const s = a ? sidePoint(bounds(a), sa) : pa;
  const e = b ? sidePoint(bounds(b), sb) : pb;
  if (style === "curved") {
    const k = Math.max(30, (horiz ? Math.abs(e.x - s.x) : Math.abs(e.y - s.y)) * 0.5);
    const [ax, ay] = OUT[sa], [bx, by] = OUT[sb];
    return { points: [s.x, s.y, s.x + ax * k, s.y + ay * k, e.x + bx * k, e.y + by * k, e.x, e.y], bezier: true };
  }
  const hA = sa === "l" || sa === "r", hB = sb === "l" || sb === "r";
  if (hA && hB) {
    const mx = (s.x + e.x) / 2;
    return { points: [s.x, s.y, mx, s.y, mx, e.y, e.x, e.y], bezier: false };
  }
  if (!hA && !hB) {
    const my = (s.y + e.y) / 2;
    return { points: [s.x, s.y, s.x, my, e.x, my, e.x, e.y], bezier: false };
  }
  // One side across, one up or down: a single corner.
  return { points: hA ? [s.x, s.y, e.x, s.y, e.x, e.y] : [s.x, s.y, s.x, e.y, e.x, e.y], bezier: false };
}

/** The middle of a connector's drawn line (by length along a straight or elbow line; t = ½ on a curve), where its caption sits. */
export function pathMiddle(points: number[], bezier: boolean): { x: number; y: number } {
  if (bezier && points.length >= 8) {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = points;
    return { x: (x0 + 3 * x1 + 3 * x2 + x3) / 8, y: (y0 + 3 * y1 + 3 * y2 + y3) / 8 };
  }
  const segs: number[] = [];
  for (let i = 0; i + 3 < points.length; i += 2) segs.push(Math.hypot(points[i + 2] - points[i], points[i + 3] - points[i + 1]));
  let left = segs.reduce((a, b) => a + b, 0) / 2;
  for (let k = 0; k < segs.length; k++) {
    if (left <= segs[k] || k === segs.length - 1) {
      const f = segs[k] ? Math.min(1, left / segs[k]) : 0, i = k * 2;
      return { x: points[i] + (points[i + 2] - points[i]) * f, y: points[i + 1] + (points[i + 3] - points[i + 1]) * f };
    }
    left -= segs[k];
  }
  return { x: points[0] ?? 0, y: points[1] ?? 0 };
}

/**
 * Points along a connector's drawn line, for hit tests: the corners of a straight or elbow line,
 * and samples along a curved one (its control points can sit well off the curve).
 */
export function connectorSamples(c: ConnectorElement, byId: Map<string, BoardElement>): { x: number; y: number }[] {
  const { points: p, bezier } = connectorPath(c, byId);
  if (!bezier || p.length < 8) {
    const out = [];
    for (let i = 0; i + 1 < p.length; i += 2) out.push({ x: p[i], y: p[i + 1] });
    return out;
  }
  const out = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t;
    out.push({ x: a * p[0] + b * p[2] + d * p[4] + e * p[6], y: a * p[1] + b * p[3] + d * p[5] + e * p[7] });
  }
  return out;
}

/**
 * Whether a selection box picks up a connector: when its whole line is inside the box, or when the
 * items at both of its ends are picked up too (so a mind map or flowchart comes along with its links).
 */
export function marqueeTakesConnector(
  c: ConnectorElement, box: Rect, byId: Map<string, BoardElement>, picked: Set<string>,
): boolean {
  if (c.from.id && c.to.id && picked.has(c.from.id) && picked.has(c.to.id)) return true;
  const inBox = (q: { x: number; y: number }) => q.x >= box.x && q.x <= box.x + box.width && q.y >= box.y && q.y <= box.y + box.height;
  return connectorSamples(c, byId).every(inBox);
}

/** A number CSS can parse: no exponent notation (`1e-7`), which JavaScript prints for tiny or huge values. */
export const cssNum = (n: number, digits = 3) => (Number.isFinite(n) ? Number(n.toFixed(digits)).toString() : "0");

/** Screen position of a world point for HTML laid over the board; follows the camera even mid-zoom, before React redraws. */
export const worldToScreenStyle = (x: number, y: number, dx = 0, dy = 0) => ({
  left: `calc(${cssNum(x)}px * var(--cam-s) + var(--cam-x) + ${cssNum(dx)}px)`,
  top: `calc(${cssNum(y)}px * var(--cam-s) + var(--cam-y) + ${cssNum(dy)}px)`,
});
