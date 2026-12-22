// Run with: npx tsx --test tests/genClick.test.ts
// Clicking an AI image node opens its panel on the right. The board stays where it is unless the panel would cover the node.
import { test } from "node:test";
import assert from "node:assert/strict";
import { clearOfPanel } from "../src/components/board/geometry";

const cam = { x: 0, y: 0, scale: 1 };
const VIEW = 1400, PANEL = 344;

test("a node clear of the panel leaves the board where it is, wherever it sits", () => {
  assert.equal(clearOfPanel(cam, { x: 100, width: 480 }, VIEW, PANEL), null);
  assert.equal(clearOfPanel(cam, { x: 540, width: 480 }, VIEW, PANEL), null);
  // Near the top, bottom or left edge of the screen is no reason to move either: only the panel is.
  assert.equal(clearOfPanel({ x: -90, y: 900, scale: 1 }, { x: 100, width: 480 }, VIEW, PANEL), null);
});

test("a node under the panel slides just clear of it, at the same zoom and height", () => {
  const to = clearOfPanel({ x: 0, y: 37, scale: 0.5 }, { x: 1800, width: 480 }, VIEW, PANEL);
  assert.ok(to);
  assert.equal(to.scale, 0.5);
  assert.equal(to.y, 37);
  assert.equal((1800 + 480) * to.scale + to.x, VIEW - PANEL - 24);
});

test("a node too wide to fit beside the panel keeps its left side in view", () => {
  const to = clearOfPanel(cam, { x: 300, width: 1200 }, VIEW, PANEL);
  assert.ok(to);
  assert.equal(300 + to.x, 88);
  assert.equal(clearOfPanel(to, { x: 300, width: 1200 }, VIEW, PANEL), null);
});

test("no panel on the side (phones), no move", () => {
  assert.equal(clearOfPanel(cam, { x: 1300, width: 480 }, VIEW, 0), null);
});
