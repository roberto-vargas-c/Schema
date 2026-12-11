// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cellStyle, cellsToText, clearCells, copyCells, movePick, pasteCells, pickRange, rangeCells, readCellsClip, textToCells, toggleCellStyle, withCellStyles,
} from "../src/lib/board/tableCells";
import type { TableElement } from "../src/lib/board/types";

const table = (extra: Partial<TableElement> = {}) => ({
  id: "t", header: true,
  cells: [["Room", "Area", "Notes"], ["Hall", "12", ""], ["Kitchen", "18", "north"], ["Bath", "6", ""]],
  ...extra,
}) as TableElement;

test("a click alone picks the table, not its cells", () => {
  assert.equal(pickRange({ id: "t", r: 1, c: 1 }, table()), null);
  assert.equal(pickRange({ id: "other", r: 1, c: 1, r2: 1, c2: 1 }, table()), null);
});

test("a block runs between its two corners, whichever way it was dragged", () => {
  assert.deepEqual(pickRange({ id: "t", r: 3, c: 2, r2: 1, c2: 0 }, table()), { r0: 1, c0: 0, r1: 3, c1: 2 });
  assert.equal(rangeCells({ r0: 1, c0: 0, r1: 3, c1: 2 }).length, 9);
});

test("a block stays inside a table that lost rows, and goes when its first cell is gone", () => {
  assert.deepEqual(pickRange({ id: "t", r: 1, c: 1, r2: 9, c2: 9 }, table()), { r0: 1, c0: 1, r1: 3, c1: 2 });
  assert.equal(pickRange({ id: "t", r: 7, c: 1, r2: 7, c2: 1 }, table()), null);
});

test("arrows move the picked cell and Shift stretches the block, both stopping at the edges", () => {
  const t = table();
  assert.deepEqual(movePick({ id: "t", r: 1, c: 1, r2: 2, c2: 2 }, 1, 0, false, t), { id: "t", r: 2, c: 1, r2: 2, c2: 1 });
  assert.deepEqual(movePick({ id: "t", r: 0, c: 0, r2: 0, c2: 0 }, -1, -1, false, t), { id: "t", r: 0, c: 0, r2: 0, c2: 0 });
  assert.deepEqual(movePick({ id: "t", r: 1, c: 1, r2: 3, c2: 2 }, 1, 1, true, t), { id: "t", r: 1, c: 1, r2: 3, c2: 2 });
  assert.deepEqual(movePick({ id: "t", r: 1, c: 1, r2: 1, c2: 1 }, 1, 0, true, t), { id: "t", r: 1, c: 1, r2: 2, c2: 1 });
});

test("a cell follows the table's style until it gets its own", () => {
  const t = table({ italic: true, align: "center" });
  assert.deepEqual(cellStyle(t, 0, 0), { bold: true, italic: true, underline: false, strike: false, align: "center" });
  assert.equal(cellStyle(t, 1, 0).bold, false);
  const styles = withCellStyles(t, { r0: 1, c0: 0, r1: 2, c1: 1 }, { bold: true, align: "right" });
  assert.deepEqual(styles, { "1,0": { bold: true, align: "right" }, "1,1": { bold: true, align: "right" }, "2,0": { bold: true, align: "right" }, "2,1": { bold: true, align: "right" } });
  assert.equal(cellStyle({ ...t, cellStyles: styles }, 2, 1).align, "right");
  assert.equal(cellStyle({ ...t, cellStyles: styles }, 3, 1).align, "center");
});

test("only what differs from the table's style is saved", () => {
  const t = table({ cellStyles: { "1,0": { bold: true } } });
  assert.equal(withCellStyles(t, { r0: 1, c0: 0, r1: 1, c1: 0 }, { bold: false }), undefined);
  // The header row is bold already: making it bold saves nothing, taking the bold off does.
  assert.equal(withCellStyles(table(), { r0: 0, c0: 0, r1: 0, c1: 2 }, { bold: true }), undefined);
  assert.deepEqual(withCellStyles(table(), { r0: 0, c0: 0, r1: 0, c1: 0 }, { bold: false }), { "0,0": { bold: false } });
});

