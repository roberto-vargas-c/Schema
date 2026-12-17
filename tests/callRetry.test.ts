// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { TROUBLE_MS, inTrouble, linkStep, type LinkHealth } from "../src/lib/board/callRetry";
import { chosenDevice, deviceConstraint, deviceLists } from "../src/lib/board/callDevices";

const link = (over: Partial<LinkHealth> = {}): LinkHealth => ({ caller: true, connected: false, answered: false, downSince: 0, actedAt: 0, tries: 0, ...over });

test("a connected pair is left alone", () => {
  assert.equal(linkStep(link({ connected: true }), 1e9), "wait");
  assert.equal(inTrouble(link({ connected: true }), 1e9), false);
});

test("an offer nobody answered is sent again, less often as time goes by", () => {
  assert.equal(linkStep(link(), 3_999), "wait");
  assert.deepEqual([0, 1, 2].map((tries) => linkStep(link({ tries }), 4_000)), ["offer", "offer", "offer"]);
  assert.equal(linkStep(link({ tries: 3 }), 11_999), "wait");
  assert.equal(linkStep(link({ tries: 3 }), 12_000), "offer");
  assert.equal(linkStep(link({ tries: 8 }), 29_999), "wait");
  assert.equal(linkStep(link({ tries: 20 }), 30_000), "offer");
});

test("an answered pair that doesn't connect gets new routes, and every third try starts over", () => {
  const l = (tries: number) => link({ answered: true, tries });
  assert.equal(linkStep(l(0), 11_999), "wait");
  assert.deepEqual([0, 1, 2, 3].map((t) => linkStep(l(t), 12_000)), ["restart", "restart", "reset", "restart"]);
  assert.equal(linkStep(l(4), 12_000), "wait");
  assert.equal(linkStep(l(4), 30_000), "restart");
  assert.equal(linkStep(l(5), 30_000), "reset");
});

test("the answering side only nudges the caller", () => {
  for (const answered of [false, true]) {
    assert.equal(linkStep(link({ caller: false, answered }), 9_999), "wait");
    assert.equal(linkStep(link({ caller: false, answered, tries: 7 }), 10_000), "nudge");
  }
});

test("a pair without a connection for a while is in trouble", () => {
  assert.equal(inTrouble(link({ downSince: 1_000 }), 1_000 + TROUBLE_MS - 1), false);
  assert.equal(inTrouble(link({ downSince: 1_000 }), 1_000 + TROUBLE_MS), true);
});

test("devices are listed by kind, without the browser's own default entries or repeats", () => {
  const d = (kind: string, deviceId: string, label = "") => ({ kind, deviceId, label });
  const lists = deviceLists([
    d("audioinput", "default", "Default - Built-in"), d("audioinput", "communications", "Communications"), d("audioinput", "m1", " Built-in "), d("audioinput", "m2", "Headset"), d("audioinput", "m1", "Built-in"),
    d("videoinput", "", ""), d("videoinput", "c1", "FaceTime"), d("audiooutput", "s1", "Speakers"), d("other", "x", "x"),
  ]);
  assert.deepEqual(lists, { mics: [{ id: "m1", label: "Built-in" }, { id: "m2", label: "Headset" }], cams: [{ id: "c1", label: "FaceTime" }], speakers: [{ id: "s1", label: "Speakers" }] });
});

test("the saved device is shown while it is there, else the one in use, else the system default", () => {
  const list = [{ id: "a", label: "A" }, { id: "b", label: "B" }];
  assert.equal(chosenDevice(list, "b", "a"), "b");
  assert.equal(chosenDevice(list, "gone", "a"), "a");
  assert.equal(chosenDevice(list, undefined, "gone"), "");
  assert.equal(chosenDevice([], "a"), "");
});

test("a chosen device is asked for exactly", () => {
  assert.deepEqual(deviceConstraint({ echoCancellation: true }, "m2"), { echoCancellation: true, deviceId: { exact: "m2" } });
  assert.deepEqual(deviceConstraint({ echoCancellation: true }, undefined), { echoCancellation: true });
});
