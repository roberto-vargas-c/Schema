// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { TEXT_COLOR_TYPES, makeElement, takesTextColor, textColorOf, textColorPatch, type BoardElement } from "../src/lib/board/types";
import { forDark } from "../src/lib/board/darkMode";

const el = (type: BoardElement["type"], extra: Partial<BoardElement> = {}) => makeElement(type, 0, 0, extra);

test("every item with words of its own takes a text color", () => {
  for (const t of ["sticky", "rect", "ellipse", "diamond", "shape", "cloud", "topic", "card", "table", "frame", "doc", "folder", "calendar", "embed", "model"] as const) {
    assert.ok(takesTextColor(el(t)), t);
    assert.ok(TEXT_COLOR_TYPES.includes(t), t);
  }
  assert.ok(takesTextColor(el("text")));
  // A connector only when it has a caption; a drawing or a picture never.
  assert.ok(!takesTextColor(el("connector")));
  assert.ok(takesTextColor(el("connector", { text: "to site" })));
  assert.ok(!takesTextColor(el("pen")));
  assert.ok(!takesTextColor(el("image")));
});

test("a text's color is its line color; other items keep theirs apart from fill and outline", () => {
  assert.deepEqual(textColorPatch(el("text"), "#dc2626"), { stroke: "#dc2626" });
  assert.deepEqual(textColorPatch(el("sticky"), "#dc2626"), { textColor: "#dc2626" });
  assert.equal(textColorOf(el("text", { stroke: "#2563eb" })), "#2563eb");
  assert.equal(textColorOf(el("card", { textColor: "#2563eb" })), "#2563eb");
  assert.equal(textColorOf(el("card")), undefined);
});

test("automatic puts the words back to the item's own color", () => {
  assert.deepEqual(textColorPatch(el("sticky"), undefined), { textColor: undefined });
  assert.deepEqual(textColorPatch(el("text"), undefined), { stroke: "#111827" });
});

test("in dark mode a chosen text color is lifted where its background turned dark, and kept where it did not", () => {
  const dark = "#111827";
  // On the dark surface: cards, tables, documents, calendars, link cards, and a frame's title on the board itself.
  for (const t of ["card", "table", "doc", "calendar", "embed", "model", "frame", "cloud"] as const) {
    assert.notEqual(forDark(el(t, { textColor: dark })).textColor, dark, t);
  }
  // A white shape turns dark, so its words are lifted; one that keeps its strong fill keeps its words.
  assert.notEqual(forDark(el("rect", { fill: "#ffffff", textColor: dark })).textColor, dark);
  assert.equal(forDark(el("rect", { fill: "#2563eb", textColor: dark })).textColor, dark);
  assert.notEqual(forDark(el("rect", { fill: "transparent", textColor: dark })).textColor, dark);
  // Notes and folders keep their paper, so their words stay as chosen.
  assert.equal(forDark(el("sticky", { textColor: dark })).textColor, dark);
  assert.equal(forDark(el("folder", { textColor: dark })).textColor, dark);
  // A color that already reads on dark is left alone, and an item without one is not touched.
  assert.equal(forDark(el("card", { textColor: "#ffffff" })).textColor, "#ffffff");
  const plain = el("sticky");
  assert.equal(forDark(plain), plain);
});
