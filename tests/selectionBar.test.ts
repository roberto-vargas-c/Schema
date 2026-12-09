// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { placeSelectionBar, selectionBox } from "../src/components/board/selectionBarPlace";
import type { BoardElement } from "../src/lib/board/types";

const view = { width: 1200, height: 800 };
const bar = { width: 400, height: 44 };
const base = { bar, view, top: 64, bottom: 16, left: 12, gapAbove: 64, gapBelow: 34 };

test("sits centered just above the selection when there's room", () => {
  const at = placeSelectionBar({ ...base, sel: { x: 500, y: 400, width: 200, height: 100 } });
  assert.equal(at.where, "above");
  assert.equal(at.top, 400 - 64 - 44);
  assert.equal(at.left, 600 - 200);
});

test("goes below a selection near the top of the screen", () => {
  const at = placeSelectionBar({ ...base, sel: { x: 500, y: 90, width: 200, height: 100 } });
  assert.equal(at.where, "below");
  assert.equal(at.top, 90 + 100 + 34);
});

test("a selection near the bottom keeps the bar above it, next to it, not at the top of the screen", () => {
  // The case from the report: a picture low on the screen, partly cut off at the bottom.
  const at = placeSelectionBar({ ...base, sel: { x: 140, y: 530, width: 450, height: 400 } });
  assert.equal(at.where, "above");
  assert.equal(at.top, 530 - 64 - 44);
  assert.ok(at.up, "panels open upward in the lower half");
});

test("a selection bigger than the screen pins the bar to the top edge", () => {
  const at = placeSelectionBar({ ...base, sel: { x: -500, y: -300, width: 3000, height: 2000 } });
  assert.equal(at.where, "pinned");
  assert.equal(at.top, 64);
  assert.equal(at.left, 400); // centered on the part that's visible
});

test("stays inside the screen when the selection runs off the side", () => {
  const right = placeSelectionBar({ ...base, sel: { x: 1100, y: 400, width: 600, height: 100 } });
  assert.equal(right.left, 1200 - 12 - 400);
  const left = placeSelectionBar({ ...base, sel: { x: -900, y: 400, width: 950, height: 100 } });
  assert.equal(left.left, 12);
});

test("a selection off below the screen keeps the bar at the bottom edge", () => {
  const at = placeSelectionBar({ ...base, sel: { x: 500, y: 2000, width: 200, height: 100 } });
  assert.equal(at.top, 800 - 16 - 44);
});

test("on a phone only the top is placed", () => {
  const at = placeSelectionBar({ ...base, fullWidth: true, sel: { x: 50, y: 500, width: 100, height: 100 } });
  assert.equal(at.left, 12);
  assert.equal(at.top, 500 - 64 - 44);
});

test("the selection box covers turned items and connectors", () => {
  const sq = { id: "a", type: "rect", x: 0, y: 0, width: 100, height: 100, rotation: 90 } as unknown as BoardElement;
  const b = selectionBox([sq])!;
  assert.ok(Math.abs(b.x + 100) < 1e-9 && Math.abs(b.y) < 1e-9 && Math.abs(b.width - 100) < 1e-9);
  const c = { id: "c", type: "connector", x: 0, y: 0, width: 0, height: 0, rotation: 0, from: { x: 300, y: 50 }, to: { x: 400, y: -20 } } as unknown as BoardElement;
  assert.deepEqual(selectionBox([sq, c]), { x: -100, y: -20, width: 500, height: 120 });
  assert.equal(selectionBox([]), null);
});
