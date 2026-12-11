// Run with: npx tsx --test tests/tableEdges.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { changeTracks, edgeControls, tableGrid } from "../src/lib/board/table";

const table = (rows: number, cols: number, extra: object = {}) => ({
  cells: Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => `${r}${c}`)),
  width: cols * 100, height: rows * 40, colWidths: undefined as number[] | undefined, rowHeights: undefined as number[] | undefined,
  colors: undefined, ...extra,
});
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test("adding a row keeps the other rows' size and what they say", () => {
  const t = table(3, 2);
  const e = changeTracks(t, "row", 1)!;
  assert.equal(e.cells.length, 4);
  assert.deepEqual(e.cells[3], ["", ""]);
  assert.deepEqual(e.cells.slice(0, 3), t.cells);
  near(e.height, 160);
  assert.equal(e.width, 200);
  const { ys } = tableGrid({ ...t, ...e });
  [0, 40, 80, 120, 160].forEach((y, i) => near(ys[i], y));
});

test("adding a column keeps uneven columns as wide as they were", () => {
  const t = table(2, 2, { colWidths: [0.75, 0.25] });
  const e = changeTracks(t, "col", 1)!;
  assert.deepEqual(e.cells, [["00", "01", ""], ["10", "11", ""]]);
  near(e.width, 300);
  const { xs } = tableGrid({ ...t, ...e });
  [0, 150, 200, 300].forEach((x, i) => near(xs[i], x));
});

test("removing takes the last row or column and shrinks the table by it", () => {
  const t = table(3, 3, { rowHeights: [0.25, 0.25, 0.5] });
  const r = changeTracks(t, "row", -1)!;
  assert.deepEqual(r.cells, t.cells.slice(0, 2));
  near(r.height, 60);
  const c = changeTracks(t, "col", -1)!;
  assert.deepEqual(c.cells, [["00", "01"], ["10", "11"], ["20", "21"]]);
  near(c.width, 200);
});

test("a table keeps at least one row and one column", () => {
  assert.equal(changeTracks(table(1, 3), "row", -1), null);
  assert.equal(changeTracks(table(3, 1), "col", -1), null);
  assert.ok(changeTracks(table(1, 3), "col", -1));
});

test("adding then removing gives the table back as it was", () => {
  const t = table(2, 3, { colWidths: [0.5, 0.3, 0.2] });
  const added = { ...t, ...changeTracks(t, "col", 1)! } as typeof t;
  const back = changeTracks(added, "col", -1)!;
  assert.deepEqual(back.cells, t.cells);
  near(back.width, t.width);
  back.colWidths!.forEach((v, i) => near(v, t.colWidths![i]));
});

test("colors of the row or column that goes away go with it", () => {
  const colors = { header: { fill: "#334155" }, rows: { "0": { fill: "#fef3c7" }, "2": { fill: "#fecaca" } }, cols: { "1": { ink: "#b91c1c" } }, cells: { "2,0": { fill: "#bbf7d0" }, "0,1": { fill: "#bfdbfe" } } };
  const t = table(3, 2, { colors });
  assert.deepEqual(changeTracks(t, "row", -1)!.colors, { header: { fill: "#334155" }, rows: { "0": { fill: "#fef3c7" } }, cols: { "1": { ink: "#b91c1c" } }, cells: { "0,1": { fill: "#bfdbfe" } } });
  assert.deepEqual(changeTracks(t, "col", -1)!.colors, { header: { fill: "#334155" }, rows: colors.rows, cells: { "2,0": { fill: "#bbf7d0" } } });
  // Nothing left: null, so the saved table drops its colors.
  assert.equal(changeTracks(table(2, 2, { colors: { cols: { "1": { fill: "#fef3c7" } } } }), "col", -1)!.colors, null);
  // Adding never touches colors.
  assert.equal("colors" in changeTracks(t, "row", 1)!, false);
});

test("edge buttons sit outside the right and bottom edges and keep their size on screen", () => {
  for (const scale of [0.25, 1, 3]) {
    const ui = edgeControls(400, 200, scale, false);
    near(ui.size * scale, 24);
    const col = ui.buttons.filter((b) => b.axis === "col"), row = ui.buttons.filter((b) => b.axis === "row");
    assert.deepEqual(col.map((b) => b.by), [1, -1]);
    assert.deepEqual(row.map((b) => b.by), [1, -1]);
    for (const b of col) { assert.ok(b.x - ui.size / 2 > 400); assert.ok(b.x + ui.size / 2 <= 400 + ui.reach); }
    for (const b of row) { assert.ok(b.y - ui.size / 2 > 200); assert.ok(b.y + ui.size / 2 <= 200 + ui.reach); }
    near((col[0].y + col[1].y) / 2, 100);
    near((row[0].x + row[1].x) / 2, 200);
  }
  assert.ok(edgeControls(400, 200, 1, true).size >= 32, "big enough for a finger");
});
