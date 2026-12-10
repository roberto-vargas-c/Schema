// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { addSlides, deckOf, editSlide, joinDeck, moveSlide, nextSlideSpot, playable, removeSlides, slideContents, SLIDE_H, SLIDE_W } from "../src/lib/board/slides";
import { deckElements, SAMPLE, SLIDE_LAYOUTS, SLIDE_THEMES, slideElements, type SlideContent } from "../src/lib/board/slideLayouts";
import { templateElements } from "../src/lib/board/templates";
import { makeElement, type BoardElement, type ConnectorElement } from "../src/lib/board/types";

const frame = (id: string, x: number, y: number, slide?: BoardElement["slide"]): BoardElement =>
  ({ ...makeElement("frame", x, y, { width: 400, height: 225, text: id }), id, ...(slide ? { slide } : {}) });
/** The board after patches are applied, the way the board applies them. */
const apply = (els: BoardElement[], patches: { id: string; patch: Partial<BoardElement> }[]) =>
  els.map((e) => patches.filter((p) => p.id === e.id).reduce((acc, p) => ({ ...acc, ...p.patch }) as BoardElement, e));
const order = (els: BoardElement[]) => deckOf(els).slides.map((s) => s.id).join("");

test("until slides are picked, every frame plays in reading order", () => {
  const els = [frame("c", 0, 500), frame("b", 500, 0), frame("a", 0, 10), makeElement("sticky", 0, 0)];
  const deck = deckOf(els);
  assert.equal(deck.picked, false);
  assert.equal(order(els), "abc");
  assert.equal(deck.others.length, 0);
  assert.equal(playable(deck).length, 3);
});

test("once slides are picked, only they play, in their order, and hidden ones are skipped", () => {
  const els = [frame("a", 0, 0), frame("b", 500, 0, { n: 2 }), frame("c", 1000, 0, { n: 1 }), frame("d", 1500, 0, { n: 3, hidden: true })];
  const deck = deckOf(els);
  assert.equal(deck.picked, true);
  assert.equal(order(els), "cbd");
  assert.deepEqual(deck.others.map((f) => f.id), ["a"]);
  assert.deepEqual(playable(deck).map((f) => f.id), ["c", "b"]);
});

test("reordering the frames of a board makes them the picked slides", () => {
  const els = [frame("a", 0, 0), frame("b", 500, 0), frame("c", 1000, 0)];
  const moved = apply(els, moveSlide(deckOf(els), 2, 0));
  assert.equal(deckOf(moved).picked, true);
  assert.equal(order(moved), "cab");
  assert.deepEqual(deckOf(moved).slides.map((s) => s.slide!.n), [1, 2, 3]);
  // Moving again only renumbers what changed place.
  const again = moveSlide(deckOf(moved), 0, 1);
  assert.equal(again.length, 2);
  assert.equal(order(apply(moved, again)), "acb");
  assert.deepEqual(moveSlide(deckOf(moved), 1, 1), []);
});

test("hiding a slide and writing notes keep the rest of the slide's details", () => {
  const els = [frame("a", 0, 0), frame("b", 500, 0)];
  let next = apply(els, editSlide(deckOf(els), "b", { notes: "Say hello" }));
  next = apply(next, editSlide(deckOf(next), "b", { hidden: true }));
  assert.deepEqual(next[1].slide, { n: 2, notes: "Say hello", hidden: true });
  assert.deepEqual(next[0].slide, { n: 1 });
  next = apply(next, editSlide(deckOf(next), "b", { hidden: false, notes: "" }));
  assert.deepEqual(next[1].slide, { n: 2 });
});

test("slides can be taken out and frames added back; with none left every frame plays again", () => {
  const els = [frame("a", 0, 0), frame("b", 500, 0), frame("c", 1000, 0)];
  // Taking one out of a board where nothing was picked keeps the others as the slides.
  let next = apply(els, removeSlides(deckOf(els), ["b"]));
  assert.equal(order(next), "ac");
  assert.deepEqual(deckOf(next).others.map((f) => f.id), ["b"]);
  next = apply(next, addSlides(deckOf(next), [next[1]], 0));
  assert.equal(order(next), "abc");
  next = apply(next, removeSlides(deckOf(next), ["a", "b", "c"]));
  assert.equal(deckOf(next).picked, false);
  assert.equal(order(next), "abc");
});