test("a style button turns the style on unless every picked cell has it", () => {
  const t = table({ cellStyles: { "1,0": { bold: true } } });
  assert.deepEqual(toggleCellStyle(t, { r0: 1, c0: 0, r1: 1, c1: 1 }, "bold"), { bold: true });
  assert.deepEqual(toggleCellStyle(t, { r0: 0, c0: 0, r1: 1, c1: 0 }, "bold"), { bold: false });
});

test("clearing empties the block and leaves the rest", () => {
  assert.deepEqual(clearCells(table().cells, { r0: 1, c0: 0, r1: 2, c1: 1 }),
    [["Room", "Area", "Notes"], ["", "", ""], ["", "", "north"], ["Bath", "6", ""]]);
});

test("copied cells are tab-separated text that reads back the same, line breaks and quotes included", () => {
  const cells = [["a", "two\nlines", ""], ["", "say \"hi\"", "tab\there"]];
  assert.deepEqual(textToCells(cellsToText(cells)), cells);
  assert.equal(cellsToText([["a", "b"], ["c", "d"]]), "a\tb\nc\td");
  // What a spreadsheet puts on the clipboard ends with a line break.
  assert.deepEqual(textToCells("1\t2\r\n3\t\r\n"), [["1", "2"], ["3", ""]]);
});

test("a copy brings each cell's own style and the color it shows", () => {
  const t = table({ cellStyles: { "1,1": { italic: true } }, colors: { rows: { 1: { fill: "#fef3c7" } }, cells: { "1,1": { ink: "#b91c1c" } } } });
  const clip = copyCells(t, { r0: 1, c0: 0, r1: 1, c1: 1 });
  assert.deepEqual(clip.cells, [["Hall", "12"]]);
  assert.deepEqual(clip.styles, [[null, { italic: true }]]);
  assert.deepEqual(clip.paints, [[{ fill: "#fef3c7" }, { fill: "#fef3c7", ink: "#b91c1c" }]]);
  assert.deepEqual(readCellsClip(JSON.stringify(clip)), clip);
});

test("what isn't a copy of cells, or carries junk, is not read as one", () => {
  assert.equal(readCellsClip(""), null);
  assert.equal(readCellsClip("{\"v\":1,\"cells\":[[1]]}"), null);
  assert.deepEqual(readCellsClip("{\"v\":1,\"cells\":[[\"a\"]],\"styles\":[[{\"bold\":\"yes\",\"align\":\"up\"}]],\"paints\":[[{\"fill\":\"url(x)\"}]]}"),
    { v: 1, cells: [["a"]], styles: [[null]], paints: [[null]] });
});

test("a paste lays the block out from the picked cell and stops at the table's edge", () => {
  const out = pasteCells(table(), { r0: 2, c0: 1, r1: 2, c1: 1 }, { cells: [["a", "b", "c"], ["d", "e", "f"], ["g", "h", "i"]] });
  assert.deepEqual(out.cells, [["Room", "Area", "Notes"], ["Hall", "12", ""], ["Kitchen", "a", "b"], ["Bath", "d", "e"]]);
  assert.deepEqual(out.range, { r0: 2, c0: 1, r1: 3, c1: 2 });
});

test("one copied cell fills every picked cell", () => {
  const out = pasteCells(table(), { r0: 1, c0: 2, r1: 3, c1: 2 }, { cells: [["tbd"]] });
  assert.deepEqual(out.cells.map((r) => r[2]), ["Notes", "tbd", "tbd", "tbd"]);
});

test("a paste of text keeps the cells' looks; a paste of copied cells replaces them", () => {
  const t = table({ cellStyles: { "1,0": { bold: true } }, colors: { cells: { "1,0": { fill: "#fecaca" } } } });
  const at = { r0: 1, c0: 0, r1: 1, c1: 0 };
  const text = pasteCells(t, at, { cells: [["x"]] });
  assert.deepEqual([text.cellStyles, text.colors], [t.cellStyles, t.colors]);
  const plain = pasteCells(t, at, { v: 1, cells: [["x"]], styles: [[null]], paints: [[null]] });
  assert.deepEqual([plain.cellStyles, plain.colors], [undefined, undefined]);
  const styled = pasteCells(t, at, { v: 1, cells: [["x"]], styles: [[{ italic: true }]], paints: [[{ fill: "#bfdbfe" }]] });
  assert.deepEqual([styled.cellStyles, styled.colors], [{ "1,0": { italic: true } }, { cells: { "1,0": { fill: "#bfdbfe" } } }]);
});
