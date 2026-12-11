// Run with: npx tsx --test tests/*.test.ts
// How the table features that came in together work with each other: cell styles, table looks, and the + and − buttons.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cellStyle } from "../src/lib/board/tableCells";
import { changeTracks } from "../src/lib/board/table";

const table = { cells: [["A", "B"], ["1", "2"], ["3", "4"]], width: 200, height: 90, header: true } as const;

test("a look that sets the first column apart makes its cells bold, and a cell's own style still wins", () => {
  const t = { ...table, style: "first-column", cellStyles: { "2,0": { bold: false } } };
  assert.equal(cellStyle(t, 1, 0).bold, true);
  assert.equal(cellStyle(t, 1, 1).bold, false);
  assert.equal(cellStyle(t, 2, 0).bold, false);
});

test("removing the last row or column takes the styles of its cells with it", () => {
  const t = { ...table, cells: table.cells.map((r) => [...r]), cellStyles: { "2,1": { italic: true }, "1,0": { align: "right" as const } } };
  assert.deepEqual(changeTracks(t, "row", -1)?.cellStyles, { "1,0": { align: "right" } });
  assert.deepEqual(changeTracks(t, "col", -1)?.cellStyles, { "1,0": { align: "right" } });
  assert.equal(changeTracks({ ...t, cellStyles: { "2,1": { italic: true } } }, "row", -1)?.cellStyles, null);
  assert.equal(changeTracks(t, "row", 1)?.cellStyles, undefined);
});
