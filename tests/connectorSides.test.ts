import { test } from "node:test";
import assert from "node:assert/strict";
import { connectorPath, connectorPoints } from "../src/components/board/geometry";
import type { BoardElement, ConnectorElement, ConnectorSide, ConnectorStyle } from "../src/lib/board/types";

const box = (id: string, x: number, y: number, width = 200, height = 100) =>
  ({ id, type: "shape", x, y, width, height }) as unknown as BoardElement;
const line = (style: ConnectorStyle, from?: ConnectorSide, to?: ConnectorSide) =>
  ({ id: "c", type: "connector", x: 0, y: 0, width: 0, height: 0, style, arrowEnd: true, arrowStart: false,
    from: { id: "a", side: from, x: 0, y: 0 }, to: { id: "b", side: to, x: 0, y: 0 } }) as unknown as ConnectorElement;
const map = (...els: BoardElement[]) => new Map(els.map((e) => [e.id, e]));
const ends = (p: number[]) => ({ start: [p[0], p[1]], end: [p[p.length - 2], p[p.length - 1]] });

/** Whether an elbow or straight line passes through the inside of a box. */
function through(points: number[], e: BoardElement) {
  for (let i = 0; i + 3 < points.length; i += 2) {
    for (let k = 0; k <= 200; k++) {
      const x = points[i] + ((points[i + 2] - points[i]) * k) / 200, y = points[i + 1] + ((points[i + 3] - points[i + 1]) * k) / 200;
      if (x > e.x + 1 && x < e.x + e.width - 1 && y > e.y + 1 && y < e.y + e.height - 1) return true;
    }
  }
  return false;
}

test("a line keeps the sides it was given while it reads well from them", () => {
  const a = box("a", 0, 0), b = box("b", 400, 300);
  const { points } = connectorPath(line("elbow", "r", "l"), map(a, b));
  assert.deepEqual(ends(points), { start: [206, 50], end: [394, 350] });
  // A corner the person chose on purpose stays too: out of the top, into the left side.
  const up = connectorPath(line("elbow", "t", "l"), map(a, box("b", 400, -300))).points;
  assert.deepEqual(ends(up), { start: [100, -6], end: [394, -250] });
});

test("a flow line whose node moved below its picture leaves the bottom and enters the top", () => {
  // The case from the board: right side to left side, with the node far below and a little to the left.
  const a = box("a", 0, 0, 340, 230), b = box("b", 110, 780, 400, 300);
  const { points } = connectorPath(line("elbow", "r", "l"), map(a, b));
  assert.deepEqual(ends(points), { start: [170, 236], end: [310, 774] });
  assert.equal(through(points, a) || through(points, b), false);
});

test("only the end that no longer works moves", () => {
  // The node sits below and to the right: leaving the right side still works, entering the left side would double back.
  const a = box("a", 0, 0), b = box("b", 150, 400);
  const { points } = connectorPath(line("elbow", "r", "l"), map(a, b));
  assert.deepEqual(ends(points), { start: [206, 50], end: [250, 394] });
});

test("the line returns to its own sides when the elements move back", () => {
  const c = line("elbow", "r", "l"), a = box("a", 0, 0);
  assert.deepEqual(ends(connectorPath(c, map(a, box("b", -500, 0))).points), { start: [-6, 50], end: [-294, 50] });
  assert.deepEqual(ends(connectorPath(c, map(a, box("b", 500, 0))).points), { start: [206, 50], end: [494, 50] });
  assert.equal(c.from.side, "r");
  assert.equal(c.to.side, "l");
});

test("straight and curved lines change sides too", () => {
  const a = box("a", 0, 0), b = box("b", -500, 0);
  assert.deepEqual(connectorPoints(line("straight", "r", "l"), map(a, b)), [-6, 50, -294, 50]);
  const curved = connectorPath(line("curved", "r", "l"), map(a, b));
  assert.equal(curved.bezier, true);
  assert.deepEqual(ends(curved.points), { start: [-6, 50], end: [-294, 50] });
});

test("ends without a chosen side, and elements on top of each other, are drawn as before", () => {
  const a = box("a", 0, 0), b = box("b", 400, 300);
  assert.deepEqual(connectorPath(line("elbow"), map(a, b)).points, [206, 50, 300, 50, 300, 350, 394, 350]);
  // Nothing reads well between overlapping elements, so the chosen sides stay.
  const over = connectorPath(line("elbow", "r", "l"), map(a, box("b", 50, 20))).points;
  assert.deepEqual(ends(over), { start: [206, 50], end: [44, 70] });
});
