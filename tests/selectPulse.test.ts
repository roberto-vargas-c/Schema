import { test } from "node:test";
import assert from "node:assert/strict";
import { SELECT_EACH_MAX, SELECT_PULSE_MS, SELECT_PULSE_PAD, SELECT_STAGGER_MS, newlySelected, pulseUnits, selectPose } from "../src/lib/board/selectPulse";

const item = (id: string, x = 0, y = 0, extra: object = {}) => ({ id, box: { x, y, width: 100, height: 80 }, ...extra });

test("selecting stays quick: well under a third of a second, many items included", () => {
  assert.ok(SELECT_PULSE_MS + SELECT_STAGGER_MS < 340);
});

test("the outline starts outside the item, only closes in, and ends on its edges and gone", () => {
  const start = selectPose(0), end = selectPose(1);
  assert.equal(start.pad, SELECT_PULSE_PAD);
  assert.equal(start.ring, 0);
  assert.deepEqual(end, { pad: 0, ring: 0, width: 1.5, wash: 0 });
  let last = Infinity, seen = 0;
  for (let p = 0; p <= 1.0001; p += 0.01) {
    const pose = selectPose(p);
    assert.ok(pose.pad <= last + 1e-9 && pose.pad >= 0);
    assert.ok(pose.ring >= 0 && pose.ring <= 1 && pose.wash >= 0 && pose.wash <= 0.2);
    last = pose.pad;
    seen = Math.max(seen, pose.ring);
  }
  assert.ok(seen > 0.8, `the outline shows clearly (${seen})`);
  // It has reached the edges while it is still easy to see, so it reads as closing onto the selection border.
  assert.equal(selectPose(0.6).pad, 0);
  assert.ok(selectPose(0.6).ring > 0.8);
  assert.deepEqual(selectPose(7), end);
  assert.equal(selectPose(-1).pad, SELECT_PULSE_PAD);
});

test("only what was not selected before plays", () => {
  assert.deepEqual(newlySelected([], ["a", "b"]), ["a", "b"]);
  assert.deepEqual(newlySelected(["a"], ["a", "b"]), ["b"]);
  assert.deepEqual(newlySelected(["a", "b"], ["b"]), []);
  assert.deepEqual(newlySelected(["a"], []), []);
  assert.deepEqual(newlySelected(["a"], ["a"]), []);
});

test("a few items get an outline each, a moment apart from the top left on", () => {
  const units = pulseUnits([item("c", 400, 0), item("a", 0, 0, { rotation: 30 }), item("b", 200, 0)]);
  assert.deepEqual(units.map((u) => u.id), ["a", "b", "c"]);
  assert.deepEqual(units.map((u) => u.delay), [0, SELECT_STAGGER_MS / 2, SELECT_STAGGER_MS]);
  assert.equal(units[0].rotation, 30);
  assert.equal(pulseUnits([item("a")])[0].delay, 0);
});

test("many items get one outline around all of them", () => {
  const many = Array.from({ length: SELECT_EACH_MAX + 1 }, (_, i) => item(`i${i}`, i * 110, i * 10));
  const units = pulseUnits(many);
  assert.equal(units.length, 1);
  assert.equal(units[0].id, undefined);
  assert.deepEqual(units[0].box, { x: 0, y: 0, width: SELECT_EACH_MAX * 110 + 100, height: SELECT_EACH_MAX * 10 + 80 });
  assert.equal(pulseUnits(many.slice(0, SELECT_EACH_MAX)).length, SELECT_EACH_MAX);
});

test("items with no size are left out", () => {
  assert.deepEqual(pulseUnits([{ id: "a", box: { x: 0, y: 0, width: 0, height: 10 } }, { id: "b", box: { x: NaN, y: 0, width: 5, height: 5 } }]), []);
});
