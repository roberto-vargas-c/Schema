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
  return smoothPressureStroke(points, undefined, level, scale).points;
}

/**
 * The same, for a stroke that has a pen pressure per point: the pressures are carried along the
 * smoothed line (and softened with it, which evens out a stylus's jitter), one per returned point.
 */
export function smoothPressureStroke(points: number[], pressures: number[] | undefined, level: Smoothing, scale = 1): { points: number[]; pressures?: number[] } {
  const sigmaPx = SIGMA_PX[level] ?? 0;
  const pr = pressures && pressures.length * 2 === points.length ? pressures : undefined;
  if (!sigmaPx || points.length < 6) return { points, pressures: pr };
  const k = 1 / (scale > 0 ? scale : 1);
  const { pts, ps } = resample(points, pr, STEP_PX * k);
  const n = pts.length / 2;
  if (n < 3) return { points, pressures: pr };
  const sigma = sigmaPx / STEP_PX; // in samples
  const reach = Math.ceil(sigma * 2.5);
  const weights = Array.from({ length: reach + 1 }, (_, d) => Math.exp(-(d * d) / (2 * sigma * sigma)));
  const out = new Array<number>(pts.length);
  const outP = ps ? new Array<number>(n) : undefined;
  for (let i = 0; i < n; i++) {
    // A symmetric window that narrows towards the ends, so the ends stay put and don't curl.
    const r = Math.min(reach, i, n - 1 - i);
    let sx = 0, sy = 0, sp = 0, sw = 0;
    for (let d = -r; d <= r; d++) {
      const w = weights[Math.abs(d)];
      sx += w * pts[2 * (i + d)]; sy += w * pts[2 * (i + d) + 1]; sw += w;
      if (ps) sp += w * ps[i + d];
    }
    out[2 * i] = sx / sw; out[2 * i + 1] = sy / sw;
    if (outP) outP[i] = sp / sw;
  }
  return simplify(out, outP, TOLERANCE_PX * k);
}

/** Points spaced evenly along the line, so fast and slow parts of a stroke smooth alike. */
function resample(pts: number[], prs: number[] | undefined, step: number): { pts: number[]; ps?: number[] } {
  const out = [pts[0], pts[1]];
  const ps = prs ? [prs[0]] : undefined;
  let px = pts[0], py = pts[1], pp = prs?.[0] ?? 0, carry = 0;
  for (let i = 2; i < pts.length; i += 2) {
    const x = pts[i], y = pts[i + 1], p = prs?.[i / 2] ?? 0;
    const len = Math.hypot(x - px, y - py);
    if (len > 0) {
      let t = step - carry;
      while (t <= len) {
        out.push(px + ((x - px) * t) / len, py + ((y - py) * t) / len);
        ps?.push(pp + ((p - pp) * t) / len);
        t += step;
      }
      carry = len - (t - step);
    }
    px = x; py = y; pp = p;
  }
  const lx = pts[pts.length - 2], ly = pts[pts.length - 1];
  if (out[out.length - 2] !== lx || out[out.length - 1] !== ly) { out.push(lx, ly); ps?.push(prs![prs!.length - 1]); }
  return { pts: out, ps };
}

/** How far a dropped point's pressure may be from the line between the kept ones. */
const PRESSURE_TOLERANCE = 0.03;

/**
 * Ramer–Douglas–Peucker: drop points that sit within `tol` of the line, keeping the shape. With
 * pressures, a point is also kept where dropping it would flatten a change in the line's width.
 */
function simplify(pts: number[], ps: number[] | undefined, tol: number): { points: number[]; pressures?: number[] } {
  const n = pts.length / 2;
  if (n < 3) return { points: pts, pressures: ps };
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ax = pts[2 * a], ay = pts[2 * a + 1], bx = pts[2 * b], by = pts[2 * b + 1];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    let far = -1, best = 1;
    for (let i = a + 1; i < b; i++) {
      const x = pts[2 * i], y = pts[2 * i + 1];
      let t = len2 ? ((x - ax) * dx + (y - ay) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const ex = x - (ax + t * dx), ey = y - (ay + t * dy);
      // How far out of tolerance the point is (above 1 means it has to stay).
      let score = (ex * ex + ey * ey) / (tol * tol);
      if (ps) {
        const f = (i - a) / (b - a), dp = (ps[i] - (ps[a] + (ps[b] - ps[a]) * f)) / PRESSURE_TOLERANCE;
        score = Math.max(score, dp * dp);
      }
      if (score > best) { best = score; far = i; }
    }
    if (far >= 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  const out: number[] = [];
  const outP: number[] | undefined = ps ? [] : undefined;
  for (let i = 0; i < n; i++) if (keep[i]) { out.push(pts[2 * i], pts[2 * i + 1]); outP?.push(ps![i]); }
  return { points: out, pressures: outP };
}
