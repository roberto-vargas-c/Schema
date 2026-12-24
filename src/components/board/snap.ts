/** Smart guides: a moved item, or the dragged edge of a resized one, snaps to other items' edges, centers and sizes. */

export type Box = { x: number; y: number; width: number; height: number };

/** One axis of a box: where it starts and how long it is. */
type Span = { start: number; size: number };
/** A snap found on one axis: how far the moving edge goes, and what it lined up with. */
type AxisSnap = { span: Span; dist: number; line?: number; sizeOf?: Box };

const lines = (s: Span) => [s.start, s.start + s.size / 2, s.start + s.size];

/**
 * Finds the closest snap within `thr` for one axis of the box being resized, when its start edge (`moveStart`),
 * its end edge, or both (centered scaling) move. Targets are the start, center and end lines of the other items,
 * the box's own center lined up with theirs, and their sizes.
 */
function snapAxis(s: Span, moveStart: boolean, others: Span[], thr: number, centered: boolean): AxisSnap | null {
  let best: AxisSnap | null = null;
  const take = (c: AxisSnap) => { if (c.dist <= thr && (!best || c.dist < best.dist)) best = c; };
  const end = s.start + s.size, mid = s.start + s.size / 2;
  for (const o of others) {
    for (const t of lines(o)) {
      if (centered) {
        // Both edges move around a fixed center: either edge may land on the line.
        const half = Math.abs(t - mid);
        take({ span: { start: mid - half, size: half * 2 }, dist: Math.abs(half - s.size / 2), line: t });
      } else if (moveStart) {
        take({ span: { start: t, size: end - t }, dist: Math.abs(t - s.start), line: t });
        // The box's center lines up with theirs: the moving edge goes twice as far as the center, and `dist` is how far the edge jumps.
        take({ span: { start: 2 * t - end, size: 2 * (end - t) }, dist: 2 * Math.abs(t - mid), line: t });
      } else {
        take({ span: { start: s.start, size: t - s.start }, dist: Math.abs(t - end), line: t });
        take({ span: { start: s.start, size: 2 * (t - s.start) }, dist: 2 * Math.abs(t - mid), line: t });
      }
    }
    // Same width (or height) as another item.
    const d = Math.abs(o.size - s.size);
    if (centered) take({ span: { start: mid - o.size / 2, size: o.size }, dist: d });
    else if (moveStart) take({ span: { start: end - o.size, size: o.size }, dist: d });
    else take({ span: { start: s.start, size: o.size }, dist: d });
  }
  const b = best as AxisSnap | null;
  return b && b.span.size > 0 ? b : null;
}

const xSpan = (b: Box): Span => ({ start: b.x, size: b.width });
const ySpan = (b: Box): Span => ({ start: b.y, size: b.height });

/**
 * Snaps a box being resized by `anchor` (a Konva Transformer anchor name such as "top-left" or "middle-right")
 * to the other items. `keepRatio` corners snap whichever side is closest and keep the proportions.
 * Returns the snapped box and the guide lines to draw (each [x1, y1, x2, y2]).
 */
export function snapResize(
  b: Box, anchor: string, others: Box[], thr: number, opts: { keepRatio?: boolean; centered?: boolean } = {},
): { box: Box; guides: number[][] } {
  const moveX = anchor.includes("left") || anchor.includes("right");
  const moveY = anchor.includes("top") || anchor.includes("bottom");
  const centered = !!opts.centered;
  let sx = moveX ? snapAxis(xSpan(b), anchor.includes("left"), others.map(xSpan), thr, centered) : null;
  let sy = moveY ? snapAxis(ySpan(b), anchor.includes("top"), others.map(ySpan), thr, centered) : null;
  let box = { ...b };
  if (moveX && moveY && opts.keepRatio) {
    // A corner keeping its proportions: follow the closer snap and size the other side from it.
    if (sx && sy) { if (sx.dist <= sy.dist) sy = null; else sx = null; }
    const ratio = b.width / b.height;
    if (sx) {
      const h = sx.span.size / ratio;
      box = { x: sx.span.start, width: sx.span.size, height: h, y: centered ? b.y + (b.height - h) / 2 : anchor.includes("top") ? b.y + b.height - h : b.y };
    } else if (sy) {
      const w = sy.span.size * ratio;
      box = { y: sy.span.start, height: sy.span.size, width: w, x: centered ? b.x + (b.width - w) / 2 : anchor.includes("left") ? b.x + b.width - w : b.x };
    }
  } else {
    if (sx) box = { ...box, x: sx.span.start, width: sx.span.size };
    if (sy) box = { ...box, y: sy.span.start, height: sy.span.size };
  }
  return { box, guides: [...guidesFor(sx, box, others, "x"), ...guidesFor(sy, box, others, "y")] };
}

