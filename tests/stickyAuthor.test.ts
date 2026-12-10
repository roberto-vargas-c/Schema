// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { stickyAuthorLabel } from "../src/components/board/stickyAuthor";

// "Roberto" is about 3.6 font sizes wide.
const NAME = 3.6;

test("a standard note keeps the name where it was: 11 high, 10 from the sides", () => {
  const at = stickyAuthorLabel({ width: 180, height: 180 }, 18, NAME)!;
  assert.equal(at.fontSize, 11);
  assert.equal(at.x, 10);
  assert.equal(at.width, 160);
  assert.ok(at.y + at.fontSize <= 180 - 8);
});

test("a small note gets a smaller name, never larger than its words", () => {
  // The case from the report: a note shrunk to about a third, its words at 6.
  const at = stickyAuthorLabel({ width: 56, height: 56 }, 6, NAME)!;
  assert.ok(at.fontSize < 6, `${at.fontSize} is smaller than the words`);
  assert.ok(NAME * at.fontSize <= at.width, "the whole name fits, nothing is cut");
  assert.ok(at.y > 56 / 2 && at.y + at.fontSize < 56);
});

test("the name grows with a large note but stays under the size of the words", () => {
  const big = stickyAuthorLabel({ width: 540, height: 540 }, 54, NAME)!;
  assert.equal(big.fontSize, 33);
  const fullOfText = stickyAuthorLabel({ width: 540, height: 540 }, 12, NAME)!;
  assert.ok(fullOfText.fontSize < 12);
});

test("a long name is drawn smaller before it is cut", () => {
  const long = 16; // about 30 letters
  const at = stickyAuthorLabel({ width: 180, height: 180 }, 18, long)!;
  assert.ok(at.fontSize < 11 && at.fontSize >= 11 * 0.7);
  assert.ok(long * at.fontSize <= at.width + 0.5, "fits once it is smaller");
  const longer = stickyAuthorLabel({ width: 180, height: 180 }, 18, 40)!;
  assert.equal(longer.fontSize, 7.7); // as small as it goes; the rest is cut with "…"
});

test("a narrow note gets a name small enough to fit it", () => {
  const at = stickyAuthorLabel({ width: 30, height: 180 }, 18, NAME)!;
  assert.ok(NAME * at.fontSize <= at.width);
});

test("a note with no room at all leaves the name out", () => {
  assert.equal(stickyAuthorLabel({ width: 0, height: 0 }, 18, NAME), null);
  assert.equal(stickyAuthorLabel({ width: 180, height: 180 }, 0, NAME), null);
});
