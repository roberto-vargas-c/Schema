import { test } from "node:test";
import assert from "node:assert/strict";
import { bands, calendarSize, cells, dayChipHeight, dayNumberBand, dayNumberSize } from "../src/lib/board/calendar";

const month = (k: number) => {
  const s = calendarSize("month");
  return { view: "month" as const, start: "2027-04-01", weekStart: 1 as const, width: s.width * k, height: s.height * k };
};
const sizes = (k: number) => {
  const c = month(k), cell = cells(c)[0], b = bands(c);
  return { head: b.head, names: b.names, band: dayNumberBand(cell), num: dayNumberSize(cell), chip: dayChipHeight(cell) };
};
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≈ ${b}`);

test("a new calendar keeps the sizes it always had", () => {
  const s = sizes(1);
  near(s.head, 70); near(s.names, 33.6); near(s.band, 30); near(s.num, 18.6); near(s.chip, 21.9);
});

test("a calendar drawn larger has words larger by as much", () => {
  const a = sizes(1);
  for (const k of [2, 4, 7.5]) {
    const b = sizes(k);
    for (const key of Object.keys(a) as (keyof typeof a)[]) near(b[key], a[key] * k);
  }
});

test("a small calendar's words stay readable", () => {
  const s = sizes(0.2);
  assert.ok(s.head >= 36 && s.names >= 20 && s.band >= 18 && s.num >= 11 && s.chip >= 14);
});

test("a very wide, short calendar leaves room for its days", () => {
  const c = { view: "week" as const, start: "2027-04-05", weekStart: 1 as const, width: 6000, height: 640 };
  const { head, names } = bands(c);
  assert.ok(head + names < c.height * 0.2);
  assert.ok(cells(c)[0].height > c.height * 0.8);
});
