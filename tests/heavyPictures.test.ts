import { test } from "node:test";
import assert from "node:assert/strict";
import { heavyPictureOptions, isPicture, splitHeavyPictures } from "../src/lib/board/heavyPictures";
import { BUCKET_MAX_BYTES, UPLOAD_MAX_BYTES, uploadLimit } from "../src/lib/media";

const MB = 1024 * 1024;
const file = (name: string, type: string, mb: number) => ({ name, type, size: mb * MB });
const withStorage = { maxBytes: 25 * MB, keepMaxBytes: 95 * MB }, without = { maxBytes: 25 * MB, keepMaxBytes: 25 * MB };

test("pictures are known by type or by name", () => {
  assert.ok(isPicture({ name: "a", type: "image/jpeg" }));
  assert.ok(isPicture({ name: "scan.TIFF", type: "" }));
  assert.ok(!isPicture({ name: "plan.pdf", type: "application/pdf" }));
});

test("a photo over the limit can be made smaller, or kept where files that large are stored", () => {
  assert.deepEqual(heavyPictureOptions(file("a.jpg", "image/jpeg", 40), withStorage), { reduce: true, keep: true });
  assert.deepEqual(heavyPictureOptions(file("a.jpg", "image/jpeg", 40), without), { reduce: true, keep: false });
  assert.deepEqual(heavyPictureOptions(file("a.jpg", "image/jpeg", 120), withStorage), { reduce: true, keep: false });
});

test("a GIF keeps its animation, so it can only be kept", () => {
  assert.deepEqual(heavyPictureOptions(file("a.gif", "image/gif", 40), withStorage), { reduce: false, keep: true });
});

test("a choice sends each picture where it can go, and leaves out the rest", () => {
  const jpg = file("a.jpg", "image/jpeg", 40), gif = file("b.gif", "image/gif", 30), huge = file("c.png", "image/png", 200);
  const all = [jpg, gif, huge];
  assert.deepEqual(splitHeavyPictures(all, "high", withStorage), { reduce: [jpg, huge], keep: [], left: [gif] });
  assert.deepEqual(splitHeavyPictures(all, "folder", withStorage), { reduce: [], keep: [jpg, gif], left: [huge] });
  assert.deepEqual(splitHeavyPictures(all, null, withStorage), { reduce: [], keep: [], left: all });
});

test("the server takes a bigger picture only when it is kept in a folder and there is object storage", () => {
  assert.equal(uploadLimit("image/jpeg", true), UPLOAD_MAX_BYTES);
  assert.equal(uploadLimit("image/jpeg", true, true), BUCKET_MAX_BYTES);
  assert.equal(uploadLimit("image/jpeg", false, true), UPLOAD_MAX_BYTES);
  assert.equal(uploadLimit("video/mp4", true, true), UPLOAD_MAX_BYTES);
});
