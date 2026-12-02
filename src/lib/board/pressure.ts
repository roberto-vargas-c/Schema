/**
 * Pen pressure: a stylus (Apple Pencil, a Wacom-style tablet, a Surface pen) reports how hard it
 * presses, and the line gets thinner or thicker with it. A stroke drawn that way keeps one pressure
 * per point (`PenElement.pressures`, 0–1); strokes drawn with a mouse or a finger have none and draw
 * as before, at their even width. `strokeWidth` stays the width at a normal press, so older clients
 * that don't know about pressure still draw the stroke at the width that was picked.
 */

/** Line width at pressure 0 and at pressure 1, as a share of the picked width (1 at a press of 0.5). */
const MIN_K = 0.3;
const MAX_K = 1.7;

/** Width of the line at pressure `p`, for a stroke of the picked `width`. */
export function pressureWidth(width: number, p: number): number {
  const q = Math.max(0, Math.min(1, Number.isFinite(p) ? p : 0.5));
  return width * (MIN_K + (MAX_K - MIN_K) * q);
}

/** The widest the line can get, for a stroke of the picked `width`. */
export const maxPressureWidth = (width: number) => width * MAX_K;

/**
 * Pressures worth keeping for a stroke: none when the input had no real pressure (a mouse, a finger,
 * or a pen that reports the same value throughout), so such strokes keep their even width.
 */
export function keptPressures(pressures: number[] | undefined, pointCount: number): number[] | undefined {
  if (!pressures || pressures.length !== pointCount || pointCount < 2) return undefined;
  let lo = Infinity, hi = -Infinity;
  for (const p of pressures) { if (!Number.isFinite(p)) return undefined; lo = Math.min(lo, p); hi = Math.max(hi, p); }
  if (hi - lo < 0.02) return undefined;
  return pressures.map((p) => Math.round(Math.max(0, Math.min(1, p)) * 1000) / 1000);
}

/** Pressure of a pointer event, or undefined when the device has none (anything but a pen). */
export function eventPressure(e: { pointerType?: string; pressure?: number } | undefined): number | undefined {
  if (!e || e.pointerType !== "pen" || typeof e.pressure !== "number") return undefined;
  return e.pressure;
}

/**
 * The outline of a stroke whose width follows its pressures, as one filled shape. The centre line is
 * the same curve the even strokes are traced along (quadratic curves through the midpoints), sampled
 * finely; each sample is a disc and neighbouring discs are joined by their tangent hull. All parts
 * wind the same way, so filling with the nonzero rule gives their union: one fill, with no darker
 * overlaps where the line crosses itself or turns sharply.
 */
export function pressureOutline(points: number[], pressures: number[], width: number): Path2D | null {
  if (typeof Path2D === "undefined") return null;
  const key = `${width}`;
  let byWidth = cache.get(points);
  const hit = byWidth?.get(key);
  if (hit && hit.pressures === pressures) return hit.path;
  const path = new Path2D();
  const samples = sampleStroke(points, pressures, width);
  let prev: Disc | null = null;
  for (const d of samples) {
    path.moveTo(d.x + d.r, d.y);
    path.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    if (prev) hull(path, prev, d);
    prev = d;
  }
  if (!byWidth) { byWidth = new Map(); cache.set(points, byWidth); }
  byWidth.set(key, { pressures, path });
  return path;
}

type Disc = { x: number; y: number; r: number };
const cache = new WeakMap<number[], Map<string, { pressures: number[]; path: Path2D }>>();

/** Discs along the traced curve, close enough together that the joins between them stay smooth. */
export function sampleStroke(points: number[], pressures: number[], width: number): Disc[] {
  const n = points.length / 2;
  const r = (i: number) => pressureWidth(width, pressures[i] ?? 0.5) / 2;
  if (n < 2) return n ? [{ x: points[0], y: points[1], r: r(0) }] : [];
  const step = Math.max(0.25, Math.min(4, width * 0.5));
  const out: Disc[] = [{ x: points[0], y: points[1], r: r(0) }];
  // A quadratic from (ax,ay,ar) through control (cx,cy,cr) to (bx,by,br), radius blended the same way.
  const quad = (ax: number, ay: number, ar: number, cx: number, cy: number, cr: number, bx: number, by: number, br: number) => {
    const len = Math.hypot(cx - ax, cy - ay) + Math.hypot(bx - cx, by - cy);
    const k = Math.max(1, Math.ceil(len / step));
    for (let j = 1; j <= k; j++) {
      const t = j / k, u = 1 - t;
      out.push({ x: u * u * ax + 2 * u * t * cx + t * t * bx, y: u * u * ay + 2 * u * t * cy + t * t * by, r: u * u * ar + 2 * u * t * cr + t * t * br });
    }
  };
  let ax = points[0], ay = points[1], ar = r(0);
  for (let i = 1; i < n - 1; i++) {
    const cx = points[2 * i], cy = points[2 * i + 1], cr = r(i);
    const bx = (cx + points[2 * i + 2]) / 2, by = (cy + points[2 * i + 3]) / 2, br = (cr + r(i + 1)) / 2;
    quad(ax, ay, ar, cx, cy, cr, bx, by, br);
    ax = bx; ay = by; ar = br;
  }
  const lx = points[2 * n - 2], ly = points[2 * n - 1], lr = r(n - 1);
  quad(ax, ay, ar, (ax + lx) / 2, (ay + ly) / 2, (ar + lr) / 2, lx, ly, lr);
  return out;
}

/** The tangent hull between two discs, wound like the discs (clockwise on screen). */
function hull(path: Path2D, a: Disc, b: Disc) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  if (d <= Math.abs(a.r - b.r) + 1e-6) return; // one disc holds the other
  const th = Math.atan2(dy, dx), al = Math.acos((a.r - b.r) / d);
  const p1x = a.x + a.r * Math.cos(th + al), p1y = a.y + a.r * Math.sin(th + al);
  const q1x = b.x + b.r * Math.cos(th + al), q1y = b.y + b.r * Math.sin(th + al);
  const q2x = b.x + b.r * Math.cos(th - al), q2y = b.y + b.r * Math.sin(th - al);
  const p2x = a.x + a.r * Math.cos(th - al), p2y = a.y + a.r * Math.sin(th - al);
  const area = (p1x * q1y - q1x * p1y) + (q1x * q2y - q2x * q1y) + (q2x * p2y - p2x * q2y) + (p2x * p1y - p1x * p2y);
  if (area >= 0) { path.moveTo(p1x, p1y); path.lineTo(q1x, q1y); path.lineTo(q2x, q2y); path.lineTo(p2x, p2y); }
  else { path.moveTo(p2x, p2y); path.lineTo(q2x, q2y); path.lineTo(q1x, q1y); path.lineTo(p1x, p1y); }
  path.closePath();
}
