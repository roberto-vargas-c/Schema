/**
 * Stroke smoothing for the drawing tools: evens out the wobble of a hand-drawn line so curves come
 * out softer. The smoothed points are what gets saved, so every viewer (and older clients) sees the
 * same soft line without knowing about this setting.
 */
export type Smoothing = "off" | "low" | "medium" | "high";

export const SMOOTHING_LEVELS: { id: Smoothing; label: string }[] = [
  { id: "off", label: "Off" },
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
];

/** How far the smoothing reaches along the line, in screen pixels (Gaussian sigma). */
const SIGMA_PX: Record<Smoothing, number> = { off: 0, low: 4, medium: 8, high: 14 };
/** Spacing the line is resampled at before smoothing, in screen pixels. */
const STEP_PX = 2;
/** Points closer than this to the smoothed line are dropped afterwards, in screen pixels. */
const TOLERANCE_PX = 0.35;

/**
 * Smooth a stroke (flat [x0, y0, x1, y1, …] list in board units). `scale` is the board zoom, so the
 * strength feels the same on screen at any zoom. The first and last points stay where they were
 * drawn. Strokes of one segment (such as a Shift straight line) come back unchanged.
 */
export function smoothStroke(points: number[], level: Smoothing, scale = 1): number[] {
  const sigmaPx = SIGMA_PX[level] ?? 0;
  if (!sigmaPx || points.length < 6) return points;
  const k = 1 / (scale > 0 ? scale : 1);
  const pts = resample(points, STEP_PX * k);
  const n = pts.length / 2;
  if (n < 3) return points;
  const sigma = sigmaPx / STEP_PX; // in samples
  const reach = Math.ceil(sigma * 2.5);
  const weights = Array.from({ length: reach + 1 }, (_, d) => Math.exp(-(d * d) / (2 * sigma * sigma)));
  const out = new Array<number>(pts.length);
  for (let i = 0; i < n; i++) {
    // A symmetric window that narrows towards the ends, so the ends stay put and don't curl.
    const r = Math.min(reach, i, n - 1 - i);
    let sx = 0, sy = 0, sw = 0;
    for (let d = -r; d <= r; d++) {
      const w = weights[Math.abs(d)];
      sx += w * pts[2 * (i + d)]; sy += w * pts[2 * (i + d) + 1]; sw += w;
    }
    out[2 * i] = sx / sw; out[2 * i + 1] = sy / sw;
  }
  return simplify(out, TOLERANCE_PX * k);
}

/** Points spaced evenly along the line, so fast and slow parts of a stroke smooth alike. */
function resample(pts: number[], step: number): number[] {
  const out = [pts[0], pts[1]];
  let px = pts[0], py = pts[1], carry = 0;
  for (let i = 2; i < pts.length; i += 2) {
    const x = pts[i], y = pts[i + 1];
    const len = Math.hypot(x - px, y - py);
    if (len > 0) {
      let t = step - carry;
      while (t <= len) {
        out.push(px + ((x - px) * t) / len, py + ((y - py) * t) / len);
        t += step;
      }
      carry = len - (t - step);
    }
    px = x; py = y;
  }
  const lx = pts[pts.length - 2], ly = pts[pts.length - 1];
  if (out[out.length - 2] !== lx || out[out.length - 1] !== ly) out.push(lx, ly);
  return out;
}

/** Ramer–Douglas–Peucker: drop points that sit within `tol` of the line, keeping the shape. */
function simplify(pts: number[], tol: number): number[] {
  const n = pts.length / 2;
  if (n < 3) return pts;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ax = pts[2 * a], ay = pts[2 * a + 1], bx = pts[2 * b], by = pts[2 * b + 1];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    let far = -1, best = tol * tol;
    for (let i = a + 1; i < b; i++) {
      const x = pts[2 * i], y = pts[2 * i + 1];
      let t = len2 ? ((x - ax) * dx + (y - ay) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const ex = x - (ax + t * dx), ey = y - (ay + t * dy);
      const d2 = ex * ex + ey * ey;
      if (d2 > best) { best = d2; far = i; }
    }
    if (far >= 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[2 * i], pts[2 * i + 1]);
  return out;
}
