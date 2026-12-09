/**
 * Tells a mouse wheel from a trackpad, so the board can zoom with one and pan with the other.
 *
 * Browsers don't say which device a wheel event comes from, and one event alone is often not enough to tell: a fast
 * two-finger swipe sends big whole-number steps, just like a wheel notch, and a mouse on a Mac sends small fractional
 * ones, just like a trackpad. So the device is worked out when a run of events starts and kept until the run pauses:
 * a gesture never changes from panning to zooming halfway.
 */
export type WheelKind = "mouse" | "trackpad";

export type WheelSample = {
  deltaX: number;
  deltaY: number;
  /** 0: pixels, 1: lines, 2: pages. */
  deltaMode: number;
  /** The older `wheelDeltaY`, where the browser has it (Chrome, Edge, Safari): 120 a notch for a mouse wheel. */
  wheelDeltaY?: number;
  /** When the event happened, in milliseconds. */
  timeStamp: number;
};

/** Events closer together than this belong to one run. A trackpad's own momentum keeps a run going well within it. */
export const WHEEL_RUN_GAP_MS = 180;

/** What one event looks like on its own. */
export function wheelKindOf(e: WheelSample): WheelKind {
  // Lines or pages: a mouse wheel (Firefox).
  if (e.deltaMode !== 0) return "mouse";
  // A wheel only turns one way; anything that also moves sideways is fingers.
  if (e.deltaX !== 0) return "trackpad";
  const wd = e.wheelDeltaY;
  if (typeof wd === "number" && Number.isFinite(wd) && wd !== 0) {
    // A Mac trackpad reports exactly three times the pixels, a mouse wheel whole notches of 120.
    if (Math.abs(wd + 3 * e.deltaY) < 0.01) return "trackpad";
    return Math.abs(wd) % 120 === 0 ? "mouse" : "trackpad";
  }
  // No notch count to go by: a wheel moves straight up or down in big whole steps.
  return Math.abs(e.deltaY) >= 40 && Number.isInteger(e.deltaY) ? "mouse" : "trackpad";
}

/** A classifier that remembers the run it is in. Use one per board. */
export function createWheelClassifier(): (e: WheelSample) => WheelKind {
  let kind: WheelKind = "trackpad", last = -Infinity;
  return (e) => {
    const sameRun = e.timeStamp - last < WHEEL_RUN_GAP_MS && e.timeStamp >= last;
    last = e.timeStamp;
    // Lines and pages are certain, whatever came before.
    if (!sameRun || e.deltaMode !== 0) kind = wheelKindOf(e);
    return kind;
  };
}

/**
 * Easing for a zoom that glides to where the wheel sent it: how much of the remaining way to cover in `ms`.
 * The same on every screen refresh rate.
 */
export function zoomEase(ms: number, halfLifeMs = 45): number {
  return 1 - Math.pow(0.5, Math.max(0, ms) / halfLifeMs);
}
