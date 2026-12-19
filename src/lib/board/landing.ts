/**
 * How something lands on the board when the person puts it there (a dropped file, an item placed from a panel or the
 * toolbar, a paste): it comes down from a little above the board over a soft shadow, settles with a small bounce, and a
 * ripple with a few sparkles leaves the spot. Everything here is the timing and the shapes; the canvas draws them.
 *
 * The whole landing stays under 400 ms (LAND_TOTAL_MS), however many items come in at once.
 */
export type LandBox = { x: number; y: number; width: number; height: number };

/** One item's fall and settle. */
export const LAND_MS = 300;
/** The part of LAND_MS spent coming down; the item touches the board then, and the ripple starts. */
export const LAND_IMPACT = 0.45;
/** Items that come in together land one after the other, the last one this long after the first. */
export const LAND_STAGGER_MS = 40;
/** The ripple and sparkles, from the moment an item touches the board. */
export const RIPPLE_MS = 215;
/** From the first frame to the last one of the last ripple. */
export const LAND_TOTAL_MS = LAND_STAGGER_MS + LAND_MS * LAND_IMPACT + RIPPLE_MS;

/** Items of one landing that are drawn landing each on its own; more than this come down as one piece. */
const EACH_MAX = 12;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export type LandPose = {
  /** The item's size, around its center (1: as it will stay). */
  scale: number;
  opacity: number;
  /** How far above the board it is, 1 (where it starts) to 0 (on the board): the shadow sits further off and softer the higher. */
  lift: number;
  /** How dark the shadow is, 0 to 1: it gathers as the item comes down and fades once it has settled. */
  shadow: number;
};

/**
 * An item `p` (0 to 1) of the way through its landing. `grow` is how much bigger it starts (see landGrow). It speeds up
 * on the way down, dips a little under its size as it touches, and comes back to exactly 1.
 */
export function landPose(p: number, grow: number): LandPose {
  p = clamp01(p);
  if (p < LAND_IMPACT) {
    const k = p / LAND_IMPACT, high = 1 - k * k;
    return { scale: 1 + grow * high, opacity: Math.min(1, k / 0.5), lift: high, shadow: 0.35 + 0.65 * k };
  }
  const u = (p - LAND_IMPACT) / (1 - LAND_IMPACT);
  if (u >= 1) return { scale: 1, opacity: 1, lift: 0, shadow: 0 };
  const bounce = Math.exp(-3 * u) * Math.sin(2 * Math.PI * u);
  return { scale: 1 - grow * 0.22 * bounce, opacity: 1, lift: 0, shadow: 1 - u };
}

/**
 * A copy pulled off an item (an Alt-drag): for PEEL_MS the copy under the pointer goes from solid to see-through, and the
 * original it leaves behind swells a little and comes back, as if it sprang back when the copy came off.
 */
export const PEEL_MS = 200;
/** The copy being set down where the drag ends: it turns solid, presses into the board with a small bounce, and a ripple leaves. */
export const COPY_DROP_MS = 260;

export type PeelPose = {
  /** How solid the copy still is, 1 (like the original) to 0 (the see-through copy it stays while dragged). */
  solid: number;
  /** The original's size, around its center. */
  scale: number;
};

/** A copy `p` (0 to 1) of the way through coming off its original. `grow` as for a landing (see landGrow). */
export function peelPose(p: number, grow: number): PeelPose {
  p = clamp01(p);
  if (p >= 1) return { solid: 0, scale: 1 };
  // The swell is quick up and slower down.
  return { solid: (1 - p) ** 3, scale: 1 + grow * 0.45 * Math.sin(Math.PI * Math.sqrt(p)) * (1 - p) };
}

/**
 * A dragged copy `p` (0 to 1) of the way through being set down. It starts as the dragged copy looked (its size, `ghost`
 * opacity), so nothing jumps when the pointer lets go, dips under its size, and ends exactly at 1 and solid.
 */
