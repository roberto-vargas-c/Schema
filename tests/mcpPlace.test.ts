// Run with: npx tsx --test tests/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { calendarElements, connectorBetween, onDayPatches, shapeElement, stickerElement, SHAPE_KINDS } from "../src/lib/mcpServer/placeLayout";
import { cells, hiddenByCalendars, inPeriod, layoutDays } from "../src/lib/board/calendar";
import { dropElements, readDropAt } from "../src/lib/board/drop";
import { makeElement, type BoardElement, type CalendarElement, type CardElement, type ConnectorElement } from "../src/lib/board/types";

const inside = (e: BoardElement, c: { x: number; y: number; width: number; height: number }) =>
  e.x >= c.x - 0.01 && e.y >= c.y - 0.01 && e.x + e.width <= c.x + c.width + 0.01 && e.y + e.height <= c.y + c.height + 0.01;

test("a calendar starts at its month and puts entries on their days", () => {
  const els = calendarElements({
    view: "month", start: "2027-03-17",
    entries: [
      { date: "2027-03-04", text: "Beta starts" },
      { date: "2027-03-04", text: "Ship build", kind: "task" },
      { date: "2027-03-22", text: "Launch", color: "green" },
    ],
  });
  const cal = els[0] as CalendarElement;
  assert.equal(cal.type, "calendar");
  assert.equal(cal.start, "2027-03-01");
  assert.equal(els.length, 4);
  const byDay = new Map(cells(cal).filter((c) => c.inMonth).map((c) => [c.day, c]));
  for (const e of els.slice(1)) {
    const d = e.meta?.day;
    assert.ok(d, "tied to a day");
    assert.equal(d!.cal, cal.id);
    assert.ok(inside(e, byDay.get(d!.date)!), `${e.text} sits inside its day`);
    assert.ok(e.z > cal.z, "above the calendar");
  }
  const card = els.find((e) => e.type === "card") as CardElement;
  assert.equal(card.due, "2027-03-04");
  // Two entries on one day don't overlap.
  const [a, b] = els.slice(1, 3);
  assert.ok(a.y + a.height <= b.y || b.y + b.height <= a.y);
  // Nothing needs moving: they are already where layoutDays would put them.
  assert.deepEqual(layoutDays(cal, els), []);
});

test("entries outside the shown month are put away until the calendar shows them", () => {
  const els = calendarElements({ view: "month", start: "2027-03-01", entries: [{ date: "2027-05-10", text: "Later" }] });
  const cal = els[0] as CalendarElement;
  assert.ok(!inPeriod(cal, "2027-05-10"));
  assert.ok(hiddenByCalendars(els).has(els[1].id));
  const may = { ...cal, start: "2027-05-01" } as CalendarElement;
  const cell = cells(may).find((c) => c.day === "2027-05-10" && c.inMonth)!;
  const moved = layoutDays(may, els);
  const at = { ...els[1], ...(moved[0]?.patch ?? {}) } as BoardElement;
  assert.ok(inside(at, cell));
});

test("a week calendar with a Sunday start", () => {
  const els = calendarElements({ view: "week", start: "2027-03-17", weekStart: 0, width: 2100 });
  const cal = els[0] as CalendarElement;
  assert.equal(cal.view, "week");
  assert.equal(cal.start, "2027-03-14");
  assert.equal(cal.width, 2100);
  assert.equal(cal.height, 960);
});

test("shapes of every kind build with their colors", () => {
  for (const shape of SHAPE_KINDS) {
    const e = shapeElement({ shape, x: 10, y: 20, fill: "#123456", text: "Hi" });
    assert.equal(e.fill, "#123456");
    assert.equal(e.x, 10);
    if (["rect", "ellipse", "diamond"].includes(shape)) assert.equal(e.type, shape);
    else assert.equal((e as BoardElement & { shape: string }).shape, shape);
  }
});

test("stickers and emoji", () => {
  assert.equal(stickerElement({ sticker: "love", x: 0, y: 0 }).sticker, "love");
  const e = stickerElement({ emoji: "🎉", x: 0, y: 0 });
  assert.equal(e.emoji, "🎉");
  assert.equal(e.width, 120);
});

test("connectors attach to both items", () => {
  const a = makeElement("rect", 0, 0), b = makeElement("rect", 400, 0);
  const c = connectorBetween(a, b, { arrow: "both", label: "Yes", style: "elbow", to_side: "l" }) as ConnectorElement;
  assert.equal(c.from.id, a.id);
  assert.equal(c.to.id, b.id);
  assert.equal(c.to.side, "l");
  assert.ok(c.arrowStart && c.arrowEnd);
  assert.equal(c.text, "Yes");
  assert.equal(c.style, "elbow");
});

test("existing items go on a day, under what's already there", () => {
  const els = calendarElements({ view: "month", start: "2027-03-01", entries: [{ date: "2027-03-09", text: "Kickoff" }] });
  const cal = { ...(els[0] as CalendarElement), x: 1000, y: 500 } as CalendarElement;
  const first = { ...els[1], x: els[1].x + 1000, y: els[1].y + 500 } as BoardElement;
  const card = makeElement("card", -3000, -3000, { text: "Review" });
  const [p] = onDayPatches(cal, "2027-03-09", [card], [cal, first, card])!;
  const placed = { ...card, ...p.patch } as CardElement;
  const cell = cells(cal).find((c) => c.day === "2027-03-09" && c.inMonth)!;
  assert.ok(inside(placed, { ...cell, x: cal.x + cell.x, y: cal.y + cell.y }));
  assert.ok(placed.y >= first.y + first.height);
  assert.equal(placed.due, "2027-03-09");
  assert.equal(placed.meta?.day?.date, "2027-03-09");
});

test("a drop goes where it's asked to", () => {
  const doc = new Y.Doc();
  dropElements(doc, [makeElement("rect", 0, 0, { width: 100, height: 100 })]);
  const area = dropElements(doc, [makeElement("rect", 0, 0)], { x: -500, y: 300 });
  assert.equal(area.x, -500);
  assert.equal(area.y, 300);
  const onlyY = dropElements(doc, [makeElement("rect", 0, 0)], readDropAt({ y: 50, x: "no" }));
  assert.equal(onlyY.y, 50);
  assert.ok(onlyY.x > 0);
  assert.equal(readDropAt({}), undefined);
  assert.equal(readDropAt(null), undefined);
});
