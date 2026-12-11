// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { frameTitleX, textAlignOf, textValignOf, valignOffset, VALIGN_TYPES, STYLED_TEXT_TYPES } from "../src/lib/board/types";

test("each type has its own alignment until one is chosen", () => {
  for (const type of ["text", "table", "card", "frame"] as const) assert.equal(textAlignOf({ type }), "left", type);
  for (const type of ["sticky", "rect", "ellipse", "diamond", "topic", "shape", "cloud"] as const) assert.equal(textAlignOf({ type }), "center", type);
  for (const type of STYLED_TEXT_TYPES) assert.equal(textAlignOf({ type, align: "right" }), "right", type);
});

test("text sits in the middle, at the top of a task card, until a place is chosen", () => {
  assert.equal(textValignOf({ type: "sticky" }), "middle");
  assert.equal(textValignOf({ type: "table" }), "middle");
  assert.equal(textValignOf({ type: "card" }), "top");
  for (const type of VALIGN_TYPES) assert.equal(textValignOf({ type, valign: "bottom" }), "bottom", type);
});

test("a text and a frame title have no top, middle or bottom", () => {
  assert.equal(textValignOf({ type: "text", valign: "bottom" }), "top");
  assert.equal(textValignOf({ type: "frame", valign: "middle" }), "top");
});

test("the words start lower for the middle and the bottom, and never above the top", () => {
  assert.equal(valignOffset("top", 100, 40), 0);
  assert.equal(valignOffset("middle", 100, 40), 30);
  assert.equal(valignOffset("bottom", 100, 40), 60);
  assert.equal(valignOffset("bottom", 100, 140), 0);
});

test("a frame's title sits at its left, over its middle or at its right", () => {
  assert.equal(frameTitleX({ type: "frame", width: 600 }, 100), 0);
  assert.equal(frameTitleX({ type: "frame", width: 600, align: "center" }, 100), 250);
  assert.equal(frameTitleX({ type: "frame", width: 600, align: "right" }, 100), 500);
  assert.equal(frameTitleX({ type: "frame", width: 80, align: "right" }, 100), 0);
});
