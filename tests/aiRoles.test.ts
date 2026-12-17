// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { AI_ROLES, DEFAULT_ROLE, ROLE_IDS, aiRole, withRole } from "../src/lib/board/aiRoles";
import { MESSAGES } from "../src/lib/i18n/messages";

test("every role id has one role, and the general assistant comes first", () => {
  assert.deepEqual(AI_ROLES.map((r) => r.id), [...ROLE_IDS]);
  assert.equal(AI_ROLES[0].id, DEFAULT_ROLE);
  assert.ok(ROLE_IDS.includes("designer"));
});

test("what the picker shows for a role has German and Spanish wording", () => {
  const missing = AI_ROLES.flatMap((r) => [r.name, r.tagline, ...r.examples]).filter((m) => !(m in MESSAGES));
  assert.deepEqual(missing, []);
});

test("the general assistant chats with the base instructions; every other role adds its own", () => {
  assert.equal(withRole("BASE", "assistant"), "BASE");
  assert.equal(withRole("BASE", undefined), "BASE");
  for (const r of AI_ROLES.filter((x) => x.id !== DEFAULT_ROLE)) {
    const s = withRole("BASE", r.id);
    assert.ok(s.startsWith("BASE\n\nYour role in this chat is "), r.id);
    assert.ok(r.prompt.length > 400, r.id);
  }
});

test("a role nobody knows is the general assistant", () => {
  assert.equal(aiRole("pirate").id, DEFAULT_ROLE);
  assert.equal(aiRole(null).id, DEFAULT_ROLE);
  assert.equal(withRole("BASE", "pirate"), "BASE");
});

test("role instructions only name tools the chat has", async () => {
  const known = new Set(["read_board", "add_sticky_notes", "add_text", "add_flowchart", "add_mind_map", "add_table", "add_task_cards", "add_link", "add_image",
    "add_calendar", "add_frames", "add_shapes", "add_stickers", "add_connectors", "put_on_calendar", "move_items", "update_items", "delete_items", "list_comments", "add_comment"]);
  for (const r of AI_ROLES) for (const m of r.prompt.matchAll(/\b[a-z]+(?:_[a-z]+)+\b/g)) if (m[0] !== "board_items") assert.ok(known.has(m[0]), `${r.id}: ${m[0]}`);
});