export function copyDropPose(p: number, grow: number, ghost: number): LandPose {
  p = clamp01(p);
  if (p >= 1) return { scale: 1, opacity: 1, lift: 0, shadow: 0 };
  const bounce = Math.exp(-3 * p) * Math.sin(2 * Math.PI * p);
  return {
    scale: 1 - grow * 0.5 * bounce,
    opacity: ghost + (1 - ghost) * Math.min(1, p / 0.3),
    lift: 0.35 * (1 - p) ** 2,
    shadow: Math.min(1, p / 0.15) * (1 - p),
  };
}

/**
 * How much bigger an item starts: enough that its edges travel about 22 px on screen, so a big picture doesn't sweep
 * across the view and a small sticker still visibly drops. `side` is its longest side on screen, in px.
 */
export function landGrow(side: number): number {
  return Math.min(0.16, Math.max(0.025, 44 / Math.max(1, side)));
}

export type LandItem = { id: string; type: string; groupId?: string; box: LandBox };
export type LandUnit = {
  ids: string[];
  box: LandBox;
  /** Milliseconds after the landing starts. */
  delay: number;
  /** False: the items appear where they are and only the ripple plays (too many to draw moving, or they can't be). */
  lifted: boolean;
  /** The shadow is a soft oval (a sticker, a shape, text) instead of a rounded box (a picture, a note, a card). */
  oval: boolean;
};

const BOXY = new Set(["image", "video", "sticky", "card", "doc", "embed", "frame", "table", "folder", "calendar", "rect", "topic", "sitemap"]);

function union(boxes: LandBox[]): LandBox {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of boxes) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height); }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * Splits what was added into the pieces that land. Separate items (a few dropped pictures, pasted notes) land one after
 * the other; a frame with its contents, a group, or anything joined by connectors lands as one piece, and so do more than
 * a dozen items. More than `max` items aren't moved at all: they appear, and one ripple goes around all of them.
 * `still` items (a video, or a note that opens for typing at once) stay where they are too.
 */
export function landUnits(items: LandItem[], max: number, still?: (it: LandItem) => boolean): LandUnit[] {
  if (!items.length) return [];
  const whole = (lifted: boolean): LandUnit[] => [{
    ids: items.map((i) => i.id), box: union(items.map((i) => i.box)), delay: 0, lifted,
    oval: items.length === 1 && !BOXY.has(items[0].type),
  }];
  if (items.length > max) return whole(false);
  if (items.length > 1 && (items.length > EACH_MAX || items.some((i) => i.type === "frame" || i.type === "connector" || i.groupId))) {
    return whole(!(still && items.some(still)));
  }
  return items.map((it, i) => ({
    ids: [it.id], box: it.box, lifted: !still?.(it), oval: !BOXY.has(it.type),
    delay: items.length > 1 ? Math.round((i / (items.length - 1)) * LAND_STAGGER_MS) : 0,
  }));
}

/**
 * Where the sparkles leave from (`fx`, `fy`: 0 to 1 across the landed box) and how far they fly, in px on screen, for a
 * box `w` by `h` px on screen. Always the same for a box.
 */
export function sparkles(w: number, h: number): { fx: number; fy: number; dx: number; dy: number; size: number; mint: boolean }[] {
  // Corners and the long sides' middles, each flying straight out from the center.
  const spots: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1], ...(w >= h ? [[0.5, 0], [0.5, 1]] : [[0, 0.5], [1, 0.5]]) as [number, number][]];
  return spots.map(([fx, fy], i) => {
    const vx = (fx - 0.5) * w, vy = (fy - 0.5) * h, len = Math.hypot(vx, vy) || 1;
    const far = 18 + (i % 3) * 5;
    return { fx, fy, dx: (vx / len) * far, dy: (vy / len) * far, size: 10 + (i % 2) * 4, mint: i % 2 === 1 };
  });
}
