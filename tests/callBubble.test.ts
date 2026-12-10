// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { bubbleTiles, clampBubble, isBubbleDrag } from "../src/lib/board/callBubble";

const size = { w: 112, h: 80 }, phone = { w: 390, h: 844 };

test("the bubble can go anywhere on screen", () => {
  assert.deepEqual(clampBubble({ x: 40, y: 300 }, size, phone), { x: 40, y: 300 });
});

test("the bubble never leaves the screen", () => {
  assert.deepEqual(clampBubble({ x: -50, y: -50 }, size, phone), { x: 8, y: 8 });
  assert.deepEqual(clampBubble({ x: 999, y: 9999 }, size, phone), { x: 390 - 112 - 8, y: 844 - 80 - 8 });
});

test("it comes back in when the screen gets smaller", () => {
  const p = clampBubble({ x: 1200, y: 700 }, size, { w: 1440, h: 900 });
  assert.deepEqual(clampBubble(p, size, phone), { x: 270, y: 700 });
});

test("a bubble wider than the screen stays at the left edge", () => {
  assert.equal(clampBubble({ x: 100, y: 100 }, { w: 500, h: 80 }, phone).x, 8);
});

test("a small wobble is a tap, a real move is a drag", () => {
  assert.equal(isBubbleDrag(2, 3), false);
  assert.equal(isBubbleDrag(6, 0), true);
  assert.equal(isBubbleDrag(-5, -5), true);
});

test("the bubble shows a few people and counts the rest", () => {
  assert.deepEqual(bubbleTiles([]), { shown: [], more: 0 });
  assert.deepEqual(bubbleTiles(["a", "b"]), { shown: ["a", "b"], more: 0 });
  assert.deepEqual(bubbleTiles(["a", "b", "c", "d"]), { shown: ["a", "b"], more: 2 });
});
