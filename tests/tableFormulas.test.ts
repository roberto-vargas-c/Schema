// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { cellName, columnName, formatNumber, formulaFor, isFormula, parseCellNumber, shiftFormula, shownCells } from "../src/lib/board/tableFormulas";
import { copyCells, pasteCells, readCellsClip } from "../src/lib/board/tableCells";

const one = (formula: string, cells: string[][] = []) => shownCells([...cells, [formula]])[cells.length][0];

test("cells are named by column letter and row number", () => {
  assert.equal(columnName(0), "A");
  assert.equal(columnName(25), "Z");
  assert.equal(columnName(26), "AA");
  assert.equal(cellName(2, 1), "B3");
});

test("only text that starts with = is an equation", () => {
  assert.ok(isFormula("=1+1"));
  assert.ok(isFormula("  = A1"));
  assert.ok(!isFormula("="));
  assert.ok(!isFormula("1+1"));
  assert.ok(!isFormula(""));
});

test("arithmetic follows the usual order", () => {
  assert.equal(one("=1+2*3"), "7");
  assert.equal(one("=(1+2)*3"), "9");
  assert.equal(one("=2^3^2"), "512");
  assert.equal(one("=-2^2"), "-4");
  assert.equal(one("=10/4"), "2.5");
  assert.equal(one("=10/3"), "3.33");
  assert.equal(one("=0.1+0.2"), "0.3");
  assert.equal(one("=50%*200"), "100");
  assert.equal(one("= 6 × 7 − 2"), "40");
  assert.equal(one("=1/1000"), "0.001");
});

test("equations read other cells", () => {
  const cells = [["Room", "Area", "Price"], ["Kitchen", "12", "100"], ["Bath", "8", "250"]];
  const t = shownCells([...cells, ["Total", "=SUM(B2:B3)", "=B2*C2+B3*C3"]]);
  assert.deepEqual(t[3], ["Total", "20", "3200"]);
  assert.equal(one("=b2*c2", cells), "1200");
  assert.equal(one("=AVERAGE(B2:B3)", cells), "10");
  assert.equal(one("=MIN(B2:C3)", cells), "8");
  assert.equal(one("=MAX(B2:B3; 40)", cells), "40");
  assert.equal(one("=COUNT(A1:C3)", cells), "4");
  assert.equal(one("=suma(B2:B3)", cells), "20");
  // Text in a range is skipped; an empty cell used alone counts as 0.
  assert.equal(one("=SUM(A1:B3)", cells), "20");
  assert.equal(one("=B2+D9", [...cells.map((r) => [...r, ""])]), "#REF!");
});

test("an equation can use the result of another", () => {
  const t = shownCells([["2", "=A1*2", "=B1+1", "=SUM(A1:C1)"]]);
  assert.deepEqual(t[0], ["2", "4", "5", "11"]);
});

test("numbers are read with units, currency and either decimal mark", () => {
  assert.equal(parseCellNumber("45 m²")?.value, 45);
  assert.equal(parseCellNumber("€ 1.200,50")?.value, 1200.5);
  assert.equal(parseCellNumber("$1,200.50")?.value, 1200.5);
  assert.equal(parseCellNumber("1,200")?.value, 1200);
  assert.equal(parseCellNumber("12,5")?.value, 12.5);
  assert.equal(parseCellNumber("1.234.567")?.value, 1234567);
  assert.equal(parseCellNumber("21%")?.value, 0.21);
  assert.equal(parseCellNumber("-3")?.value, -3);
  assert.equal(parseCellNumber("−€5")?.value, -5);
  assert.equal(parseCellNumber("12 m2")?.value, 12);
  for (const text of ["Kitchen", "Room 2", "2026-05-01", "12/05", "10:30", "3-4", "1,2,3", ""]) assert.equal(parseCellNumber(text), null, text);
});

test("results use a decimal comma when the numbers were written with one", () => {
  assert.equal(shownCells([["12,5 m²", "7,25 m²", "=A1+B1"]])[0][2], "19,75");
  assert.equal(shownCells([["12.5", "7.25", "=A1+B1"]])[0][2], "19.75");
  assert.equal(formatNumber(1234.5678), "1234.57");
  assert.equal(formatNumber(-0.001), "-0.001");
  assert.equal(formatNumber(-0.0000001, false, 2), "0.00");
});

