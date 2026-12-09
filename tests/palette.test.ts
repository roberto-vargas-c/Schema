// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { boardColors, extractPalette, hexOf, pushRecent, rgbOf, swatchColors, swatchPatch, swatchStrip, swatchText } from "../src/lib/board/palette";

/** RGBA bytes of a picture made of blocks of solid colors, `n` pixels each. */
function picture(blocks: [number, number, number, number][], alpha = 255) {
  const out: number[] = [];
  for (const [r, g, b, n] of blocks) for (let i = 0; i < n; i++) out.push(r, g, b, alpha);
  return Uint8ClampedArray.from(out);
}

test("hex and rgb round trip", () => {
  assert.deepEqual(rgbOf("#A1B2C3"), [161, 178, 195]);
  assert.deepEqual(rgbOf("abc"), [170, 187, 204]);
  assert.equal(rgbOf("red"), null);
  assert.equal(hexOf([161, 178, 195]), "#a1b2c3");
  assert.equal(swatchText("#a1b2c3"), "#A1B2C3\nRGB 161,178,195");
});

test("the dominant colors, most common first", () => {
  const px = picture([[240, 240, 235, 600], [120, 120, 125, 300], [200, 30, 30, 60], [20, 60, 160, 40]]);
  const p = extractPalette(px, 4);
  assert.equal(p.length, 4);
  assert.deepEqual(p.map((c) => c.hex), ["#f0f0eb", "#78787d", "#c81e1e", "#143ca0"]);
  assert.ok(Math.abs(p[0].share - 0.6) < 1e-9);
});

test("a small accent still gets a swatch", () => {
  // a grey facade with a little red door
  const greys: [number, number, number, number][] = [];
  for (let v = 100; v < 200; v += 4) greys.push([v, v, v + 2, 40]);
  const p = extractPalette(picture([...greys, [190, 20, 25, 15]]), 5);
  assert.ok(p.some((c) => c.rgb[0] > 150 && c.rgb[1] < 60), p.map((c) => c.hex).join(" "));
});

test("near-identical colors are one swatch, and transparent pixels are left out", () => {
  const p = extractPalette(picture([[250, 250, 250, 500], [248, 249, 251, 500], [10, 10, 10, 100]]), 6);
  assert.equal(p.length, 2);
  assert.equal(extractPalette(picture([[255, 0, 0, 50]], 0), 6).length, 0);
});

test("the same picture always gives the same palette", () => {
  const px = picture([[12, 80, 40, 90], [180, 160, 120, 210], [90, 70, 50, 140], [230, 220, 200, 70], [60, 110, 170, 30]]);
  assert.deepEqual(extractPalette(px, 6), extractPalette(px, 6));
});

test("a strip of swatches carries the colors and their values", () => {
  const els = swatchStrip(["#112233", "#ffffff"], 100, { groupId: "g", of: "img1" });
  assert.equal(els.length, 2);
  assert.equal(els[0].fill, "#112233");
  assert.equal(els[0].text, "#112233\nRGB 17,34,51");
  assert.deepEqual(els[1].meta?.swatch, { hex: "#ffffff", rgb: [255, 255, 255], of: "img1" });
  assert.equal(els[1].x, 106);
  assert.equal(els[0].groupId, "g");
  assert.equal(swatchStrip(["#000000"], 100, { groupId: "g" })[0].groupId, undefined);
  assert.equal(swatchPatch("#ABCDEF").text, "#ABCDEF\nRGB 171,205,239");
});

test("board colors: swatches newest first, then recent picks, each once", () => {
  const [a, b] = swatchStrip(["#111111", "#222222"], 100, { z: 1 });
  assert.deepEqual(swatchColors([a, b]), ["#222222", "#111111"]);
  const recent = pushRecent(pushRecent(["#333333"], "#111111"), "#444444");
  assert.deepEqual(recent, ["#444444", "#111111", "#333333"]);
  assert.deepEqual(boardColors([a, b], recent), ["#222222", "#111111", "#444444", "#333333"]);
  assert.equal(pushRecent([], "nope").length, 0);
});
