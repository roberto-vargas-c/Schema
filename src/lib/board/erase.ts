import type { PenElement } from "./types";
import { pressureWidth } from "./pressure";

/** What is left of a stroke after erasing: its points and, for a stroke drawn with pressure, one pressure per point. */
export type Piece = { points: number[]; pressures?: number[] };

/**
 * Precise eraser: the parts of a pen stroke that survive the eraser's path. `path` is the eraser's
 * track in board coordinates ([x0, y0, x1, y1, …]) and `r` its radius. Returns null when the eraser
 * never touched the ink, otherwise the remaining pieces as point lists in the stroke's own frame
 * (relative to its x,y, before rotation), which is empty when the whole stroke was wiped. A stroke
 * drawn with pressure is wiped where its ink actually is (thin where it was pressed lightly), and its
 * pieces keep their pressures.
 */
export function erasePieces(el: PenElement, path: number[], r: number): Piece[] | null {
  const pts = el.points;
  if (pts.length < 2 || path.length < 2) return null;
  const prs = el.pressures && el.pressures.length * 2 === pts.length ? el.pressures : undefined;
  const width = el.strokeWidth ?? 2;
  const padAt = (p: number | undefined) => r + (p === undefined ? width : pressureWidth(width, p)) / 2;
  // The eraser's track in the stroke's frame (points are relative to x,y and rotate around it).
  const a = el.rotation ? (-el.rotation * Math.PI) / 180 : 0, c = Math.cos(a), s = Math.sin(a);
  const local: number[] = [];
  for (let i = 0; i + 1 < path.length; i += 2) {
    const x = path[i] - el.x, y = path[i + 1] - el.y;
    local.push(a ? x * c - y * s : x, a ? x * s + y * c : y);
  }
  const hit = (x: number, y: number, pad: number) => {
    if (local.length < 4) return Math.hypot(x - local[0], y - local[1]) <= pad;
    for (let i = 0; i + 3 < local.length; i += 2) {
      const ax = local[i], ay = local[i + 1], dx = local[i + 2] - ax, dy = local[i + 3] - ay;
      // Cheap reject before the exact distance.
      if (x < Math.min(ax, ax + dx) - pad || x > Math.max(ax, ax + dx) + pad || y < Math.min(ay, ay + dy) - pad || y > Math.max(ay, ay + dy) + pad) continue;
      const len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
      if (Math.hypot(x - (ax + t * dx), y - (ay + t * dy)) <= pad) return true;
    }
    return false;
  };
  if (pts.length < 4) return hit(pts[0], pts[1], padAt(prs?.[0])) ? [] : null;

  // Walk the stroke in small steps so the cut lands within a fraction of the eraser's size. Each
  // sample remembers whether it is one of the stroke's own points: pieces keep those (so their
  // curves stay as drawn) plus the new ends where the eraser cut.
  const step = Math.max(r / 4, 0.05);
  const xs: number[] = [], ys: number[] = [], ps: number[] = [], own: boolean[] = [], gone: boolean[] = [];
  const add = (x: number, y: number, p: number | undefined, v: boolean) => {
    xs.push(x); ys.push(y); ps.push(p ?? 0); own.push(v); gone.push(hit(x, y, padAt(p)));
  };
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const ax = pts[i], ay = pts[i + 1], bx = pts[i + 2], by = pts[i + 3];
    const pa = prs?.[i / 2], pb = prs?.[i / 2 + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < n; k++) {
      add(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, pa === undefined ? undefined : pa + ((pb! - pa) * k) / n, k === 0);
    }
  }
  add(pts[pts.length - 2], pts[pts.length - 1], prs?.[prs.length - 1], true);
  if (!gone.includes(true)) return null;

  const pieces: Piece[] = [];
  let start = -1;
  for (let i = 0; i <= xs.length; i++) {
    if (i < xs.length && !gone[i]) { if (start < 0) start = i; continue; }
    if (start >= 0 && i - 1 > start) {
      const piece: number[] = [], pp: number[] = [];
      for (let j = start; j < i; j++) if (own[j] || j === start || j === i - 1) { piece.push(xs[j], ys[j]); pp.push(ps[j]); }
      pieces.push(prs ? { points: piece, pressures: pp } : { points: piece });
    }
    start = -1;
  }
  return pieces;
}

/** The pieces as strokes like the original (same ink, tip and author), each with its own box. */
export function pieceElements(el: PenElement, pieces: Piece[], newId: () => string): PenElement[] {
  return pieces.map(({ points: p, pressures }) => {
    const { pressures: _old, ...base } = el;
    void _old;
    const pr = pressures ? { pressures } : {};
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i + 1 < p.length; i += 2) {
      x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]);
    }
    // A rotated stroke turns around its x,y, so its pieces keep that frame; others get a tight box.
    if (el.rotation) return { ...base, ...pr, id: newId(), points: p, width: Math.max(1, x1), height: Math.max(1, y1) };
    return {
      ...base, ...pr, id: newId(), x: el.x + x0, y: el.y + y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0),
      points: p.map((v, i) => (i % 2 === 0 ? v - x0 : v - y0)),
    };
  });
}
