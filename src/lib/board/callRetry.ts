/**
 * Keeping a call's connections alive. Each pair of people in a call has one connection; the side with the
 * lower id (the caller) makes the offers. A connection that doesn't come up is never left alone: the caller
 * sends its offer again while nobody answered, then asks for new routes (an ICE restart), and now and then
 * starts the pair over. The other side only nudges the caller. After a while without a connection the pair
 * counts as in trouble, which the call says instead of "connecting…" forever.
 */

export type LinkHealth = {
  /** This side makes the offers. */
  caller: boolean;
  connected: boolean;
  /** The other side answered this side's latest offer. */
  answered: boolean;
  /** When the pair was made, or last lost its connection. */
  downSince: number;
  /** When this side last did something about it (or when the pair was made). */
  actedAt: number;
  /** How many times this side did something since it was last connected. */
  tries: number;
};

/** What to do next: nothing, send the offer again, ask for new routes, start the pair over, or (the answering side) nudge the caller. */
export type LinkStep = "wait" | "offer" | "restart" | "reset" | "nudge";

/** Not connected for this long: say so. */
export const TROUBLE_MS = 20_000;
const OFFER_MS = 4_000, RETRY_MS = 12_000, SLOW_MS = 30_000, NUDGE_MS = 10_000;

export function linkStep(l: LinkHealth, now: number): LinkStep {
  if (l.connected) return "wait";
  const waited = now - l.actedAt;
  if (!l.caller) return waited >= NUDGE_MS ? "nudge" : "wait";
  if (!l.answered) return waited >= (l.tries < 3 ? OFFER_MS : l.tries < 8 ? RETRY_MS : SLOW_MS) ? "offer" : "wait";
  if (waited < (l.tries < 4 ? RETRY_MS : SLOW_MS)) return "wait";
  // Every third try starts over, in case the connection itself is what broke.
  return l.tries % 3 === 2 ? "reset" : "restart";
}

export const inTrouble = (l: Pick<LinkHealth, "connected" | "downSince">, now: number) => !l.connected && now - l.downSince >= TROUBLE_MS;
