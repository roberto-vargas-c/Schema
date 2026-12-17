// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { CONVERT, NOT_IN_CHAT, onBoard, placedAt, withoutBoardId } from "../src/lib/board/chatTools";

test("a chat tool's schema has no board_id, and keeps everything else", () => {
  const schema = {
    type: "object",
    properties: { board_id: { type: "string" }, rows: { type: "array" }, x: { type: "number" } },
    required: ["board_id", "rows"], additionalProperties: false,
  };
  const s = withoutBoardId(schema) as typeof schema;
  assert.deepEqual(Object.keys(s.properties), ["rows", "x"]);
  assert.deepEqual(s.required, ["rows"]);
  assert.equal(s.additionalProperties, false);
  // The MCP server's own schema is left as it was.
  assert.ok("board_id" in schema.properties);
});

test("a tool call always lands on the chat's board", () => {
  assert.deepEqual(onBoard({ rows: [["a"]], board_id: "someone-elses" }, "mine"), { rows: [["a"]], board_id: "mine" });
  assert.deepEqual(onBoard(null, "mine"), { board_id: "mine" });
  assert.deepEqual(onBoard(["x"], "mine"), { board_id: "mine" });
});

test("where a tool put things is read from what it says", () => {
  assert.deepEqual(placedAt("Added a table with 4 rows to “Brief” at (1240, -60): https://x/board/1"), { x: 1240, y: -60 });
  assert.equal(placedAt("Deleted 3 items from “Brief”."), null);
});

test("the chat can't leave its board, and the one-click conversions name real tools", () => {
  for (const t of ["list_boards", "search_boards", "create_board"]) assert.ok(NOT_IN_CHAT.has(t));
  assert.equal(CONVERT.table.tool, "add_table");
  assert.equal(CONVERT.notes.tool, "add_sticky_notes");
});
