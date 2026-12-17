import test from "node:test";
import assert from "node:assert/strict";
import { snipBeyondView, snipPixels, snipShade, snipTarget, snipView } from "../src/lib/board/snip";

const view = { x: 0, y: 0, width: 1000, height: 600 };
const item = { x: 100, y: 100, width: 300, height: 200 };

test("a drag takes its box, whatever is under it", () => {
  const drag = { x: 10, y: 10, width: 50, height: 40 };
  assert.deepEqual(snipTarget(drag, { box: item }, view, 1), { rect: drag, of: "area" });
});

test("a drag too small to mean it counts as a click", () => {
  const drag = { x: 120, y: 120, width: 4, height: 30 };
  assert.deepEqual(snipTarget(drag, { box: item }, view, 1), { rect: item, of: "item" });
  // the same box is big enough once zoomed in
  assert.equal(snipTarget(drag, { box: item }, view, 3).of, "area");
});

test("pointing at an item or a frame takes it; empty space takes the whole view", () => {
  assert.deepEqual(snipTarget(null, { box: item }, view, 1), { rect: item, of: "item" });
  assert.deepEqual(snipTarget(null, { box: item, frame: true }, view, 1), { rect: item, of: "frame" });
  assert.deepEqual(snipTarget(null, null, view, 1), { rect: view, of: "view" });
});

test("the view is what the camera shows", () => {
  assert.deepEqual(snipView({ x: -200, y: 100, scale: 2 }, { width: 800, height: 600 }), { x: 100, y: -50, width: 400, height: 300 });
});

test("the shade covers the view around the box and nothing of the box", () => {
  const bands = snipShade(item, view);
  const area = bands.reduce((a, b) => a + b.width * b.height, 0);
  assert.equal(area, view.width * view.height - item.width * item.height);
  for (const b of bands) {
    const overlapX = Math.min(b.x + b.width, item.x + item.width) - Math.max(b.x, item.x);
    const overlapY = Math.min(b.y + b.height, item.y + item.height) - Math.max(b.y, item.y);
    assert.ok(overlapX <= 0 || overlapY <= 0);
  }
});

test("nothing is shaded around the whole view, and a box past the edge is clipped to it", () => {
  assert.deepEqual(snipShade(view, view), []);
  const wide = { x: 600, y: -100, width: 900, height: 900 };
  const bands = snipShade(wide, view);
  assert.deepEqual(bands, [{ x: 0, y: 0, width: 600, height: 600 }]);
  assert.equal(snipBeyondView(wide, view), true);
  assert.equal(snipBeyondView(item, view), false);
  assert.equal(snipBeyondView(view, view), false);
});

test("the picture is at most 4 pixels a unit and 2560 on its long side", () => {
  assert.deepEqual(snipPixels({ x: 0, y: 0, width: 300, height: 200 }), { width: 1200, height: 800, pixelsPerUnit: 4 });
  const big = snipPixels({ x: 0, y: 0, width: 5120, height: 2560 });
  assert.deepEqual([big.width, big.height], [2560, 1280]);
  assert.equal(snipPixels({ x: 0, y: 0, width: 0, height: 0 }).width, 0);
});
