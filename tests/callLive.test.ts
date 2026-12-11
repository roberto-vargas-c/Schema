// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { CALL_REACTIONS, REACTIONS_PER_PERSON, REACTION_MS, addReaction, callSlots, isCallReaction, raisedHands, type CallReaction } from "../src/lib/board/callLive";

test("only the reactions on offer are shown", () => {
  assert.ok(CALL_REACTIONS.every(isCallReaction));
  for (const bad of ["", "hello", "<b>", 3, null, undefined, "👍👍"]) assert.equal(isCallReaction(bad), false);
});

test("a reaction floats over whoever sent it, then goes", () => {
  let l: CallReaction[] = addReaction([], 7, "🎉", 1000);
  assert.deepEqual(l.map((r) => [r.clientId, r.emoji]), [[7, "🎉"]]);
  l = addReaction(l, 9, "👍", 1000 + REACTION_MS - 1);
  assert.equal(l.length, 2);
  l = addReaction(l, 9, "👏", 1000 + REACTION_MS);
  assert.deepEqual(l.map((r) => r.emoji), ["👍", "👏"]);
});

test("one person can't fill the screen with reactions", () => {
  let l: CallReaction[] = addReaction([], 2, "😂", 0);
  for (let i = 0; i < 30; i++) l = addReaction(l, 1, "💖", i);
  assert.equal(l.filter((r) => r.clientId === 1).length, REACTIONS_PER_PERSON);
  assert.equal(l.filter((r) => r.clientId === 2).length, 1);
  assert.equal(new Set(l.map((r) => r.key)).size, l.length);
  assert.ok(l.every((r) => r.x >= 0 && r.x <= 80));
});

test("raised hands come in the order they went up", () => {
  const p = (name: string, hand?: number) => ({ name, call: { hand } });
  assert.deepEqual(raisedHands([p("ana", 30), p("ben"), p("cleo", 10), { name: "dan", call: null }]).map((x) => x.name), ["cleo", "ana"]);
});

test("the second video slot is the shared screen", () => {
  assert.deepEqual(callSlots(["audio", "video", "video"]), { audio: 0, camera: 1, screen: 2 });
});

test("a page from before screen sharing has no screen slot", () => {
  assert.deepEqual(callSlots(["audio", "video"]), { audio: 0, camera: 1, screen: -1 });
});
