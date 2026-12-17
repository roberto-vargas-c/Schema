// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { AI_ROLES, DEFAULT_ROLE, ROLE_IDS, aiRole, withRole } from "../src/lib/board/aiRoles";
import { MESSAGES } from "../src/lib/i18n/messages";
import { STEP_LABELS, readChatStream, stepLabel } from "../src/lib/board/chatTools";

test("every role id has one role, and the general assistant comes first", () => {
  assert.deepEqual(AI_ROLES.map((r) => r.id), [...ROLE_IDS]);
  assert.equal(AI_ROLES[0].id, DEFAULT_ROLE);
  assert.ok(ROLE_IDS.includes("designer"));
  assert.ok(ROLE_IDS.includes("researcher"));
});

test("what the picker shows for a role has German and Spanish wording", () => {
  const missing = AI_ROLES.flatMap((r) => [r.name, r.blurb, r.tagline, ...r.examples]).filter((m) => !(m in MESSAGES));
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
  const known = new Set(["read_board", "get_items", "add_sticky_notes", "add_text", "add_flowchart", "add_mind_map", "add_table", "add_task_cards", "add_link", "add_image",
    "add_calendar", "add_frames", "add_shapes", "add_stickers", "add_connectors", "put_on_calendar", "move_items", "update_items", "delete_items", "list_comments", "add_comment"]);
  for (const r of AI_ROLES) for (const m of r.prompt.matchAll(/\b[a-z]+(?:_[a-z]+)+\b/g)) if (m[0] !== "board_items" && m[0] !== "board_layout") assert.ok(known.has(m[0]), `${r.id}: ${m[0]}`);
});

test("every step the chat can show has German and Spanish wording", () => {
  const missing = [...Object.values(STEP_LABELS), stepLabel("a_tool_added_later")].filter((m) => !(m in MESSAGES));
  assert.deepEqual(missing, []);
  assert.equal(stepLabel("add_shapes"), "Drawing shapes…");
  assert.equal(stepLabel("constructor"), "Working on the board…");
});

const streamOf = (...chunks: string[]) => new ReadableStream<Uint8Array>({
  start(c) { for (const x of chunks) c.enqueue(new TextEncoder().encode(x)); c.close(); },
});

test("the reply stream gives its steps in order, then the reply, however it is cut into chunks", async () => {
  const steps: string[] = [];
  const done = { reply: "Fertig – größer", sources: [], actions: ["Add shapes"], placed: { x: 10, y: 20 } };
  const whole = `{"step":"read_board"}\n{"ping":1}\n{"step":"add_shapes"}\n${JSON.stringify({ done })}\n`;
  const cut = [whole.slice(0, 9), whole.slice(9, 40), whole.slice(40)];
  assert.deepEqual(await readChatStream(streamOf(...cut), (t) => steps.push(t)), done);
  assert.deepEqual(steps, ["read_board", "add_shapes"]);
});

test("an error in the reply stream is thrown, and a stream that just ends gives nothing", async () => {
  await assert.rejects(readChatStream(streamOf('{"step":"read_board"}\n{"error":"The AI service is busy. Try again in a minute."}\n'), () => {}), /busy/);
  assert.equal(await readChatStream(streamOf('{"step":"read_board"}\n'), () => {}), null);
});
