// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { OPEN_CALL, callCircle, callMembers, joinableCalls, peopleOnBoard, waitingFor, type CallPeer } from "../src/lib/board/callGroup";

let next = 1;
const peer = (userId: string, call?: { id?: string; to?: string[] } | null): CallPeer => ({ clientId: next++, userId, call });
const users = (l: CallPeer[]) => l.map((p) => p.userId).sort();

test("a call between chosen people rings only them", () => {
  const ana = peer("ana", { id: "c1", to: ["ben"] });
  const calls = (me: string) => joinableCalls(me, [ana, peer("ben"), peer("cleo")].filter((p) => p.userId !== me));
  assert.deepEqual(calls("ben").map((c) => [c.id, c.rings, users(c.members), c.to]), [["c1", true, ["ana"], ["ana"]]]);
  assert.deepEqual(calls("cleo"), []);
});

test("the open call is there for everyone, and rings the people named", () => {
  const ana = peer("ana", { id: OPEN_CALL, to: ["ben"] });
  assert.equal(joinableCalls("ben", [ana])[0].rings, true);
  const forCleo = joinableCalls("cleo", [ana]);
  assert.deepEqual([forCleo[0].id, forCleo[0].rings, users(forCleo[0].members)], [OPEN_CALL, false, ["ana"]]);
  // Presence from before calls had ids.
  assert.equal(joinableCalls("cleo", [peer("ana", {})])[0].id, OPEN_CALL);
});

test("someone added during the call joins everyone in it", () => {
  const ana = peer("ana", { id: "c1", to: ["ben", "cleo"] });
  const ben = peer("ben", { id: "c1", to: ["ana"] });
  const [c] = joinableCalls("cleo", [ana, ben]);
  assert.deepEqual(users(c.members), ["ana", "ben"]);
  assert.deepEqual(c.to.sort(), ["ana", "ben"]);
  // Ben, who only named Ana, takes Cleo in because Ana called her.
  const cleo = peer("cleo", { id: "c1", to: c.to });
  assert.deepEqual(users(callMembers("c1", "ben", ["ana"], [ana, cleo])), ["ana", "cleo"]);
});

test("someone nobody called isn't part of the call, whatever their presence says", () => {
  const ana = peer("ana", { id: "c1", to: ["ben"] });
  const eve = peer("eve", { id: "c1", to: ["ana", "ben"] });
  assert.deepEqual(users(callMembers("c1", "ben", ["ana"], [ana, eve])), ["ana"]);
  assert.equal(callCircle("ben", ["ana"], [ana, eve]).has("eve"), false);
  // In the open call everyone is.
  assert.equal(callMembers(OPEN_CALL, "ben", [], [peer("ana", { id: OPEN_CALL }), peer("eve", {})]).length, 2);
});

test("a call picked up in another tab doesn't ring again", () => {
  const ana = peer("ana", { id: "c1", to: ["ben"] });
  const benOtherTab = peer("ben", { id: "c1", to: ["ana"] });
  assert.equal(joinableCalls("ben", [ana, benOtherTab])[0].rings, false);
});

test("separate calls on one board stay apart", () => {
  const ana = peer("ana", { id: "c1", to: ["ben"] });
  const cleo = peer("cleo", { id: "c2", to: ["dan"] });
  assert.deepEqual(joinableCalls("ben", [ana, cleo]).map((c) => c.id), ["c1"]);
  assert.deepEqual(users(callMembers("c2", "dan", ["cleo"], [ana, cleo])), ["cleo"]);
});

test("waitingFor lists the people called who haven't joined", () => {
  const ben = peer("ben", { id: "c1", to: ["ana", "dan"] });
  assert.deepEqual([...waitingFor("ana", "c1", ["ben", "cleo"], [ben, peer("cleo"), peer("dan")])].sort(), ["cleo", "dan"]);
  assert.deepEqual([...waitingFor("ana", OPEN_CALL, ["ben"], [peer("ben"), peer("cleo", { id: OPEN_CALL, to: ["dan"] })])].sort(), ["ben", "dan"]);
});

test("peopleOnBoard lists each person once, without me or apps", () => {
  const list = peopleOnBoard("me", [peer("ana"), peer("ana"), peer("me"), peer("agent:Claude"), peer("guest:abc"), { clientId: 99 }]);
  assert.deepEqual(users(list), ["ana", "guest:abc"]);
});
