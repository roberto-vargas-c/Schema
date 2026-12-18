import { test } from "node:test";
import assert from "node:assert/strict";
import { COPY_DROP_MS, LAND_IMPACT, LAND_TOTAL_MS, PEEL_MS, RIPPLE_MS, copyDropPose, landGrow, landPose, landUnits, peelPose, sparkles } from "../src/lib/board/landing";

const item = (id: string, type = "image", x = 0, extra: object = {}) => ({ id, type, box: { x, y: 0, width: 100, height: 80 }, ...extra });

test("a landing stays under 400 ms", () => {
  assert.ok(LAND_TOTAL_MS < 400);
});

test("an item comes down from a little bigger, dips as it touches and ends exactly at its size", () => {
  const start = landPose(0, 0.1), touch = landPose(LAND_IMPACT, 0.1), end = landPose(1, 0.1);
  assert.equal(start.scale, 1.1);
  assert.equal(start.opacity, 0);
  assert.equal(start.lift, 1);
  assert.ok(Math.abs(touch.scale - 1) < 1e-9 && touch.lift === 0 && touch.opacity === 1);
  assert.deepEqual(end, { scale: 1, opacity: 1, lift: 0, shadow: 0 });
  // Coming down it only gets smaller; the dip after is small and it never grows back past a hair over its size.
  let last = Infinity, low = 1, high = 1;
  for (let p = 0; p <= 1.0001; p += 0.01) {
    const s = landPose(p, 0.1).scale;
    if (p < LAND_IMPACT) { assert.ok(s <= last); last = s; } else { low = Math.min(low, s); high = Math.max(high, s); }
  }
  assert.ok(low < 1 && low > 0.98, `dip ${low}`);
  assert.ok(high < 1.005, `overshoot ${high}`);
  assert.deepEqual(landPose(5, 0.1), end);
  assert.equal(landPose(-1, 0.1).scale, 1.1);
});

test("big items grow less than small ones, within limits", () => {
  assert.equal(landGrow(40), 0.16);
  assert.ok(Math.abs(landGrow(440) - 0.1) < 1e-9);
  assert.equal(landGrow(5000), 0.025);
  assert.equal(landGrow(0), 0.16);
});

test("separate items land one after the other, within the stagger", () => {
  const u = landUnits([item("a"), item("b", "image", 200), item("c", "sticker", 400)], 40);
  assert.deepEqual(u.map((x) => x.ids), [["a"], ["b"], ["c"]]);
  assert.deepEqual(u.map((x) => x.delay), [0, 20, 40]);
  assert.deepEqual(u.map((x) => x.oval), [false, false, true]);
  assert.ok(u.every((x) => x.lifted));
  assert.equal(landUnits([item("a")], 40)[0].delay, 0);
  assert.deepEqual(landUnits([], 40), []);
});

test("a frame with its contents, a group or connected items land as one piece", () => {
  for (const items of [
    [item("f", "frame"), item("n", "sticky", 20)],
    [item("a", "rect", 0, { groupId: "g" }), item("b", "text", 50, { groupId: "g" })],
    [item("a", "rect"), item("b", "rect", 300), item("c", "connector")],
  ]) {
    const u = landUnits(items, 40);
    assert.equal(u.length, 1);
    assert.deepEqual(u[0].ids, items.map((i) => i.id));
    assert.ok(u[0].lifted);
  }
  const u = landUnits([item("f", "frame"), item("n", "sticky", 150)], 40);
  assert.deepEqual(u[0].box, { x: 0, y: 0, width: 250, height: 80 });
});

test("too many items appear in place with one ripple around them; so do items that must stay put", () => {
  const many = Array.from({ length: 41 }, (_, i) => item(`i${i}`, "sticky", i * 110));
  const u = landUnits(many, 40);
  assert.equal(u.length, 1);
  assert.equal(u[0].lifted, false);
  assert.equal(u[0].ids.length, 41);
  // A dozen or fewer land each on their own; more (up to the limit) as one piece.
  assert.equal(landUnits(many.slice(0, 12), 40).length, 12);
  assert.equal(landUnits(many.slice(0, 13), 40).length, 1);
  assert.equal(landUnits(many.slice(0, 13), 40)[0].lifted, true);
  const still = landUnits([item("v", "video"), item("p")], 40, (it) => it.type === "video");
  assert.deepEqual(still.map((x) => x.lifted), [false, true]);
  assert.equal(landUnits([item("f", "frame"), item("v", "video")], 40, (it) => it.type === "video")[0].lifted, false);
});

test("sparkles leave the box's edge, flying outward", () => {
  const sp = sparkles(200, 100);
  assert.equal(sp.length, 6);
  for (const p of sp) {
    assert.ok(Math.sign(p.dx) === Math.sign(p.fx - 0.5) && Math.sign(p.dy) === Math.sign(p.fy - 0.5));
    assert.ok(Math.hypot(p.dx, p.dy) <= 30);
  }
  assert.deepEqual(sparkles(100, 200).slice(4).map((p) => [p.fx, p.fy]), [[0, 0.5], [1, 0.5]]);
});

test("a copy pulled off an item fades to see-through while the original swells and comes back", () => {
  assert.deepEqual(peelPose(0, 0.1), { solid: 1, scale: 1 });
  assert.deepEqual(peelPose(1, 0.1), { solid: 0, scale: 1 });
  assert.deepEqual(peelPose(3, 0.1), { solid: 0, scale: 1 });
  let last = 1, high = 1;
  for (let p = 0; p <= 1.0001; p += 0.01) {
    const { solid, scale } = peelPose(p, 0.1);
    assert.ok(solid <= last + 1e-12 && solid >= 0); last = solid;
    assert.ok(scale >= 1);
    high = Math.max(high, scale);
  }
  assert.ok(high > 1.02 && high < 1.05, `swell ${high}`);
  assert.ok(PEEL_MS <= 200);
});

test("a dropped copy starts as it was dragged, dips, and ends solid at its size, as fast as a landing", () => {
  const start = copyDropPose(0, 0.1, 0.45);
  assert.equal(start.scale, 1);
  assert.equal(start.opacity, 0.45);
  assert.equal(start.shadow, 0);
  assert.deepEqual(copyDropPose(1, 0.1, 0.45), { scale: 1, opacity: 1, lift: 0, shadow: 0 });
  let low = 1, high = 1, lastO = 0;
  for (let p = 0; p <= 1.0001; p += 0.01) {
    const q = copyDropPose(p, 0.1, 0.45);
    low = Math.min(low, q.scale); high = Math.max(high, q.scale);
    assert.ok(q.opacity >= lastO); lastO = q.opacity;
    assert.ok(q.shadow >= 0 && q.shadow <= 1);
  }
  assert.ok(low < 0.985 && low > 0.96, `dip ${low}`);
  assert.ok(high < 1.01, `overshoot ${high}`);
  assert.ok(Math.max(COPY_DROP_MS, RIPPLE_MS) < 400);
});
