// Run with: npx tsx --test tests/cursorGlide.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { glideAt, glideSettled, glideStep } from "../src/lib/board/cursorGlide";

test("the glide reaches its target and stays there", () => {
  let g = glideAt({ x: 0, y: 0 });
  const target = { x: 300, y: -120 };
  for (let i = 0; i < 90; i++) g = glideStep(g, target, 1000 / 60);
  assert.ok(glideSettled(g, target, 0.3));
  assert.deepEqual(glideStep(glideAt(target), target, 16).pos, target);
});

test("it starts gently, never overshoots and never steps back", () => {
  let g = glideAt({ x: 0, y: 0 });
  const xs: number[] = [];
  for (let i = 0; i < 120; i++) { g = glideStep(g, { x: 100, y: 0 }, 1000 / 60); xs.push(g.pos.x); }
  assert.ok(xs[0] < 100 * 0.1, "the first frame moves only a little");
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] >= xs[i - 1] && xs[i] <= 100);
});

test("a target that arrives in steps is followed without jumps", () => {
  // The hand moves 600 px in a second, reported every 40 ms; frames are 60 a second.
  let g = glideAt({ x: 0, y: 0 });
  let prev = 0, biggest = 0;
  for (let t = 0; t <= 1000; t += 1000 / 60) {
    const target = { x: Math.floor(t / 40) * 24, y: 0 };
    g = glideStep(g, target, 1000 / 60);
    biggest = Math.max(biggest, g.pos.x - prev); prev = g.pos.x;
  }
  // The target itself jumps 24 px at a time; the dot's steps stay near the 10 px a frame of the real movement.
  assert.ok(biggest < 13, `biggest frame step ${biggest}`);
});

test("the same time gives the same place at any frame rate", () => {
  const target = { x: 200, y: 50 };
  let a = glideAt({ x: 0, y: 0 }), b = glideAt({ x: 0, y: 0 });
  for (let i = 0; i < 12; i++) a = glideStep(a, target, 10);
  for (let i = 0; i < 24; i++) b = glideStep(b, target, 5);
  assert.ok(Math.abs(a.pos.x - b.pos.x) < 8);
});

test("a frame after a long pause doesn't throw the dot anywhere odd", () => {
  const g = glideStep(glideAt({ x: 0, y: 0 }), { x: 100, y: 100 }, 60_000);
  assert.ok(Math.abs(g.pos.x - 100) < 0.001 && Math.abs(g.pos.y - 100) < 0.001);
});
