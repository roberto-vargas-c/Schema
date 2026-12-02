/**
 * Pen pressure: a stylus (Apple Pencil, a Wacom-style tablet, a Surface pen) reports how hard it
 * presses, and the line gets thinner or thicker with it (and, for the pencil, fainter or darker). A stroke drawn that way keeps one pressure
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

/**
 * Ink strength at pressure `p` for tips whose shade follows the press (the pencil): a share of the
 * stroke's own opacity, 1 at a normal press (0.5), fainter for a light touch, a little darker when
 * pressed hard (the stroke's opacity times this is capped at fully opaque when drawn).
 */
export function pressureShade(p: number): number {
  const q = Math.max(0, Math.min(1, Number.isFinite(p) ? p : 0.5));
  return Math.max(0.3, Math.min(1.2, 0.3 + 1.4 * q));
}

/** Shade steps a stroke is split into: fine enough that the steps don't show. */
const SHADE_STEPS = 24;

/**
 * A stroke whose shade follows its pressures, in runs of one shade each. A run's outline overlaps
 * the previous run's on the disc where they meet (`cut`), which is left out of the run when it is
 * drawn so the seam doesn't come out darker.
 */
export type ShadeRun = { path: Path2D; shade: number; cut?: Disc };

export function pressureShadeRuns(points: number[], pressures: number[], width: number): ShadeRun[] | null {
  if (typeof Path2D === "undefined") return null;
  const hit = shadeCache.get(points);
  if (hit && hit.pressures === pressures && hit.width === width) return hit.runs;
  const samples = sampleStroke(points, pressures, width, true);
  const step = (d: Disc) => Math.round(pressureShade(d.p ?? 0.5) * SHADE_STEPS);
  const runs: ShadeRun[] = [];
  let i = 0;
  while (i < samples.length) {
    const level = step(samples[i]);
    let j = i;
    while (j + 1 < samples.length && step(samples[j + 1]) === level) j++;
    // The run takes its discs plus the next run's first one, so the two meet without a gap.
    const end = Math.min(j + 1, samples.length - 1);
    const path = new Path2D();
    let prev: Disc | null = null;
    for (let k = i; k <= end; k++) {
      const d = samples[k];
      path.moveTo(d.x + d.r, d.y);
      path.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      if (prev) hull(path, prev, d);
      prev = d;
    }
    runs.push({ path, shade: level / SHADE_STEPS, ...(i > 0 ? { cut: samples[i] } : {}) });
    i = j + 1;
  }
  shadeCache.set(points, { pressures, width, runs });
  return runs;
}

const shadeCache = new WeakMap<number[], { pressures: number[]; width: number; runs: ShadeRun[] }>();

type Disc = { x: number; y: number; r: number; p?: number };
const cache = new WeakMap<number[], Map<string, { pressures: number[]; path: Path2D }>>();

/** Discs along the traced curve, close enough together that the joins between them stay smooth. */
export function sampleStroke(points: number[], pressures: number[], width: number, withPressure = false): Disc[] {
  const n = points.length / 2;
  const pr = (i: number) => pressures[i] ?? 0.5;
  const disc = (x: number, y: number, p: number): Disc =>
    withPressure ? { x, y, r: pressureWidth(width, p) / 2, p } : { x, y, r: pressureWidth(width, p) / 2 };
  if (n < 2) return n ? [disc(points[0], points[1], pr(0))] : [];
  const step = Math.max(0.25, Math.min(4, width * 0.5));
  const out: Disc[] = [disc(points[0], points[1], pr(0))];
  // A quadratic from (ax,ay) through control (cx,cy) to (bx,by), with the pressure blended the same
  // way (the width is linear in pressure, so the radius follows it too).
  const quad = (ax: number, ay: number, ap: number, cx: number, cy: number, cp: number, bx: number, by: number, bp: number) => {
    const len = Math.hypot(cx - ax, cy - ay) + Math.hypot(bx - cx, by - cy);
    const k = Math.max(1, Math.ceil(len / step));
    for (let j = 1; j <= k; j++) {
      const t = j / k, u = 1 - t;
      out.push(disc(u * u * ax + 2 * u * t * cx + t * t * bx, u * u * ay + 2 * u * t * cy + t * t * by, u * u * ap + 2 * u * t * cp + t * t * bp));
    }
  };
  let ax = points[0], ay = points[1], ap = pr(0);
  for (let i = 1; i < n - 1; i++) {
    const cx = points[2 * i], cy = points[2 * i + 1], cp = pr(i);
    const bx = (cx + points[2 * i + 2]) / 2, by = (cy + points[2 * i + 3]) / 2, bp = (cp + pr(i + 1)) / 2;
    quad(ax, ay, ap, cx, cy, cp, bx, by, bp);
    ax = bx; ay = by; ap = bp;
  }
  const lx = points[2 * n - 2], ly = points[2 * n - 1], lp = pr(n - 1);
  quad(ax, ay, ap, (ax + lx) / 2, (ay + ly) / 2, (ap + lp) / 2, lx, ly, lp);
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
