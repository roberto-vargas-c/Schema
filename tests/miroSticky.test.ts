// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mapMiroBoard } from "../src/lib/board/miro";
import { oldMiroStickyFix, stickyFontFor } from "../src/lib/board/miroSticky";
import { makeElement, STICKY_COLORS } from "../src/lib/board/types";

const note = (width: number, height: number, fillColor = "light_pink") => ({
  id: "n1", type: "sticky_note", data: { content: "<p>1 large dining chandelier</p>" },
  style: { fillColor, textAlign: "center", textAlignVertical: "middle" },
  position: { x: 0, y: 0 }, geometry: { width, height },
});

test("an imported note has its words in the same proportion as a note drawn here", () => {
  const [small] = mapMiroBoard([note(199, 228)], []).elements;
  assert.equal(small.fontSize, 20);
  // The note from the report: a large note whose words used to stop at 36.
  const [large] = mapMiroBoard([note(1990, 2280)], []).elements;
  assert.equal(large.fontSize, 199);
  assert.equal(stickyFontFor(180, 180), makeElement("sticky", 0, 0).fontSize);
});

test("Miro colors with a counterpart take our note colors; the others are kept", () => {
  assert.equal(mapMiroBoard([note(199, 228)], []).elements[0].fill, STICKY_COLORS[1]);
  assert.equal(mapMiroBoard([note(199, 228, "light_yellow")], []).elements[0].fill, STICKY_COLORS[0]);
  assert.equal(mapMiroBoard([note(199, 228, "red")], []).elements[0].fill, "#f0939d");
});

test("notes from an earlier import are fixed once; other notes are left alone", () => {
  const old = makeElement("sticky", 0, 0, { width: 1990, height: 2280, fill: "#ffcee0", fontSize: 36, text: "x" });
  const fix = oldMiroStickyFix(old)!;
  assert.deepEqual(fix, { fill: STICKY_COLORS[1], fontSize: 199 });
  assert.equal(oldMiroStickyFix({ ...old, ...fix }), null);
  // A Miro color with no counterpart: only the words change.
  assert.deepEqual(oldMiroStickyFix({ ...old, fill: "#f0939d", width: 199, height: 228, fontSize: 199 / 11 }), { fontSize: 20 });
  // Notes drawn here, whatever their size or words.
  assert.equal(oldMiroStickyFix(makeElement("sticky", 0, 0, { fontSize: 12 })), null);
  assert.equal(oldMiroStickyFix(makeElement("sticky", 0, 0, { width: 900, height: 900, fill: STICKY_COLORS[1], fontSize: 18 })), null);
});
