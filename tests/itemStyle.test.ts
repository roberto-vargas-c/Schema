// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { STICKY_COLORS, makeElement, type BoardElement } from "../src/lib/board/types";
import { STICKY_COLOR_NAMES, colorName, itemColor, itemProps, styleParts } from "../src/lib/board/itemStyle";

test("every sticky note color has a name, and other colors stay as they are", () => {
  assert.equal(STICKY_COLOR_NAMES.length, STICKY_COLORS.length);
  assert.equal(colorName(STICKY_COLORS[1]), "pink");
  assert.equal(colorName(STICKY_COLORS[1].toUpperCase()), "pink");
  assert.equal(colorName("#123456"), "#123456");
  assert.equal(colorName(undefined), "");
});

test("an item is known by its color: a note's by name, a shape's fill, a text's own color", () => {
  assert.equal(itemColor(makeElement("sticky", 0, 0, { fill: STICKY_COLORS[2] })), "blue");
  assert.equal(itemColor(makeElement("rect", 0, 0, { fill: "#0f766e" })), "#0f766e");
  assert.equal(itemColor(makeElement("rect", 0, 0, { fill: "transparent" })), "");
});

test("a style says how an item looks and leaves the defaults out", () => {
  const note = makeElement("sticky", 0, 0, { fill: STICKY_COLORS[3], text: "Hi", bold: true, rotation: 14.6, opacity: 0.5, author: { id: "u", name: "Omar" }, locked: true });
  const parts = styleParts(note);
  for (const p of ["color green", "bold", "rotated 15°", "opacity 50%", "by Omar", "locked"]) assert.ok(parts.includes(p), p);
  assert.ok(!parts.some((p) => p.startsWith("italic") || p.startsWith("align")));
  const shape = makeElement("rect", 0, 0, { fill: "#0f766e", stroke: "#111827", textColor: "#ffffff", pattern: "dashed" } as Partial<BoardElement>);
  for (const p of ["fill #0f766e", "outline #111827", "text #ffffff", "dashed"]) assert.ok(styleParts(shape).includes(p), p);
});

test("every property of an item is returned, without its private owner and with long data cut short", () => {
  const el = { ...makeElement("sticky", 10, 20, { fill: STICKY_COLORS[0], text: "A note" }), privateOwner: "u1", src: `data:image/png;base64,${"A".repeat(5000)}`, points: Array.from({ length: 100 }, (_, i) => i) } as unknown as BoardElement;
  const p = itemProps(el);
  assert.equal(p.x, 10); assert.equal(p.text, "A note"); assert.equal(p.color, "yellow"); assert.equal(p.fill, STICKY_COLORS[0]);
  assert.ok(!("privateOwner" in p));
  assert.ok(String(p.src).length < 200);
  assert.equal(p.points, "(100 numbers)");
});
