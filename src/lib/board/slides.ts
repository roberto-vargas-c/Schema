import type { BoardElement, SlideInfo } from "./types";

// A board's presentation. Frames are the slides. Until someone picks slides, every frame plays, in reading order (the way
// Present always worked). Once any frame is marked as a slide (`slide` on the frame), only the marked frames play, in the
// order of their `n`, and the hidden ones are skipped. Everything here is plain data in, patches out; nothing is saved here.

export const SLIDE_W = 1600, SLIDE_H = 900;
/** Room left between slides laid out on the board. */
export const SLIDE_GAP = 120;
export const NOTES_MAX = 4000;

type Patch = { id: string; patch: Partial<BoardElement> };

/** Frames left to right, top to bottom. */
export function readingOrder<T extends BoardElement>(frames: T[]): T[] {
  return [...frames].sort((a, b) => (Math.abs(a.y - b.y) < Math.min(a.height, b.height) / 2 ? a.x - b.x : a.y - b.y));
}

const validSlide = (s: unknown): s is SlideInfo => !!s && typeof s === "object" && Number.isFinite((s as SlideInfo).n);

export type Deck = {
  /** True once slides were picked; false while every frame plays. */
  picked: boolean;
  /** The slides in order, hidden ones included. */
  slides: BoardElement[];
  /** Frames that are not slides (none until slides were picked). */
  others: BoardElement[];
};

export function deckOf(elements: BoardElement[]): Deck {
  const frames = readingOrder(elements.filter((e) => e.type === "frame" && !e.privateOwner));
  const marked = frames.filter((f) => validSlide(f.slide));
  if (!marked.length) return { picked: false, slides: frames, others: [] };
  // Frames with the same number (a pasted copy, two people adding at once) keep their reading order.
  const at = new Map(frames.map((f, i) => [f.id, i]));
  const slides = [...marked].sort((a, b) => a.slide!.n - b.slide!.n || at.get(a.id)! - at.get(b.id)!);
  return { picked: true, slides, others: frames.filter((f) => !validSlide(f.slide)) };
}

/** The slides Present plays. */
export const playable = (deck: Deck) => deck.slides.filter((s) => !s.slide?.hidden);

/** Patches that make `order` the deck: numbered 1, 2, 3… and nothing else changed. Only frames whose number changes are patched. */
export function numbered(order: BoardElement[]): Patch[] {
  return order.flatMap((f, i) => (f.slide?.n === i + 1 ? [] : [{ id: f.id, patch: { slide: { ...f.slide, n: i + 1 } } }]));
}

/** Moves the slide at `from` to sit at `to`. */
export function moveSlide(deck: Deck, from: number, to: number): Patch[] {
  const order = [...deck.slides];
  if (from < 0 || from >= order.length) return [];
  to = Math.max(0, Math.min(order.length - 1, to));
  if (from === to && deck.picked) return [];
  const [f] = order.splice(from, 1);
  order.splice(to, 0, f);
  return numbered(order);
}

/** Changes one slide (hide it, write its notes). Marks every frame as a slide first when none were picked yet. */
export function editSlide(deck: Deck, id: string, change: Partial<Omit<SlideInfo, "n">>): Patch[] {
  const patches = new Map(numbered(deck.slides).map((p) => [p.id, p.patch]));
  const i = deck.slides.findIndex((s) => s.id === id);
  if (i < 0) return [];
  const next: SlideInfo = { ...deck.slides[i].slide, n: i + 1, ...change };
  if (!next.hidden) delete next.hidden;
  if (!next.notes) delete next.notes; else next.notes = next.notes.slice(0, NOTES_MAX);
  patches.set(id, { slide: next });
  return [...patches].map(([pid, patch]) => ({ id: pid, patch }));
}

/** Makes frames slides, after the slide at `after` (at the end when left out). Frames that are slides already stay where they are. */
export function addSlides(deck: Deck, frames: BoardElement[], after?: number): Patch[] {
  const base = deck.picked ? deck.slides : [];
  const have = new Set(base.map((s) => s.id));
  const fresh = frames.filter((f) => f.type === "frame" && !have.has(f.id));
  if (!fresh.length) return [];
  const at = after === undefined ? base.length : Math.max(0, Math.min(base.length, after + 1));
  const order = [...base.slice(0, at), ...fresh, ...base.slice(at)];
  return order.flatMap((f, i) => (have.has(f.id) && f.slide?.n === i + 1 ? [] : [{ id: f.id, patch: { slide: { ...(have.has(f.id) ? f.slide : {}), n: i + 1 } } }]));
}

