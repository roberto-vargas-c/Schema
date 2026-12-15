// Run with: npx tsx --test tests/pdfWrite.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { MIN_PAGE_BYTES, SHRINK_STEPS, jpegInfo, jpegPdf, nextStep, pageScale, pdfOverhead, shrinkBudget, shrinkMaxPages } from "../src/lib/board/pdfWrite";

/** The smallest thing jpegInfo accepts: a start marker, an APP0 block to step over, and a frame header. */
function fakeJpeg(width: number, height: number, channels = 3, pad = 0) {
  const head = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255, channels];
  return new Uint8Array([...head, ...new Array(pad).fill(0x55), 0xff, 0xd9]);
}
const join = (parts: Uint8Array[]) => Buffer.concat(parts.map((p) => Buffer.from(p)));

test("reads a JPEG's size and channels from its frame header", () => {
  assert.deepEqual(jpegInfo(fakeJpeg(1200, 800)), { width: 1200, height: 800, channels: 3 });
  assert.deepEqual(jpegInfo(fakeJpeg(64, 4000, 1)), { width: 64, height: 4000, channels: 1 });
  assert.throws(() => jpegInfo(new Uint8Array([1, 2, 3, 4])));
});

test("writes one page per picture, with the picture's bytes untouched and every object where the table says", () => {
  const a = fakeJpeg(1200, 800, 3, 300), b = fakeJpeg(500, 700, 1, 90);
  const pdf = join(jpegPdf([{ jpeg: a, widthPt: 841.89, heightPt: 595.28 }, { jpeg: b, widthPt: 595, heightPt: 842 }]));
  const text = pdf.toString("latin1");
  assert.ok(text.startsWith("%PDF-1.4\n"));
  assert.ok(text.endsWith("%%EOF\n"));
  assert.match(text, /\/Type \/Pages \/Count 2 \/Kids \[3 0 R 6 0 R\]/);
  assert.match(text, /\/MediaBox \[0 0 841\.89 595\.28\]/);
  assert.match(text, /\/Width 1200 \/Height 800 \/ColorSpace \/DeviceRGB/);
  assert.match(text, /\/Width 500 \/Height 700 \/ColorSpace \/DeviceGray/);
  assert.ok(pdf.includes(Buffer.from(a)) && pdf.includes(Buffer.from(b)));
  // The cross-reference table: each offset lands on "<id> 0 obj".
  const xref = Number(/startxref\n(\d+)\n/.exec(text)![1]);
  assert.ok(text.slice(xref).startsWith("xref\n0 9\n"));
  const rows = text.slice(xref).split("\n").slice(2, 11);
  rows.slice(1).forEach((row, i) => assert.ok(text.slice(Number(row.slice(0, 10))).startsWith(`${i + 1} 0 obj\n`), `object ${i + 1}`));
  // Stream lengths are the pictures' own.
  assert.match(text, new RegExp(`/Length ${a.byteLength} >>\\nstream\\n`));
  assert.ok(pdf.byteLength - a.byteLength - b.byteLength <= pdfOverhead(2));
  assert.throws(() => jpegPdf([]));
});

test("pages are never drawn sharper than print, nor with more pixels than a phone's canvas takes", () => {
  // A4 at the top step stops at 300 dpi.
  assert.ok(Math.abs(pageScale(595, 842, 5000) - 300 / 72) < 1e-9);
  // An A0 sheet gets the step's longest side…
  assert.ok(Math.abs(pageScale(3370, 2384, 4000) * 3370 - 4000) < 1e-6);
  // …and a square poster is held to 16 million pixels.
  const k = pageScale(3000, 3000, 5000);
  assert.ok(k * 3000 * k * 3000 <= 16_000_000 + 1);
});

test("steps go down in size and quality, and clearly hopeless ones are skipped", () => {
  SHRINK_STEPS.forEach((s, i) => { if (i) { assert.ok(s.side < SHRINK_STEPS[i - 1].side); assert.ok(s.quality <= SHRINK_STEPS[i - 1].quality); } });
  const budget = 20_000_000;
  assert.equal(nextStep(0, budget * 1.1, budget), 1); // just over: one step down
  assert.ok(nextStep(0, budget * 8, budget) >= 3); // eight times over: several
  assert.equal(nextStep(0, budget * 1000, budget), SHRINK_STEPS.length - 1); // the last step still gets its try
  assert.equal(nextStep(SHRINK_STEPS.length - 1, budget * 2, budget), SHRINK_STEPS.length); // nothing left
});

test("the page limit matches the budget", () => {
  const max = 25 * 1024 * 1024;
  const n = shrinkMaxPages(max);
  assert.ok(shrinkBudget(max, n) / n >= MIN_PAGE_BYTES);
  assert.ok(shrinkBudget(max, n + 1) / (n + 1) < MIN_PAGE_BYTES);
});
