import { test } from "node:test";
import assert from "node:assert/strict";
import { cellLine, cellLines, rowsForLines } from "../src/lib/board/table";
import { csvToElements, parseCsv } from "../src/lib/board/csv";
import type { TableElement } from "../src/lib/board/types";

test("a cell's line breaks become spaces when a table is listed row by row", () => {
  assert.equal(cellLine("Walls\n  brick \nplaster"), "Walls brick plaster");
  assert.equal(cellLine("One line"), "One line");
  assert.deepEqual(cellLines("a\n\nb"), ["a", "", "b"]);
});

test("rows are even without line breaks and taller where a cell has several lines", () => {
  assert.deepEqual(rowsForLines([["a", "b"], ["c", "d"]], 40), { height: 80 });
  const g = rowsForLines([["a", "b"], ["one\ntwo\nthree\nfour", "d"]], 40);
  // Four lines of 14 px text at 1.25 and 8 px of room: 78.
  assert.equal(g.height, 40 + 78);
  assert.deepEqual(g.rowHeights, [40 / 118, 78 / 118]);
  // Two lines need a little more than a usual row.
  assert.equal(rowsForLines([["one\ntwo"]], 40).height, 43);
});

test("a CSV cell quoted over several lines keeps its line breaks in the table", () => {
  const rows = parseCsv('Room,Finishes\nKitchen,"Oak floor\nWhite tiles\nSteel worktop\nBirch fronts"\n');
  const [t] = csvToElements(rows, "table", true, { x: 0, y: 0 }) as TableElement[];
  assert.equal(t.cells[1][1], "Oak floor\nWhite tiles\nSteel worktop\nBirch fronts");
  assert.equal(t.height, 118);
  assert.equal(t.rowHeights?.length, 2);
});
