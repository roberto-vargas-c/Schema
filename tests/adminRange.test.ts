// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketFor, bucketLabel, bucketStart, bucketStarts, change, parseRange, rangeQuery } from "../src/lib/adminRange";
import { ago, niceTicks, pct, toCsv } from "../src/lib/adminFormat";

const now = new Date("2026-12-11T15:30:00Z");
const day = (s: string) => new Date(`${s}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

test("parseRange: presets end tomorrow at midnight and compare with the same length before", () => {
  const r = parseRange({}, now);
  assert.equal(r.key, "30d");
  assert.equal(iso(r.to), "2026-12-12");
  assert.equal(iso(r.from), "2026-11-12");
  assert.equal(iso(r.prevFrom), "2026-10-13");
  assert.equal(r.bucket, "day");
  assert.equal(parseRange({ range: "7d" }, now).bucket, "day");
  assert.equal(parseRange({ range: "12m" }, now).bucket, "week");
  assert.equal(iso(parseRange({ range: "12m" }, now).from), "2025-12-12");
  assert.equal(iso(parseRange({ range: "all" }, now, new Date("2023-05-02T10:00:00Z")).from), "2023-05-02");
  assert.equal(parseRange({ range: "all" }, now, new Date("2023-05-02T10:00:00Z")).bucket, "month");
});

test("parseRange: custom ranges are inclusive, clamped to today, and junk falls back", () => {
  const r = parseRange({ from: "2026-12-01", to: "2026-12-07" }, now);
  assert.equal(r.key, "custom");
  assert.equal(iso(r.from), "2026-12-01");
  assert.equal(iso(r.to), "2026-12-08");
  assert.equal(iso(r.prevFrom), "2026-11-24");
  assert.equal(iso(parseRange({ from: "2026-12-01", to: "2030-01-01" }, now).to), "2026-12-12");
  assert.equal(parseRange({ from: "2026-12-09", to: "2026-12-01" }, now).key, "30d");
  assert.equal(parseRange({ from: "2026-02-30", to: "2026-03-01" }, now).key, "30d");
  assert.equal(parseRange({ range: "'; DROP TABLE" }, now).key, "30d");
});

test("buckets match Postgres date_trunc: Monday weeks and first-of-month", () => {
  assert.equal(iso(bucketStart(day("2026-12-13"), "week")), "2026-12-07"); // a Sunday
  assert.equal(iso(bucketStart(day("2026-12-07"), "week")), "2026-12-07"); // a Monday
  assert.equal(iso(bucketStart(day("2026-12-31"), "month")), "2026-12-01");
  assert.deepEqual(bucketStarts(day("2026-11-30"), day("2026-12-03"), "day"), ["2026-11-30", "2026-12-01", "2026-12-02"]);
  assert.deepEqual(bucketStarts(day("2026-10-15"), day("2027-01-02"), "month"), ["2026-10-01", "2026-11-01", "2026-12-01", "2027-01-01"]);
  assert.equal(bucketFor(30), "day");
  assert.equal(bucketFor(180), "week");
  assert.equal(bucketFor(800), "month");
  assert.equal(bucketLabel("2026-12-07", "week"), "Week of Dec 7, 2026");
  assert.equal(bucketLabel("2026-12-01", "month"), "December 2026");
});

test("rangeQuery and change", () => {
  assert.equal(rangeQuery({ key: "30d" }), "?");
  assert.equal(rangeQuery({ key: "7d" }), "?range=7d");
  assert.equal(rangeQuery({ key: "custom", from: "2026-01-01", to: "2026-02-01" }), "?from=2026-01-01&to=2026-02-01");
  assert.equal(change(15, 10), 0.5);
  assert.equal(change(5, 0), null);
  assert.equal(pct(0.5, 15), "+50%");
  assert.equal(pct(-0.25, 3), "−25%");
  assert.equal(pct(null, 5), "new");
  assert.equal(pct(null, 0), "");
});

test("format helpers", () => {
  assert.deepEqual(niceTicks(0), [0, 1]);
  assert.deepEqual(niceTicks(9), [0, 5, 10]);
  assert.deepEqual(niceTicks(27), [0, 10, 20, 30]);
  assert.equal(ago(new Date(Date.now() - 5 * 60_000)), "5 min ago");
  assert.equal(ago(null), "never");
  assert.equal(toCsv(["a", "b"], [["x,y", 2], ['say "hi"', null], ["=cmd()", 1]]), 'a,b\n"x,y",2\n"say ""hi""",\n\'=cmd(),1');
});
