// Where and how big the author's name is drawn on a sticky note ("Authors on sticky notes").

/** The name's size on a standard 180 × 180 note. */
const BASE = 11;
const STANDARD = 180;
/** The name is at most this share of the size the note's words are drawn at, so it never outweighs them. */
const OF_WORDS = 0.8;
/** A name too long for the note is drawn smaller, down to this share of its size, before it is cut with "…". */
const SQUEEZE = 0.7;
/** Roughly how wide "…" plus two letters are, in font sizes: with less room than that the name is left out. */
const LEAST = 2.2;

export type AuthorLabel = { x: number; y: number; width: number; fontSize: number };

/**
 * The author's name on a sticky note: it grows and shrinks with the note (and so with the zoom, like the words),
 * stays smaller than the words, is drawn smaller when it would not fit, is cut with "…" only when it still does
 * not fit, and is left out (null) when the note has no room for it.
 *
 * `wordsSize` is the size the note's words are drawn at; `nameWidth` is the name's width per unit of font size.
 */
export function stickyAuthorLabel(el: { width: number; height: number }, wordsSize: number, nameWidth: number): AuthorLabel | null {
  const side = Math.min(el.width, el.height);
  if (!(side > 0) || !(wordsSize > 0)) return null;
  let fontSize = Math.min((BASE * side) / STANDARD, wordsSize * OF_WORDS);
  // The standard note keeps the name 10 from its sides and bottom; smaller and larger notes keep that proportion.
  const margin = fontSize * (10 / BASE);
  const width = el.width - margin * 2;
  if (width < fontSize * LEAST) return null;
  const natural = nameWidth * fontSize;
  if (natural > width) fontSize = Math.max(fontSize * SQUEEZE, (fontSize * width) / natural);
  return { x: margin, y: el.height - margin * 0.9 - fontSize, width, fontSize: Math.round(fontSize * 100) / 100 };
}
