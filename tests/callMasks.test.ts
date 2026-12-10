// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { MASKS, drawMask, faceFrame, isMask } from "../src/lib/board/callMasks";
import { SCENES, drawScene, isScene } from "../src/lib/board/callScenes";

/** A face mesh with only the points the masks use, eyes at (ax, ay) and (bx, by) in 0..1 of the picture. */
function face(ax: number, ay: number, bx: number, by: number) {
  const pts = Array.from({ length: 478 }, () => ({ x: (ax + bx) / 2, y: (ay + by) / 2 }));
  pts[33] = pts[133] = { x: ax, y: ay };
  pts[362] = pts[263] = { x: bx, y: by };
  return pts;
}
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);

test("faceFrame puts the origin between the eyes and measures in eye distances", () => {
  const pts = face(0.4, 0.5, 0.6, 0.5);
  pts[4] = { x: 0.5, y: 0.75 };
  const f = faceFrame(pts, 1000, 500)!;
  assert.deepEqual(f.origin, { x: 500, y: 250 });
  near(f.unit, 200); near(f.angle, 0);
  const nose = f.local(4);
  near(nose.x, 0); near(nose.y, 0.625);
});

test("faceFrame follows a tilted head", () => {
  // Eyes one above the other: the head lies on its side, and "down the face" runs sideways in the picture.
  const pts = face(0.5, 0.4, 0.5, 0.6);
  pts[4] = { x: 0.4, y: 0.5 };
  const f = faceFrame(pts, 100, 100)!;
  near(f.angle, Math.PI / 2);
  const nose = f.local(4);
  near(nose.x, 0); near(nose.y, 0.5);
});

test("faceFrame gives up on too few points or a face too small to see", () => {
  assert.equal(faceFrame([], 640, 480), null);
  assert.equal(faceFrame(face(0.5, 0.5, 0.501, 0.5), 640, 480), null);
});

/** A canvas context that accepts every call and counts the drawing ones. */
function fakeContext() {
  const calls: string[] = [];
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : k.startsWith("create") ? () => gradient : (...a: unknown[]) => { void a; calls.push(k); }),
    set: (t, k: string, v) => { t[k] = v; return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

test("every mask draws on a face and leaves the canvas as it found it", () => {
  for (const id of MASKS) {
    const { ctx, calls } = fakeContext();
    drawMask(ctx, id, face(0.4, 0.5, 0.6, 0.5), 640, 480);
    assert.ok(calls.includes("fill") || calls.includes("stroke"), `${id} draws`);
    assert.equal(calls.filter((c) => c === "save").length, calls.filter((c) => c === "restore").length, `${id} restores`);
    assert.equal(calls[0], "save");
  }
  const { ctx, calls } = fakeContext();
  drawMask(ctx, "glasses", [], 640, 480);
  assert.deepEqual(calls, []);
});

test("every scene draws at any size", () => {
  for (const id of SCENES) for (const [w, h] of [[640, 480], [144, 96]]) {
    const { ctx, calls } = fakeContext();
    drawScene(ctx, id, w, h);
    assert.ok(calls.includes("fillRect"), `${id} fills ${w}x${h}`);
  }
});

test("saved choices are checked against the lists", () => {
  assert.equal(isMask("cat"), true);
  assert.equal(isMask("dog"), false);
  assert.equal(isMask(null), false);
  assert.equal(isScene("blueprint"), true);
  assert.equal(isScene("beach"), false);
});
