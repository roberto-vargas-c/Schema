// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { cropRect, exportName, exportSize, parseExport, pdfPageSize, DEFAULT_EXPORT, IMAGE_FORMATS } from "../src/lib/board/imageExport";
import { MESSAGES } from "../src/lib/i18n/messages";

test("converted files get the new format's extension", () => {
  assert.equal(exportName("site photo.jpeg", "png"), "site photo.png");
  assert.equal(exportName("plan.PNG", "jpeg"), "plan.jpg");
  assert.equal(exportName("ai-image-1", "webp"), "ai-image-1.webp");
  assert.equal(exportName("facade.v2.heic", "avif"), "facade.v2.avif");
  assert.equal(exportName("", "pdf"), "image.pdf");
  assert.equal(exportName("photo.jpg", "original"), "photo.jpg");
});

test("pictures are only made smaller, to the longest side chosen", () => {
  assert.deepEqual(exportSize(4000, 3000, 0), { width: 4000, height: 3000 });
  assert.deepEqual(exportSize(4000, 3000, 1920), { width: 1920, height: 1440 });
  assert.deepEqual(exportSize(1000, 3000, 1080), { width: 360, height: 1080 });
  assert.deepEqual(exportSize(800, 600, 3840), { width: 800, height: 600 });
});

test("pictures too big for a canvas are made to fit", () => {
  const s = exportSize(40000, 30000, 0);
  assert.ok(s.width <= 16384 && s.height <= 16384);
  assert.ok(s.width * s.height <= 16384 * 16384 / 4 + 40000);
});

test("the crop shown on the board is the part kept", () => {
  assert.deepEqual(cropRect(1000, 500, undefined), { x: 0, y: 0, width: 1000, height: 500 });
  assert.deepEqual(cropRect(1000, 500, { x: 0.1, y: 0.2, width: 0.5, height: 0.5 }), { x: 100, y: 100, width: 500, height: 250 });
  assert.deepEqual(cropRect(1000, 500, { x: 0.8, y: 0, width: 0.5, height: 1 }), { x: 800, y: 0, width: 200, height: 500 });
  assert.deepEqual(cropRect(1000, 500, { x: 0, y: 0, width: 0, height: 1 }), { x: 0, y: 0, width: 1000, height: 500 });
});

test("PDF pages fit on A3", () => {
  assert.deepEqual(pdfPageSize(800, 600), { width: 600, height: 450 });
  const big = pdfPageSize(6000, 4000);
  assert.ok(big.width <= 1191 && big.height <= 842);
  assert.ok(Math.abs(big.width / big.height - 1.5) < 0.01);
  const tall = pdfPageSize(2000, 6000);
  assert.ok(tall.height <= 1191 && tall.width <= 842);
});

test("a saved choice is read back, and anything odd falls back", () => {
  assert.deepEqual(parseExport(JSON.stringify({ format: "webp", quality: 0.8, maxSide: 1920 })), { format: "webp", quality: 0.8, maxSide: 1920 });
  assert.deepEqual(parseExport(JSON.stringify({ format: "tga", quality: 2, maxSide: 7 })), DEFAULT_EXPORT);
  assert.deepEqual(parseExport("not json"), DEFAULT_EXPORT);
  assert.deepEqual(parseExport(null), DEFAULT_EXPORT);
});

test("every format's description is translated", () => {
  for (const f of IMAGE_FORMATS) assert.ok(f.hint in MESSAGES, f.hint);
});
