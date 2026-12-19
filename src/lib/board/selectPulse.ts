/**
 * What happens when the person selects something on the board: an outline comes in from a little outside the item and
 * closes onto its edges, where the selection border is, while a faint wash of the selection color fades off the item.
 * It is short enough that it never makes a click feel slow, and the item itself doesn't move, so it can be dragged at
 * once. Everything here is the timing and the shapes; the canvas draws them.
 */
export type PulseBox = { x: number; y: number; width: number; height: number };

/** One selection's outline closing in and fading. */
export const SELECT_PULSE_MS = 260;
/** How far outside the item the outline starts, in px on screen. */
export const SELECT_PULSE_PAD = 12;
/** Items selected together close in one after the other, the last one this long after the first. */
export const SELECT_STAGGER_MS = 60;
/** More items than this selected at once get one outline around all of them. */
export const SELECT_EACH_MAX = 24;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export type SelectPose = {
  /** How far outside the item's edges the outline is, in px on screen; 0 once it has closed. */
  pad: number;
  /** The outline's opacity. */
  ring: number;
  /** The outline's width, in px on screen. */
  width: number;
  /** The opacity of the wash of color over the item. */
  wash: number;
};

/**
 * The outline `p` (0 to 1) of the way through. It closes fast and slows as it arrives (it has arrived well before the
 * end), appears at once and fades over the last part; the wash is strongest right at the start.
 */
export function selectPose(p: number): SelectPose {
  p = clamp01(p);
  if (p >= 1) return { pad: 0, ring: 0, width: 1.5, wash: 0 };
  const close = clamp01(p / 0.6), out = 1 - (1 - close) ** 3;
  const fadeIn = Math.min(1, p / 0.12), fadeOut = Math.min(1, (1 - p) / 0.4);
  return {
    pad: SELECT_PULSE_PAD * (1 - out),
    ring: 0.9 * fadeIn * fadeOut,
    width: 2.5 - out,
    wash: 0.16 * fadeIn * (1 - p) ** 2,
  };
}

/** The ids in `next` that were not selected before, in the order they are in `next`. */
export function newlySelected(prev: readonly string[], next: readonly string[]): string[] {
  if (!next.length) return [];
  const had = new Set(prev);
  return next.filter((id) => !had.has(id));
}

export type PulseUnit = {
  /** The item the outline follows while it plays; none for the one outline around many items. */
  id?: string;
  box: PulseBox;
  rotation: number;
  /** ms after the selection that this outline starts. */
  delay: number;
};

/**
 * The outlines to play for items selected together: one each, left to right and top to bottom a moment apart, or a
 * single outline around all of them when there are more than `max`.
 */
export function pulseUnits(items: { id: string; box: PulseBox; rotation?: number }[], max = SELECT_EACH_MAX): PulseUnit[] {
  const ok = items.filter((it) => it.box.width > 0 && it.box.height > 0 && Number.isFinite(it.box.x) && Number.isFinite(it.box.y));
  if (!ok.length) return [];
  if (ok.length > max) {
    const x = Math.min(...ok.map((it) => it.box.x)), y = Math.min(...ok.map((it) => it.box.y));
    const r = Math.max(...ok.map((it) => it.box.x + it.box.width)), b = Math.max(...ok.map((it) => it.box.y + it.box.height));
    return [{ box: { x, y, width: r - x, height: b - y }, rotation: 0, delay: 0 }];
  }
  const order = ok.map((it, i) => ({ it, i })).sort((a, b) => a.it.box.x + a.it.box.y - (b.it.box.x + b.it.box.y) || a.i - b.i);
  const step = order.length > 1 ? SELECT_STAGGER_MS / (order.length - 1) : 0;
  return order.map(({ it }, n) => ({ id: it.id, box: it.box, rotation: it.rotation ?? 0, delay: n * step }));
}
