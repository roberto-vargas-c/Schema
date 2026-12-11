/**
 * What happens live in a call besides the cameras: emoji reactions, raised hands and shared screens.
 * Raised hands and shared screens travel in presence (`hand`, `screen`: when they started); reactions are
 * signals to the people in the call, and float over the sender's picture for a moment.
 */

/** The reactions on offer. Anything else that arrives is dropped. */
export const CALL_REACTIONS = ["💖", "👍", "🎉", "👏", "😂", "😮", "😢", "🤔", "👎"] as const;
export const isCallReaction = (e: unknown): e is string => typeof e === "string" && (CALL_REACTIONS as readonly string[]).includes(e);

/** How long a reaction floats. Matches `call-react` in globals.css. */
export const REACTION_MS = 3000;
/** Reactions floating over one person at once; more than this and the oldest go. */
export const REACTIONS_PER_PERSON = 6;
/** The least time between two reactions of mine. */
export const REACTION_GAP_MS = 200;

export type CallReaction = { key: number; clientId: number; emoji: string; at: number; /** Where it rises, as a share of the picture's width. */ x: number };

let nextKey = 1;
/** Adds a reaction, lets go of the ones that have floated away, and keeps one person from filling the screen. */
export function addReaction(list: CallReaction[], clientId: number, emoji: string, now: number): CallReaction[] {
  const key = nextKey++;
  const live = list.filter((r) => now - r.at < REACTION_MS);
  const theirs = live.filter((r) => r.clientId === clientId);
  const drop = new Set(theirs.slice(0, Math.max(0, theirs.length - (REACTIONS_PER_PERSON - 1))).map((r) => r.key));
  // Spread them out so two in a row don't cover each other.
  const x = 12 + ((key * 37) % 60);
  return [...live.filter((r) => !drop.has(r.key)), { key, clientId, emoji, at: now, x }];
}

/** Whoever has a hand up, first raised first. */
export function raisedHands<T extends { call?: { hand?: number } | null }>(people: T[]): T[] {
  return people.filter((p) => !!p.call?.hand).sort((a, b) => a.call!.hand! - b.call!.hand!);
}

/**
 * Each pair connects with one audio slot and two video slots, in this order: the camera, then the shared screen.
 * Given the kinds of a connection's slots in order, says which slot is which. A page from before screen sharing
 * offers only one video slot, so it has no screen slot.
 */
export function callSlots(kinds: string[]): { audio: number; camera: number; screen: number } {
  const video = kinds.map((k, i) => (k === "video" ? i : -1)).filter((i) => i >= 0);
  return { audio: kinds.indexOf("audio"), camera: video[0] ?? -1, screen: video[1] ?? -1 };
}