/** Takes frames out of the presentation; they stay on the board. With every slide taken out, all frames play again. */
export function removeSlides(deck: Deck, ids: string[]): Patch[] {
  const gone = new Set(ids);
  const keep = deck.slides.filter((s) => !gone.has(s.id));
  // Nothing was picked yet: keeping the rest is what picks them.
  const out: Patch[] = deck.picked ? deck.slides.filter((s) => gone.has(s.id)).map((s) => ({ id: s.id, patch: { slide: undefined } })) : [];
  return [...out, ...numbered(keep)];
}

/**
 * New slides (frames with their contents, as built by a layout or a template) numbered to follow the deck: after the slide at
 * `after`, or at the end. Returns the new elements with their numbers, and patches for the slides that move down.
 * `keepFrames`: when no slides were picked yet, the board's frames all become slides ahead of the new ones.
 */
export function joinDeck(deck: Deck, els: BoardElement[], after?: number, keepFrames = false): { els: BoardElement[]; patches: Patch[] } {
  const fresh = els.filter((e) => e.type === "frame" && validSlide(e.slide)).sort((a, b) => a.slide!.n - b.slide!.n);
  if (!fresh.length) return { els, patches: [] };
  // While every frame still plays, the new slides become the presentation on their own, unless the frames are kept as slides too.
  const base = deck.picked || keepFrames ? deck.slides : [];
  const at = after === undefined ? base.length : Math.max(0, Math.min(base.length, after + 1));
  const n = new Map(fresh.map((f, i) => [f.id, at + i + 1]));
  return {
    els: els.map((e) => (n.has(e.id) ? { ...e, slide: { ...e.slide, n: n.get(e.id)! } } : e)),
    patches: [...numbered(base.slice(0, at)), ...base.slice(at).flatMap((f, i) => {
      const want = at + fresh.length + i + 1;
      return f.slide?.n === want ? [] : [{ id: f.id, patch: { slide: { ...f.slide, n: want } } }];
    })],
  };
}

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box, gap: number) =>
  a.x < b.x + b.width + gap && a.x + a.width + gap > b.x && a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;

/**
 * Where a new slide of this size goes on the board: right of the slide it follows, in the same row, moved along until it
 * covers nothing; with no slides yet, at `fallback`.
 */
export function nextSlideSpot(elements: BoardElement[], after: BoardElement | undefined, size: { width: number; height: number }, fallback: { x: number; y: number }) {
  const others = elements.filter((e) => e.type !== "connector");
  const box: Box = after
    ? { x: after.x + after.width + SLIDE_GAP, y: after.y, ...size }
    : { x: Math.round(fallback.x - size.width / 2), y: Math.round(fallback.y - size.height / 2), ...size };
  for (let i = 0; i < 200; i++) {
    const hits = others.filter((o) => overlaps(box, o, SLIDE_GAP / 2));
    if (!hits.length) break;
    box.x = Math.max(...hits.map((o) => o.x + o.width)) + SLIDE_GAP;
  }
  return { x: box.x, y: box.y };
}

/** What is on a slide: everything that lies inside its frame. */
export function slideContents(frame: BoardElement, elements: BoardElement[]): BoardElement[] {
  return elements.filter((e) => e.id !== frame.id && e.type !== "frame" && e.type !== "connector"
    && e.x >= frame.x - 1 && e.y >= frame.y - 1 && e.x + e.width <= frame.x + frame.width + 1 && e.y + e.height <= frame.y + frame.height + 1);
}

/** A slide's frame, what is on it, and the lines drawn inside it, in stacking order: what a small picture of the slide shows. */
export function slidePicture(frame: BoardElement, elements: BoardElement[]): BoardElement[] {
  const inside = (p: { x: number; y: number }) => p.x >= frame.x - 1 && p.x <= frame.x + frame.width + 1 && p.y >= frame.y - 1 && p.y <= frame.y + frame.height + 1;
  const lines = elements.filter((e) => {
    if (e.type !== "connector") return false;
    const c = e as import("./types").ConnectorElement;
    return inside(c.from) && inside(c.to);
  });
  return [frame, ...[...slideContents(frame, elements), ...lines].sort((a, b) => a.z - b.z)];
}
