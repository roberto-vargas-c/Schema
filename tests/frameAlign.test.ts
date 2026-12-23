// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { withFrameContents } from "../src/components/board/arrange";
import { snapMove } from "../src/components/board/snap";
import { makeElement, type BoardElement } from "../src/lib/board/types";

const el = (id: string, type: "rect" | "frame" | "connector", x: number, y: number, w = 50, h = 50) =>
  ({ ...makeElement(type, x, y), id, x, y, width: w, height: h, z: 1 }) as BoardElement;
const moves = (ps: { id: string; patch: Partial<BoardElement> }[]) => Object.fromEntries(ps.map((p) => [p.id, [p.patch.x, p.patch.y]]));

test("an aligned frame takes along what lies inside it, and nothing else", () => {
  const board = [el("f", "frame", 0, 0, 400, 300), el("in", "rect", 20, 30), el("half", "rect", 380, 30), el("out", "rect", 900, 0), el("line", "connector", 10, 10, 20, 20)];
  assert.deepEqual(moves(withFrameContents([{ id: "f", patch: { x: 100 } }, { id: "out", patch: { x: 100 } }], board)),
    { f: [100, undefined], out: [100, undefined], in: [120, 30] });
});

test("an item inside the frame that was aligned itself keeps its own move", () => {
  const board = [el("f", "frame", 0, 0, 400, 300), el("in", "rect", 20, 30), el("other", "rect", 40, 100)];
  assert.deepEqual(moves(withFrameContents([{ id: "f", patch: { y: 50 } }, { id: "in", patch: { y: 50 } }], board)),
    { f: [undefined, 50], in: [undefined, 50], other: [40, 150] });
});

test("a frame that stays where it is moves nothing, and a frame inside a frame is left alone as when dragged", () => {
  const board = [el("f", "frame", 0, 0, 400, 300), el("inner", "frame", 10, 10, 100, 100), el("in", "rect", 20, 30)];
  assert.deepEqual(withFrameContents([{ id: "f", patch: { x: 0 } }], board).map((p) => p.id), ["f"]);
  assert.deepEqual(withFrameContents([{ id: "f", patch: { x: 10 } }], board).map((p) => p.id), ["f", "in"]);
});

test("a moved box snaps to the edges and centers of the others, with a guide through them", () => {
  const others = [{ x: 0, y: 0, width: 100, height: 100 }];
  const s = snapMove({ x: 300, y: 4, width: 200, height: 60 }, others, 6);
  assert.deepEqual([s.dx, s.dy], [0, -4]);
  assert.deepEqual(s.guides, [[-12, 0, 512, 0]]);
  assert.deepEqual(snapMove({ x: 300, y: 40, width: 200, height: 60 }, [], 6), { dx: 0, dy: 0, guides: [] });
});