test("ROUND keeps the decimals it was asked for", () => {
  assert.equal(one("=ROUND(10/3)"), "3");
  assert.equal(one("=ROUND(10/3, 3)"), "3.333");
  assert.equal(one("=ROUND(2.5, 1)"), "2.5");
  assert.equal(one("=ROUND(1.005, 2)"), "1.01");
  assert.equal(one("=ABS(-4)"), "4");
});

test("what can't be worked out says why", () => {
  assert.equal(one("=1/0"), "#DIV/0!");
  assert.equal(one("=Z99"), "#REF!");
  assert.equal(one("=A1+1", [["Kitchen"]]), "#VALUE!");
  assert.equal(one("=AVERAGE(A1:A1)", [["Kitchen"]]), "#DIV/0!");
  assert.deepEqual(shownCells([["=B1", "=A1"]])[0], ["#CYCLE!", "#CYCLE!"]);
  assert.equal(shownCells([["=A1"]])[0][0], "#CYCLE!");
});

test("text that only starts with = stays as typed", () => {
  for (const text of ["=> next step", "= 12 m² in total", "=SUM(", "=FOO(1)", "=1 2", "=A1:B2:C3"]) assert.equal(one(text), text);
});

test("a table without equations is given back as it is", () => {
  const cells = [["a", "1"], ["b", "2"]];
  assert.equal(shownCells(cells), cells);
});

test("a copied equation names cells as far away as before", () => {
  assert.equal(shiftFormula("=B2*C2", 1, 0), "=B3*C3");
  assert.equal(shiftFormula("=SUM(B2:B5)", 0, 1), "=SUM(C2:C5)");
  assert.equal(shiftFormula("=B2*$C$1", 2, 2), "=D4*$C$1");
  assert.equal(shiftFormula("=B$2+$B2", 1, 1), "=C$2+$B3");
  assert.equal(shiftFormula("=A1", -1, 0), "=#REF!");
  assert.equal(shiftFormula("=MAX(A1;2)", 1, 0), "=MAX(A2;2)");
  assert.equal(shiftFormula("B2 is fine", 1, 0), "B2 is fine");
  assert.equal(shiftFormula("=> see B2", 1, 0), "=> see B2");
});

test("pasting copied cells moves their equations, cutting does not", () => {
  const t = { id: "t", header: true, cells: [["Room", "m²", "€/m²", "€"], ["Kitchen", "12", "100", "=B2*C2"], ["Bath", "8", "250", ""]] };
  const clip = readCellsClip(JSON.stringify(copyCells(t, { r0: 1, c0: 3, r1: 1, c1: 3 })))!;
  assert.deepEqual(clip.at, [1, 3]);
  const pasted = pasteCells(t, { r0: 2, c0: 3, r1: 2, c1: 3 }, clip);
  assert.equal(pasted.cells[2][3], "=B3*C3");
  assert.equal(shownCells(pasted.cells)[2][3], "2000");
  const { at: _at, ...cut } = clip;
  assert.equal(pasteCells(t, { r0: 2, c0: 3, r1: 2, c1: 3 }, cut).cells[2][3], "=B2*C2");
});

test("the Sum button takes the numbers above, or those before in the row", () => {
  const cells = [["Room", "Area", "Cost"], ["Kitchen", "12 m²", "100"], ["Bath", "", "250"], ["Hall", "8 m²", "50"], ["Total", "", ""]];
  assert.equal(formulaFor(cells, 4, 1, "sum"), "=SUM(B2:B4)");
  assert.equal(formulaFor(cells, 4, 2, "average"), "=AVERAGE(C2:C4)");
  assert.equal(formulaFor(cells, 4, 0, "sum"), null);
  assert.equal(formulaFor([["Jan", "3", "4", ""]], 0, 3, "max"), "=MAX(B1:C1)");
  assert.equal(formulaFor([["Area"], [""], [""]], 2, 0, "sum"), null);
  // Results of equations above count as numbers too.
  assert.equal(formulaFor([["1"], ["=A1*2"], [""]], 2, 0, "sum"), "=SUM(A1:A2)");
});
