// Sticky notes imported from Miro, made to look like the ones drawn here: the same words-to-note proportion and,
// where Miro's color has one, the same color as our own notes.
import { STICKY_COLORS, type BoardElement } from "./types";

/** Miro's sticky note colors (REST API v2 `fillColor` names). */
export const MIRO_STICKY_FILL: Record<string, string> = {
  gray: "#f5f6f8", light_yellow: "#fff9b1", yellow: "#f5d128", orange: "#ff9d48", light_green: "#d5f692", green: "#c9df56",
  dark_green: "#93d275", cyan: "#67c6c0", light_pink: "#ffcee0", pink: "#ea94bb", violet: "#c6a2d2", red: "#f0939d",
  light_blue: "#a6ccf5", blue: "#6cd8fa", dark_blue: "#9ea9ff", black: "#1a1a1a", white: "#ffffff",
};

/**
 * Miro colors that have a counterpart among our note colors take it, so an imported note looks like one drawn here
 * and its color shows as picked in the color menu. One Miro color per note color, so color coding survives; Miro's
 * other colors are kept as they are.
 */
const NATIVE: Record<string, string> = {
  light_yellow: STICKY_COLORS[0], light_pink: STICKY_COLORS[1], light_blue: STICKY_COLORS[2], light_green: STICKY_COLORS[3],
  violet: STICKY_COLORS[4], orange: STICKY_COLORS[5], gray: STICKY_COLORS[6],
};
const NATIVE_BY_HEX = new Map(Object.entries(NATIVE).map(([name, hex]) => [MIRO_STICKY_FILL[name], hex]));

/** Our color for a Miro sticky note color name, or undefined when Miro's name isn't one of its sticky colors. */
export function miroStickyFill(name: string | undefined): string | undefined {
  if (!name) return undefined;
  return NATIVE[name] ?? MIRO_STICKY_FILL[name];
}

/** A note drawn here is 180 across with words 18 high: a note of any size keeps that proportion. */
export function stickyFontFor(width: number, height: number): number {
  return Math.max(4, Math.round(Math.min(width, height) / 10));
}

/** Miro colors no note drawn here can have (white and black aside): a note with one came from a Miro import. */
const MIRO_ONLY = new Set(Object.entries(MIRO_STICKY_FILL).filter(([k]) => k !== "white" && k !== "black").map(([, v]) => v));

/**
 * What to change on a note brought in by an earlier Miro import, which kept Miro's color and set its words to at most
 * 36 whatever the note's size (tiny on a large note): our color for it, and words in proportion to the note.
 * Null for any other note, and for one already fixed, so it is safe to run on every board load.
 */
export function oldMiroStickyFix(el: BoardElement): Partial<BoardElement> | null {
  if (el.type !== "sticky" || !el.fill || !MIRO_ONLY.has(el.fill.toLowerCase())) return null;
  const patch: Partial<BoardElement> = {};
  const fill = NATIVE_BY_HEX.get(el.fill.toLowerCase());
  if (fill) patch.fill = fill;
  const size = stickyFontFor(el.width, el.height);
  if ((el.fontSize ?? 18) < size * 0.95) patch.fontSize = size;
  return Object.keys(patch).length ? patch : null;
}
