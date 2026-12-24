// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { bubbleGrid, bubbleInfo, bubbleLayout, bubbleStartWidth, bubbleTiles, clampBubble, clampBubbleWidth, isBubbleDrag } from "../src/lib/board/callBubble";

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
  assert.deepEqual(bubbleTiles(["a", "b", "c", "d", "e"]), { shown: ["a", "b", "c", "d", "e"], more: 0 });
  assert.deepEqual(bubbleTiles(["a", "b", "c", "d", "e", "f", "g"]), { shown: ["a", "b", "c", "d", "e"], more: 2 });
});

test("two are stacked, three and more go two across, and one left over takes the last row", () => {
  assert.deepEqual(bubbleGrid(1), { cols: 1, rows: 1, wideLast: false });
  assert.deepEqual(bubbleGrid(2), { cols: 1, rows: 2, wideLast: false });
  assert.deepEqual(bubbleGrid(3), { cols: 2, rows: 2, wideLast: true });
  assert.deepEqual(bubbleGrid(4), { cols: 2, rows: 2, wideLast: false });
  assert.deepEqual(bubbleGrid(5), { cols: 2, rows: 3, wideLast: true });
  assert.deepEqual(bubbleGrid(6), { cols: 2, rows: 3, wideLast: false });
});

test("the bubble starts with names and the buttons on phone and desktop", () => {
  for (const view of [390, 1440]) for (const n of [1, 2, 3, 6]) {
    assert.deepEqual(bubbleInfo(bubbleStartWidth(view), n), { level: "controls", muted: true, names: true, controls: true });
  }
});

test("a smaller bubble shows less", () => {
  assert.deepEqual(bubbleInfo(199), { level: "names", muted: true, names: true, controls: false });
  assert.deepEqual(bubbleInfo(140), { level: "camera", muted: true, names: false, controls: false });
  assert.deepEqual(bubbleInfo(96, 3), { level: "tiny", muted: false, names: false, controls: false });
  // Narrow tiles keep the buttons but lose the names.
  assert.deepEqual(bubbleInfo(200, 4), { level: "controls", muted: true, names: true, controls: true });
  assert.equal(bubbleInfo(160, 4).names, false);
});

test("the tiles fill the bubble's width and its height adds up", () => {
  const three = bubbleLayout(264, 3);
  assert.deepEqual(three.tile, { w: 124, h: 93 });
  assert.deepEqual(three.wide, { w: 252, h: 126 });
  assert.equal(three.height, 6 + 93 + 4 + 126 + 4 + 36 + 6);
  const two = bubbleLayout(264, 2);
  assert.deepEqual(two.tile, { w: 252, h: 189 });
  assert.equal(two.height, 6 + 189 + 4 + 189 + 4 + 36 + 6);
  // Without the buttons there is no row for them.
  assert.equal(bubbleLayout(120, 1).height, 6 + 81 + 6);
});

test("resizing stays within limits and within the screen", () => {
  const desk = { w: 1440, h: 900 }, phone = { w: 390, h: 844 };
  assert.equal(clampBubbleWidth(10, 1, desk), 96);
  assert.equal(clampBubbleWidth(9999, 1, desk), 560);
  assert.equal(clampBubbleWidth(9999, 1, phone), 390 - 16);
  assert.equal(clampBubbleWidth(300, 3, desk), 300);
  // A short screen: the bubble gets narrower until all of it fits.
  const short = { w: 800, h: 320 };
  const w = clampBubbleWidth(400, 2, short);
  assert.ok(w < 400);
  assert.ok(bubbleLayout(w, 2).height <= 320 - 16);
  assert.ok(bubbleLayout(w + 2, 2).height > 320 - 16);
});
