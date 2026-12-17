// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { CALL_CARD_SIZE, callCardLayout } from "../src/lib/board/callCard";

const { width: W, height: H } = CALL_CARD_SIZE;
const inside = (b: { x: number; y: number; width: number; height: number }) => b.x >= 0 && b.y >= 0 && b.x + b.width <= W && b.y + b.height <= H;

test("an empty call card has the two join buttons and no faces", () => {
  const l = callCardLayout(W, H, 0, false);
  assert.ok(l.join && l.video && !l.leave);
  assert.ok(inside(l.join) && inside(l.video) && inside(l.icon) && inside(l.title) && inside(l.sub));
  assert.ok(l.join.x + l.join.width <= l.video.x);
  assert.deepEqual([l.faces.length, l.more, l.moreAt], [0, 0, null]);
});

test("the call I'm in has a leave button instead", () => {
  const l = callCardLayout(W, H, 2, true);
  assert.ok(l.leave && !l.join && !l.video);
  assert.equal(l.faces.length, 2);
});

test("faces stop before the buttons, and the rest become +N", () => {
  const few = callCardLayout(W, H, 3, false);
  assert.deepEqual([few.faces.length, few.more], [3, 0]);
  const many = callCardLayout(W, H, 12, false);
  assert.ok(many.moreAt && many.more > 0);
  assert.equal(many.faces.length + many.more, 12);
  assert.ok(many.moreAt.x + many.moreAt.width <= many.join!.x);
  many.faces.forEach((f) => assert.ok(f.x + f.width <= many.join!.x));
});

test("a card squeezed narrow keeps its buttons on it and drops the faces", () => {
  const l = callCardLayout(150, 100, 4, false);
  assert.ok(l.join!.x >= 0 && l.video!.x + l.video!.width <= 150);
  assert.equal(l.faces.length, 0);
  assert.equal(l.more, 4);
  assert.equal(l.moreAt, null);
});
