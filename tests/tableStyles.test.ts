// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyTableStyle, cellBold, cellPaint, drawnPaint, tableLook, TABLE_LINE, TABLE_STYLES, tableDesign } from "../src/lib/board/table";
import { forDark } from "../src/lib/board/darkMode";
import { makeElement, type TableElement } from "../src/lib/board/types";
import { MESSAGES } from "../src/lib/i18n/messages";

const table = (style?: string, extra: Partial<TableElement> = {}) => ({ header: true, style, ...extra });

function contrast(a: string, b: string) {
  const lum = (c: string) => {
    const n = parseInt(c.slice(1), 16);
    const [r, g, bl] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test("there are at least ten whole looks, with unique ids and translated names", () => {
  const designs = TABLE_STYLES.filter((s) => s.group === "design");
  assert.ok(designs.length >= 10);
  assert.equal(new Set(TABLE_STYLES.map((s) => s.id)).size, TABLE_STYLES.length);
  for (const s of TABLE_STYLES) assert.ok(s.label in MESSAGES, `${s.label} has no German and Spanish wording`);
});

test("the looks tables already use keep their ids", () => {
  for (const id of ["plain", "slate", "teal", "blue", "green", "amber", "rose", "violet"]) assert.equal(tableDesign(id).id, id);
  assert.deepEqual(cellPaint(table("slate"), 0, 0), { fill: "#334155", ink: "#ffffff" });
  assert.deepEqual(cellPaint(table("slate"), 2, 0), { fill: "#f8fafc", ink: undefined });
  assert.equal(tableDesign("gone").id, "plain");
});

test("text stays readable on every cell of every look, in light and dark mode", () => {
  const paper = { light: "#ffffff", dark: "#1c232d" }, header = { light: "#f1f5f9", dark: "#262f3b" }, ink = { light: "#0f172a", dark: "#e2e8f0" };
  for (const s of TABLE_STYLES) for (const mode of ["light", "dark"] as const) for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
    const t = table(s.id), p = drawnPaint(t, r, c, mode === "dark");
    const under = p.fill ?? (r === 0 && !tableLook(t, mode === "dark").bareHeader ? header[mode] : paper[mode]);
    const k = contrast(p.ink ?? ink[mode], under);
    assert.ok(k >= 4.5, `${s.id} ${mode} cell ${r},${c}: ${p.ink ?? ink[mode]} on ${under} is ${k.toFixed(2)}`);
  }
});

test("a look sets its lines, corners and weights", () => {
  assert.deepEqual([tableLook(table("minimal"), false).grid, tableLook(table("minimal"), false).frame], ["rows", false]);
  assert.equal(tableLook(table("card"), false).radius, 12);
  assert.equal(tableLook(table("plain"), false).grid, "all");
  assert.ok(cellBold(table("first-column"), 2, 0));
  assert.ok(!cellBold(table("first-column"), 2, 1));
  assert.ok(cellBold(table("plain"), 0, 2));
  // Without a header row there is nothing to underline or set in capitals.
  const bare = tableLook({ header: false, style: "editorial" }, false);
  assert.equal(bare.rule, undefined);
  assert.equal(bare.caps, false);
});

test("picking a look keeps the cells and the colors given to rows, columns and cells", () => {
  const t = makeElement("table", 0, 0, { cells: [["A", "B"], ["1", "2"]], colors: { header: { fill: "#be123c" }, rows: { 1: { fill: "#fef3c7" } } } } as Partial<TableElement>) as TableElement;
  const patch = applyTableStyle(t, "midnight");
  assert.deepEqual(Object.keys(patch).sort(), ["colors", "stroke", "style"]);
  assert.equal(patch.style, "midnight");
  assert.equal(patch.stroke, tableDesign("midnight").line);
  assert.deepEqual(patch.colors, { rows: { 1: { fill: "#fef3c7" } } });
  const next = { ...t, ...patch } as TableElement;
  assert.deepEqual(next.cells, [["A", "B"], ["1", "2"]]);
  // The row colored by hand keeps dark text, not the look's light one.
  assert.deepEqual(cellPaint(next, 1, 0), { fill: "#fef3c7", ink: undefined });
  assert.deepEqual(applyTableStyle(next, "plain"), { style: undefined, stroke: TABLE_LINE, colors: { rows: { 1: { fill: "#fef3c7" } } } });
});

test("a dark look keeps its lines in dark mode, others follow the board", () => {
  const dark = makeElement("table", 0, 0, { style: "midnight", stroke: "#27344d" } as Partial<TableElement>);
  assert.equal(forDark(dark).stroke, "#27344d");
  const light = makeElement("table", 0, 0, { style: "minimal", stroke: "#e2e8f0" } as Partial<TableElement>);
  assert.notEqual(forDark(light).stroke, "#e2e8f0");
});
