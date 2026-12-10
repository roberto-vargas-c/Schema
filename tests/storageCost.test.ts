import { test } from "node:test";
import assert from "node:assert/strict";
import { costOf, dbBytesOf, monthlyUsd, summarizeStorage, usd, type PersonStorage } from "../src/lib/storageCost";

const GB = 1024 ** 3, MB = 1024 ** 2;
const person = (name: string, p: Partial<PersonStorage> = {}): PersonStorage => ({
  id: name, name, email: `${name}@example.test`, boards: 0, files: 0, boardBytes: 0, versionBytes: 0, dbFileBytes: 0, otherBytes: 0, r2Bytes: 0, ...p,
});

test("a GB costs its list price in each store", () => {
  assert.equal(monthlyUsd(GB, 0), 0.35);
  assert.equal(monthlyUsd(0, GB), 0.0185);
});

test("a person's Postgres bytes are their boards, history, files kept there and the rest", () => {
  const p = person("ana", { boardBytes: 1, versionBytes: 2, dbFileBytes: 3, otherBytes: 4, r2Bytes: 100 });
  assert.equal(dbBytesOf(p), 10);
  assert.equal(costOf(p), monthlyUsd(10, 100));
});

test("the summary gives totals, the average and middle person, and the costliest first", () => {
  const s = summarizeStorage([
    person("light", { boardBytes: 1 * MB }),
    person("heavy", { versionBytes: 2 * GB, r2Bytes: GB }),
    person("empty"),
  ]);
  assert.equal(s.people, 3);
  assert.equal(s.db, 2 * GB + MB);
  assert.equal(s.r2, GB);
  assert.equal(s.parts.versions, 2 * GB);
  assert.ok(Math.abs(s.avgUsd - s.usd / 3) < 1e-12);
  assert.equal(s.medianUsd, monthlyUsd(MB, 0));
  assert.deepEqual(s.top.map((p) => p.name), ["heavy", "light"]);
});

test("nobody yet: zeros, not NaN", () => {
  const s = summarizeStorage([]);
  assert.deepEqual([s.usd, s.avgUsd, s.medianUsd, s.avgDb, s.top.length], [0, 0, 0, 0, 0]);
});

test("small amounts stay readable", () => {
  assert.equal(usd(0), "$0");
  assert.equal(usd(0.0001), "under 0.1¢");
  assert.equal(usd(0.004), "0.4¢");
  assert.equal(usd(0.07), "7.0¢");
  assert.equal(usd(0.42), "42¢");
  assert.equal(usd(3.456), "$3.46");
});