test("new slides join after a slide, or become the presentation on a board of plain frames", () => {
  const board = [frame("a", 0, 0, { n: 1 }), frame("b", 500, 0, { n: 2 })];
  const fresh = [frame("x", 0, 900, { n: 1 }), frame("y", 500, 900, { n: 2 }), makeElement("text", 10, 910)];
  const mid = joinDeck(deckOf(board), fresh, 0);
  assert.equal(order([...apply(board, mid.patches), ...mid.els]), "axyb");
  const end = joinDeck(deckOf(board), fresh);
  assert.equal(order([...apply(board, end.patches), ...end.els]), "abxy");
  assert.equal(end.patches.length, 0);
  const plain = [frame("a", 0, 0), frame("b", 500, 0)];
  const alone = joinDeck(deckOf(plain), fresh);
  assert.equal(order([...apply(plain, alone.patches), ...alone.els]), "xy");
  const kept = joinDeck(deckOf(plain), fresh, undefined, true);
  assert.equal(order([...apply(plain, kept.patches), ...kept.els]), "abxy");
});

test("a new slide goes right of the one it follows, clear of what is there", () => {
  const els = [frame("a", 0, 0), frame("b", 520, 0)];
  const at = nextSlideSpot(els, els[0], { width: 400, height: 225 }, { x: 0, y: 0 });
  assert.equal(at.y, 0);
  assert.ok(at.x >= 920, `x is ${at.x}`);
  assert.deepEqual(nextSlideSpot([], undefined, { width: 400, height: 200 }, { x: 1000, y: 500 }), { x: 800, y: 400 });
});

const LONG: SlideContent = {
  layout: "points", subtitle: "A rather long label for this slide",
  title: "A headline that goes on for much longer than a headline should, to see that it still fits the slide it is on",
  points: Array.from({ length: 9 }, (_, i) => `Point ${i + 1}: a sentence with enough words in it to wrap over more than one line when it is set at slide size`),
  left: { heading: "A long heading for the left side of the slide", points: Array.from({ length: 7 }, () => "A point with quite a few words in it, to be sure it wraps and stops in time") },
  right: { heading: "A long heading for the right side of the slide", points: Array.from({ length: 7 }, () => "A point with quite a few words in it, to be sure it wraps and stops in time") },
  notes: "Notes",
};

test("every layout, in every theme, is a 16:9 frame with everything inside it, even when the words run long", () => {
  for (const theme of SLIDE_THEMES) for (const { id } of SLIDE_LAYOUTS) for (const content of [SAMPLE[id], { ...LONG, layout: id }]) {
    const els = slideElements(content, theme, 300, -200, 4);
    const frames = els.filter((e) => e.type === "frame");
    assert.equal(frames.length, 1);
    const f = frames[0];
    assert.equal(f.width * 9, f.height * 16);
    assert.deepEqual([f.width, f.height, f.slide?.n], [SLIDE_W, SLIDE_H, 4]);
    assert.equal(new Set(els.map((e) => e.id)).size, els.length);
    const where = `${theme.id}/${id}${content === SAMPLE[id] ? "" : " (long)"}`;
    for (const e of els) {
      if (e.type === "connector") {
        const c = e as ConnectorElement;
        for (const p of [c.from, c.to]) assert.ok(p.x >= f.x && p.x <= f.x + f.width && p.y >= f.y && p.y <= f.y + f.height, `${where}: a line leaves the slide`);
        continue;
      }
      assert.ok(e.x >= f.x && e.y >= f.y && e.x + e.width <= f.x + f.width + 1 && e.y + e.height <= f.y + f.height + 1,
        `${where}: ${e.type} “${(e.text ?? "").slice(0, 30)}” at ${e.x - f.x},${e.y - f.y} ${e.width}×${e.height} leaves the slide`);
    }
    assert.equal(slideContents(f, els).length, els.filter((e) => e.type !== "frame" && e.type !== "connector").length, where);
  }
});

test("a deck is laid out in rows, in order, and its notes stay on the frames", () => {
  const els = deckElements([{ ...SAMPLE.title, notes: "Welcome" }, SAMPLE.points, SAMPLE.closing], SLIDE_THEMES[0], 0, 0, 2);
  const deck = deckOf(els);
  assert.deepEqual(deck.slides.map((s) => s.slide!.n), [1, 2, 3]);
  assert.equal(deck.slides[0].slide!.notes, "Welcome");
  assert.ok(deck.slides[1].x > deck.slides[0].x && deck.slides[2].y > deck.slides[0].y);
  // Nothing of one slide lies on another.
  for (const s of deck.slides) for (const e of slideContents(s, els)) assert.equal(deck.slides.filter((o) => slideContents(o, [e]).length).length, 1);
});

test("the presentation templates are ten slides each, and the older slide templates are picked slides too", () => {
  for (const id of ["deck-schema", "deck-night", "deck-studio"] as const) {
    const deck = deckOf(templateElements(id));
    assert.equal(deck.picked, true);
    assert.deepEqual(deck.slides.map((s) => s.slide!.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.equal(deck.others.length, 0);
  }
  assert.equal(deckOf(templateElements("outline")).slides.length, 6);
  assert.equal(deckOf(templateElements("pitch-deck")).slides.length, 10);
});
