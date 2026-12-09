// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_OPEN_BOARDS, closeBoard, moveOpenBoard, neighbourBoard, openBoard, parseOpenBoards, renameOpenBoard, type OpenBoard,
} from "../src/lib/board/openBoards";

const tabs = (...ids: string[]): OpenBoard[] => ids.map((id, i) => ({ id, title: id.toUpperCase(), at: i }));
const ids = (l: OpenBoard[]) => l.map((b) => b.id);

test("parseOpenBoards drops junk and repeats", () => {
  assert.deepEqual(parseOpenBoards(null), []);
  assert.deepEqual(parseOpenBoards("not json"), []);
  assert.deepEqual(parseOpenBoards('{"id":"a"}'), []);
  const l = parseOpenBoards(JSON.stringify([{ id: "a", title: "A", at: 5 }, { id: "a", title: "again" }, null, { title: "no id" }, { id: "b", at: "x" }]));
  assert.deepEqual(l, [{ id: "a", title: "A", at: 5 }, { id: "b", title: "", at: 0 }]);
});

test("openBoard adds a tab at the end, or after the tab it came from", () => {
  assert.deepEqual(ids(openBoard(tabs("a", "b"), { id: "c", title: "C" }, 10)), ["a", "b", "c"]);
  assert.deepEqual(ids(openBoard(tabs("a", "b"), { id: "c", title: "C" }, 10, "a")), ["a", "c", "b"]);
  assert.deepEqual(ids(openBoard(tabs("a", "b"), { id: "c", title: "C" }, 10, "gone")), ["a", "b", "c"]);
});

test("openBoard on an open board keeps its place and updates it", () => {
  const l = openBoard(tabs("a", "b", "c"), { id: "b", title: "New name" }, 99, "c");
  assert.deepEqual(ids(l), ["a", "b", "c"]);
  assert.deepEqual(l[1], { id: "b", title: "New name", at: 99 });
  assert.equal(openBoard(tabs("a"), { id: "a", title: "" }, 1)[0].title, "A");
});

test("openBoard past the limit closes the tab used longest ago", () => {
  const full = Array.from({ length: MAX_OPEN_BOARDS }, (_, i) => ({ id: `b${i}`, title: "", at: 100 + i }));
  full[3].at = 1;
  const l = openBoard(full, { id: "new", title: "" }, 1000);
  assert.equal(l.length, MAX_OPEN_BOARDS);
  assert.ok(!l.some((b) => b.id === "b3"));
  assert.ok(l.some((b) => b.id === "new"));
});

test("closeBoard goes right, then left, then nowhere", () => {
  assert.deepEqual(closeBoard(tabs("a", "b", "c"), "b", "b"), { list: tabs("a", "c").map((t, i) => ({ ...t, at: i === 0 ? 0 : 2 })), goTo: "c" });
  assert.equal(closeBoard(tabs("a", "b", "c"), "c", "c").goTo, "b");
  assert.equal(closeBoard(tabs("a"), "a", "a").goTo, null);
  const other = closeBoard(tabs("a", "b"), "a", "b");
  assert.deepEqual(ids(other.list), ["b"]);
  assert.equal(other.goTo, undefined);
  assert.equal(closeBoard(tabs("a"), "x", "a").goTo, undefined);
});

test("renameOpenBoard, moveOpenBoard and neighbourBoard", () => {
  assert.equal(renameOpenBoard(tabs("a", "b"), "b", "Site")[1].title, "Site");
  assert.equal(renameOpenBoard(tabs("a"), "a", "")[0].title, "A");
  assert.deepEqual(ids(moveOpenBoard(tabs("a", "b", "c"), "a", 2)), ["b", "c", "a"]);
  assert.deepEqual(ids(moveOpenBoard(tabs("a", "b", "c"), "c", 0)), ["c", "a", "b"]);
  assert.deepEqual(ids(moveOpenBoard(tabs("a", "b", "c"), "c", 99)), ["a", "b", "c"]);
  assert.equal(neighbourBoard(tabs("a", "b", "c"), "c", 1), "a");
  assert.equal(neighbourBoard(tabs("a", "b", "c"), "a", -1), "c");
  assert.equal(neighbourBoard(tabs("a"), "a", 1), null);
});