const near = (v: number, list: number[]) => list.some((t) => Math.abs(t - v) < 0.5);

/** Guide lines for one axis' snap: a line through every item on it, or marks along the items of the same size. */
function guidesFor(s: AxisSnap | null, box: Box, others: Box[], axis: "x" | "y"): number[][] {
  if (!s) return [];
  const sp = axis === "x" ? xSpan : ySpan;
  if (s.line !== undefined) {
    const t = s.line;
    const hits = others.filter((o) => near(t, lines(sp(o))));
    if (axis === "x") {
      const y1 = Math.min(box.y, ...hits.map((o) => o.y)), y2 = Math.max(box.y + box.height, ...hits.map((o) => o.y + o.height));
      return [[t, y1 - 12, t, y2 + 12]];
    }
    const x1 = Math.min(box.x, ...hits.map((o) => o.x)), x2 = Math.max(box.x + box.width, ...hits.map((o) => o.x + o.width));
    return [[x1 - 12, t, x2 + 12, t]];
  }
  // Same size: a mark along the resized box and along each of the closest items of that size.
  const size = axis === "x" ? box.width : box.height;
  const same = others.filter((o) => Math.abs((axis === "x" ? o.width : o.height) - size) < 0.5);
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const dist = (o: Box) => Math.hypot(o.x + o.width / 2 - cx, o.y + o.height / 2 - cy);
  const marked = [box, ...same.sort((a, c) => dist(a) - dist(c)).slice(0, 3)];
  return marked.map((o) => (axis === "x"
    ? [o.x, o.y + o.height + 8, o.x + o.width, o.y + o.height + 8]
    : [o.x + o.width + 8, o.y, o.x + o.width + 8, o.y + o.height]));
}

/**
 * Snaps a box being moved to the left/center/right and top/middle/bottom lines of the other items when one is within
 * `thr`. Returns the nudge and the guide lines to draw (each [x1, y1, x2, y2]).
 */
export function snapMove(b: Box, others: Box[], thr: number): { dx: number; dy: number; guides: number[][] } {
  const xs = [b.x, b.x + b.width / 2, b.x + b.width], ys = [b.y, b.y + b.height / 2, b.y + b.height];
  let bestX: { d: number; at: number } | null = null, bestY: { d: number; at: number } | null = null;
  for (const o of others) {
    for (const t of [o.x, o.x + o.width / 2, o.x + o.width]) for (const v of xs) {
      const d = t - v;
      if (Math.abs(d) <= thr && (!bestX || Math.abs(d) < Math.abs(bestX.d))) bestX = { d, at: t };
    }
    for (const t of [o.y, o.y + o.height / 2, o.y + o.height]) for (const v of ys) {
      const d = t - v;
      if (Math.abs(d) <= thr && (!bestY || Math.abs(d) < Math.abs(bestY.d))) bestY = { d, at: t };
    }
  }
  const dx = bestX?.d ?? 0, dy = bestY?.d ?? 0;
  const nb = { x: b.x + dx, y: b.y + dy, width: b.width, height: b.height };
  const guides: number[][] = [];
  if (bestX) {
    // Span the guide over the moved box and every item sharing that line.
    const hits = others.filter((o) => near(bestX!.at, [o.x, o.x + o.width / 2, o.x + o.width]));
    const y1 = Math.min(nb.y, ...hits.map((o) => o.y)), y2 = Math.max(nb.y + nb.height, ...hits.map((o) => o.y + o.height));
    guides.push([bestX.at, y1 - 12, bestX.at, y2 + 12]);
  }
  if (bestY) {
    const hits = others.filter((o) => near(bestY!.at, [o.y, o.y + o.height / 2, o.y + o.height]));
    const x1 = Math.min(nb.x, ...hits.map((o) => o.x)), x2 = Math.max(nb.x + nb.width, ...hits.map((o) => o.x + o.width));
    guides.push([x1 - 12, bestY.at, x2 + 12, bestY.at]);
  }
  return { dx, dy, guides };
}
