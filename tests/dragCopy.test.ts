// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyItems, itemsToDragCopy } from "../src/components/board/clip";
import { makeElement, type BoardElement, type ConnectorElement } from "../src/lib/board/types";

const el = (id: string, type: "rect" | "frame" | "sticky", x: number, y: number, w = 50, h = 50, extra: Partial<BoardElement> = {}) =>
  ({ ...makeElement(type, x, y), id, x, y, width: w, height: h, z: 1, ...extra }) as BoardElement;
const line = (id: string, from?: string, to?: string) =>
  ({ ...makeElement("connector", 0, 0), id, z: 2, from: { id: from, x: 0, y: 0 }, to: { id: to, x: 10, y: 10 } }) as BoardElement;

test("an Alt-drag copies a frame with what's inside it and the lines between those", () => {
  const board = [
    el("f", "frame", 0, 0, 400, 400, { z: 0 }), el("a", "rect", 10, 10), el("b", "rect", 100, 100), el("out", "rect", 1000, 0),
    line("ab", "a", "b"), line("aout", "a", "out"),
  ];
  assert.deepEqual(itemsToDragCopy(["f"], board).map((e) => e.id).sort(), ["a", "ab", "b", "f"]);
});

test("a line to an item left behind stays with the original; a selected line goes only if its ends go", () => {
  const board = [el("a", "rect", 0, 0), el("b", "rect", 100, 0), el("c", "rect", 200, 0), line("ab", "a", "b"), line("bc", "b", "c"), line("free")];
  assert.deepEqual(itemsToDragCopy(["a", "b", "bc", "free"], board).map((e) => e.id).sort(), ["a", "ab", "b"]);
});

test("locked items stay behind, and nothing is copied when only those are dragged", () => {
  const board = [el("a", "rect", 0, 0), el("l", "rect", 100, 0, 50, 50, { locked: true })];
  assert.deepEqual(itemsToDragCopy(["a", "l"], board).map((e) => e.id), ["a"]);
  assert.deepEqual(itemsToDragCopy(["l"], board), []);
});

test("the copies land where they were dropped, with a group of their own and lines attached to the copies", () => {
  const board = [el("a", "rect", 0, 0, 50, 50, { groupId: "g1" }), el("b", "rect", 100, 0, 50, 50, { groupId: "g1" }), line("ab", "a", "b")];
  const src = itemsToDragCopy(["a", "b"], board);
  const copies = copyItems(src, 30, 40);
  const [a2, b2] = [copies[src.findIndex((e) => e.id === "a")], copies[src.findIndex((e) => e.id === "b")]];
  const l2 = copies[src.findIndex((e) => e.id === "ab")] as ConnectorElement;
  assert.equal(a2.x, 30); assert.equal(a2.y, 40); assert.equal(b2.x, 130);
  assert.ok(a2.groupId && a2.groupId !== "g1" && a2.groupId === b2.groupId);
  assert.equal(l2.from.id, a2.id); assert.equal(l2.to.id, b2.id);
  assert.ok(!copies.some((c) => ["a", "b", "ab"].includes(c.id)));
});

test("a copied line keeps the connection points its ends were attached to", () => {
  const ab = line("ab", "a", "b") as ConnectorElement;
  ab.from.side = "b"; ab.to.side = "l";
  const lone = line("lone", "a", "gone") as ConnectorElement;
  lone.to.side = "t";
  const board = [el("a", "rect", 0, 0), el("b", "rect", 100, 100), ab, lone];
  const copies = copyItems([...itemsToDragCopy(["a", "b"], board), lone], 10, 10);
  const [l2, lone2] = copies.slice(-2) as ConnectorElement[];
  assert.equal(l2.from.side, "b"); assert.equal(l2.to.side, "l");
  // An end whose item wasn't copied is left free, so it has no connection point.
  assert.equal(lone2.to.id, undefined); assert.equal(lone2.to.side, undefined);
  assert.ok(!copies.some((c) => ["a", "b", "ab"].includes(c.id)));
});
