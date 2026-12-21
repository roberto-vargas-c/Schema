// Run with: npx tsx --test tests/gifMake.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseGIF, decompressFrames } from "gifuct-js";
import { backAndForth, fitInside, gifBytesText, gifSize, pictureOrder, videoFrames, MAX_GIF_SECONDS } from "../src/lib/board/gifMake";
import { encodeGif } from "../src/components/board/gifEncode";

const at = (id: string, x: number, y: number, width = 100, height = 100) => ({ id, x, y, width, height });

test("pictures are taken row by row, left to right", () => {
  const els = [at("d", 130, 210), at("b", 120, 12), at("c", 0, 200), at("a", 0, 0), at("e", 260, 190)];
  assert.deepEqual(pictureOrder(els).map((e) => e.id), ["a", "b", "c", "d", "e"]);
});

test("a single row that isn't quite straight stays one row", () => {
  const els = [at("3", 300, 30), at("1", 0, 0), at("2", 150, -20)];
  assert.deepEqual(pictureOrder(els).map((e) => e.id), ["1", "2", "3"]);
});

test("the GIF is never larger than its first frame", () => {
  assert.deepEqual(gifSize(1920, 1080, 480), { width: 480, height: 270 });
  assert.deepEqual(gifSize(200, 100, 480), { width: 200, height: 100 });
  assert.deepEqual(gifSize(0, 0, 480), { width: 1, height: 1 });
});

test("a frame of another shape is fitted whole and centered", () => {
  assert.deepEqual(fitInside(100, 100, 400, 200), { x: 100, y: 0, width: 200, height: 200 });
  assert.deepEqual(fitInside(400, 100, 200, 200), { x: 0, y: 75, width: 200, height: 50 });
});

test("a video's frames cover the chosen part and last as long as it did", () => {
  const { times, delays } = videoFrames(2, 5, 15);
  assert.equal(times.length, 45);
  assert.equal(times[0], 2);
  assert.ok(times[44] < 5);
  assert.equal(delays.reduce((a, b) => a + b, 0), 3000);
  // 15 a second isn't a whole number of hundredths: the frames take turns being 60 and 70 ms.
  assert.deepEqual([...new Set(delays)].sort(), [60, 70]);
});

test("a long part of a video is cut to what a GIF can take", () => {
  const { times, delays } = videoFrames(0, 90, 10);
  assert.equal(times.length, MAX_GIF_SECONDS * 10);
  assert.equal(delays.reduce((a, b) => a + b, 0), MAX_GIF_SECONDS * 1000);
  assert.equal(videoFrames(3, 3, 10).times.length, 1);
});

test("back and forth plays the middle frames again in reverse", () => {
  assert.deepEqual(backAndForth([1, 2, 3, 4]), [1, 2, 3, 4, 3, 2]);
  assert.deepEqual(backAndForth([1, 2]), [1, 2]);
});

test("sizes read in KB and MB", () => {
  assert.equal(gifBytesText(320 * 1024), "320 KB");
  assert.equal(gifBytesText(1.44 * 1024 * 1024), "1.4 MB");
});

const solid = (w: number, h: number, rgba: number[]) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < d.length; i += 4) d.set(rgba, i);
  return d;
};

test("the GIF it writes reads back with the same frames, colors and timing", async () => {
  const w = 8, h = 6;
  const frames = [{ data: solid(w, h, [255, 0, 0, 255]), delay: 100 }, { data: solid(w, h, [0, 0, 255, 255]), delay: 250 }, { data: solid(w, h, [0, 255, 0, 255]), delay: 60 }];
  const seen: number[] = [];
  const bytes = await encodeGif(frames.length, w, h, (i) => frames[i], (s) => seen.push(s));
  assert.equal(String.fromCharCode(...bytes.subarray(0, 6)), "GIF89a");
  const gif = parseGIF(bytes.buffer);
  assert.deepEqual([gif.lsd.width, gif.lsd.height], [w, h]);
  const out = decompressFrames(gif, true);
  assert.deepEqual(out.map((f) => f.delay), [100, 250, 60]);
  const px = (f: (typeof out)[number]) => [...f.patch.subarray(0, 3)].map((v) => (v > 200 ? 1 : v < 55 ? 0 : -1));
  assert.deepEqual(out.map(px), [[1, 0, 0], [0, 0, 1], [0, 1, 0]]);
  assert.equal(seen.at(-1), 1);
});

test("see-through pixels stay see-through", async () => {
  const w = 4, h = 4;
  const data = solid(w, h, [0, 0, 0, 0]);
  data.set([255, 128, 0, 255], 0);
  const bytes = await encodeGif(2, w, h, () => ({ data, delay: 100 }));
  const [f] = decompressFrames(parseGIF(bytes.buffer), true);
  assert.equal(f.patch[3], 255);
  assert.equal(f.patch[7], 0);
  assert.equal(f.disposalType, 2);
});

test("making a GIF can be canceled", async () => {
  const stop = new AbortController();
  stop.abort();
  await assert.rejects(encodeGif(2, 1, 1, () => ({ data: solid(1, 1, [0, 0, 0, 255]), delay: 100 }), undefined, stop.signal), { name: "AbortError" });
});
