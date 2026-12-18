// Calendars on the board: a month or a week drawn as a grid of days. Notes, task cards and other items dropped on a day
// belong to that day (meta.day); they show while the calendar shows their day and are put away while it shows another
// month or week. Task cards dropped on a day take it as their due date, and cards due elsewhere on the board are listed
// on their day as small chips.

import type { BoardElement, CalendarElement, CardElement, CardStatus, GoogleSent } from "./types";

/** A date as yyyy-mm-dd (no time, no time zone). */
export type Day = string;

const pad = (n: number) => String(n).padStart(2, "0");
/** Days are counted in UTC so that daylight saving changes never skip or repeat one. */
const toUtc = (d: Day) => { const [y, m, dd] = d.split("-").map(Number); return Date.UTC(y, m - 1, dd); };
const fromUtc = (t: number): Day => { const x = new Date(t); return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`; };
export const isDay = (d: unknown): d is Day => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(toUtc(d));
export const addDays = (d: Day, n: number): Day => fromUtc(toUtc(d) + n * 86400000);
/** 0 = Sunday … 6 = Saturday. */
export const weekday = (d: Day) => new Date(toUtc(d)).getUTCDay();
/** Today on this device. */
export function today(now = new Date()): Day {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
export const monthOf = (d: Day): Day => `${d.slice(0, 7)}-01`;
export function addMonths(d: Day, n: number): Day {
  const [y, m] = d.split("-").map(Number);
  const k = y * 12 + (m - 1) + n;
  return `${Math.floor(k / 12)}-${pad((k % 12) + 1)}-01`;
}
/** The first day of the week holding `d`. */
export const weekOf = (d: Day, weekStart = 1): Day => addDays(d, -((weekday(d) - weekStart + 7) % 7));

/** The first day a calendar showing `d` starts at: the 1st of its month, or the first day of its week. */
export const periodStart = (view: CalendarElement["view"], d: Day, weekStart = 1) => (view === "week" ? weekOf(d, weekStart) : monthOf(d));

/** The calendar shown one period before (-1) or after (+1). */
export function stepPeriod(c: Pick<CalendarElement, "view" | "start" | "weekStart">, dir: number): Day {
  return c.view === "week" ? addDays(weekOf(c.start, c.weekStart ?? 1), 7 * dir) : addMonths(c.start, dir);
}

const EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const EN_WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Month and weekday names in the page's language (<html lang>) in the browser; English on the server (MCP tools). */
function names(): { months: string[]; monthsShort: string[]; weekdays: string[] } {
  const lang = (globalThis as { document?: { documentElement: { lang: string } } }).document?.documentElement.lang ?? "en";
  if (!lang || lang === "en") return { months: EN_MONTHS, monthsShort: EN_MONTHS.map((m) => m.slice(0, 3)), weekdays: EN_WEEKDAYS };
  if (!namesCache || namesCache.lang !== lang) {
    const fmt = (o: Intl.DateTimeFormatOptions) => (d: Date) => new Intl.DateTimeFormat(lang, { ...o, timeZone: "UTC" }).format(d);
    const month = fmt({ month: "long" }), monthShort = fmt({ month: "short" }), wd = fmt({ weekday: "long" });
    namesCache = {
      lang,
      months: EN_MONTHS.map((_, i) => month(new Date(Date.UTC(2026, i, 1)))),
      monthsShort: EN_MONTHS.map((_, i) => monthShort(new Date(Date.UTC(2026, i, 1))).replace(/\.$/, "")),
      // 4 January 2026 was a Sunday.
      weekdays: EN_WEEKDAYS.map((_, i) => wd(new Date(Date.UTC(2026, 0, 4 + i)))),
    };
  }
  return namesCache;
}
let namesCache: { lang: string; months: string[]; monthsShort: string[]; weekdays: string[] } | null = null;
/** Weekday names, Sunday first, in the page's language. */
export const weekdayNames = () => names().weekdays;
const dayParts = (d: Day) => d.split("-").map(Number) as [number, number, number];

/** The calendar's heading: "December 2026", or "7 – 13 Dec 2026" for a week. */
export function periodLabel(c: Pick<CalendarElement, "view" | "start" | "weekStart">): string {
  const { months: MONTHS, monthsShort: MONTHS_SHORT } = names();
  if (c.view !== "week") { const [y, m] = dayParts(c.start); return `${MONTHS[m - 1]} ${y}`; }
  const a = weekOf(c.start, c.weekStart ?? 1), b = addDays(a, 6);
  const [ya, ma, da] = dayParts(a), [yb, mb, db] = dayParts(b);
  if (ya !== yb) return `${da} ${MONTHS_SHORT[ma - 1]} ${ya} – ${db} ${MONTHS_SHORT[mb - 1]} ${yb}`;
  if (ma !== mb) return `${da} ${MONTHS_SHORT[ma - 1]} – ${db} ${MONTHS_SHORT[mb - 1]} ${yb}`;
  return `${da} – ${db} ${MONTHS_SHORT[mb - 1]} ${yb}`;
}
/** "Tue 8 Dec". */
export function shortDay(d: Day): string {
  const [, m, dd] = dayParts(d);
  const { weekdays, monthsShort } = names();
  return `${weekdays[weekday(d)].slice(0, 3)} ${dd} ${monthsShort[m - 1]}`;
}

/** The days a calendar shows, row by row (a month shows the whole weeks it touches: 4 to 6 rows). */
export function gridDays(c: Pick<CalendarElement, "view" | "start" | "weekStart">): Day[][] {
  const ws = c.weekStart ?? 1;
  if (c.view === "week") { const a = weekOf(c.start, ws); return [Array.from({ length: 7 }, (_, i) => addDays(a, i))]; }
  const first = monthOf(c.start), next = addMonths(first, 1);
  const rows: Day[][] = [];
  for (let d = weekOf(first, ws); d < next; d = addDays(d, 7)) rows.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)));
  return rows;
}

/** Is `d` one of the calendar's own days (a month's leading and trailing days from other months are not)? */
export function inPeriod(c: Pick<CalendarElement, "view" | "start" | "weekStart">, d: Day): boolean {
  if (c.view === "week") { const a = weekOf(c.start, c.weekStart ?? 1); return d >= a && d <= addDays(a, 6); }
  return d.slice(0, 7) === c.start.slice(0, 7);
}

/**
 * Heights (board units) of the title band and the weekday names row. They grow and shrink with the calendar, so its words
 * stay in proportion however large it is drawn (a very wide, short calendar goes by its height, so the days keep their room).
 */
export function bands(c: Pick<CalendarElement, "width" | "height">) {
  const head = Math.max(36, Math.min(c.width * 0.05, c.height * 0.11));
  const names = Math.max(20, Math.min(c.width * 0.024, c.height * 0.0525));
  return { head, names };
}

export type Cell = { day: Day; x: number; y: number; width: number; height: number; inMonth: boolean };

/** Every day's box, relative to the calendar's corner. */
export function cells(c: Pick<CalendarElement, "view" | "start" | "weekStart" | "width" | "height">): Cell[] {
  const rows = gridDays(c);
  const { head, names } = bands(c);
  const cw = c.width / 7, ch = (c.height - head - names) / rows.length;
  const out: Cell[] = [];
  rows.forEach((row, r) => row.forEach((day, i) => out.push({ day, x: i * cw, y: head + names + r * ch, width: cw, height: ch, inMonth: inPeriod(c, day) })));
  return out;
}

/** The day under a board point, if the point is on one of the calendar's own days. */
export function dayAt(c: CalendarElement, pt: { x: number; y: number }): Cell | null {
  if (c.rotation) return null;
  const x = pt.x - c.x, y = pt.y - c.y;
  for (const cell of cells(c)) if (cell.inMonth && x >= cell.x && x < cell.x + cell.width && y >= cell.y && y < cell.y + cell.height) return cell;
  return null;
}

/** Room at the top of each day for its number: in proportion to the day (30 on a new calendar's 200-wide days). */
export const dayNumberBand = (cell: { width: number; height: number }) => Math.max(18, Math.min(cell.height * 0.2, cell.width * 0.15));
/** The size of a day's number. */
export const dayNumberSize = (cell: { width: number; height: number }) => Math.max(11, dayNumberBand(cell) * 0.62);
/** The height of a chip (a task card due, a Google event) listed on a day; its words are 0.6 of it. */
export const dayChipHeight = (cell: { width: number; height: number }) => Math.max(14, dayNumberBand(cell) * 0.73);
/** Room inside a day for items, relative to the day's corner. */
export function dayInner(cell: Cell) {
  const p = Math.max(4, cell.width * 0.04), top = dayNumberBand(cell);
  return { x: cell.x + p, y: cell.y + top, width: cell.width - p * 2, height: cell.height - top - p };
}

/** Types that can sit on a day. */
export function canGoOnDay(el: BoardElement) {
  return !["connector", "frame", "calendar", "pen", "dimension", "area", "wall"].includes(el.type) && !el.rotation;
}

/**
 * Where an item dropped on a day goes: shrunk to fit the day if it is bigger (its words shrink with it), and kept inside it.
 * Returns the patch that puts it there and ties it to the day.
 */
export function placeOnDay(el: BoardElement, cal: CalendarElement, cell: Cell): Partial<BoardElement> {
  const inner = dayInner(cell);
  const k = Math.min(1, inner.width / el.width, inner.height / el.height);
  const w = el.width * k, h = el.height * k;
  const ox = cal.x + inner.x, oy = cal.y + inner.y;
  const x = Math.min(Math.max(el.x, ox), ox + inner.width - w);
  const y = Math.min(Math.max(el.y, oy), oy + inner.height - h);
  const patch: Partial<BoardElement> = {
    x, y,
    meta: { ...el.meta, day: { cal: cal.id, date: cell.day, dx: x - (cal.x + cell.x), dy: y - (cal.y + cell.y) } },
  };
  if (k < 1) {
    patch.width = w; patch.height = h;
    if (el.fontSize) patch.fontSize = Math.max(8, Math.round(el.fontSize * Math.max(k, 0.6)));
  }
  if (el.type === "card") (patch as Partial<CardElement>).due = cell.day;
  // Never hidden under the calendar.
  if (el.z <= cal.z) patch.z = cal.z + 1;
  return patch;
}

/** The patch that takes an item off its day (it was dragged off the calendar). */
export function offDay(el: BoardElement): Partial<BoardElement> {
  const { day: _day, ...rest } = el.meta ?? {};
  return { meta: Object.keys(rest).length ? rest : undefined };
}

const calendarsOf = (els: BoardElement[]) => new Map(els.filter((e): e is CalendarElement => e.type === "calendar").map((c) => [c.id, c]));

/** Items put away because their calendar shows another month or week. Items whose calendar was deleted stay on the board. */
export function hiddenByCalendars(els: BoardElement[]): Set<string> {
  const cals = calendarsOf(els);
  const out = new Set<string>();
  if (!cals.size) return out;
  for (const e of els) {
    const d = e.meta?.day;
    const c = d && cals.get(d.cal);
    if (c && !inPeriod(c, d.date)) out.add(e.id);
  }
  return out;
}

/** Patches that move a calendar's items to their days, for a calendar at `c` (after it moved, was resized or shows another period). */
export function layoutDays(c: CalendarElement, els: BoardElement[]): { id: string; patch: Partial<BoardElement> }[] {
  const byDay = new Map(cells(c).filter((x) => x.inMonth).map((x) => [x.day, x]));
  const out: { id: string; patch: Partial<BoardElement> }[] = [];
  for (const e of els) {
    const d = e.meta?.day;
    if (!d || d.cal !== c.id) continue;
    const cell = byDay.get(d.date);
    if (!cell) continue;
    const inner = dayInner(cell);
    const x = Math.min(Math.max(c.x + cell.x + d.dx, c.x + inner.x), c.x + inner.x + Math.max(0, inner.width - e.width));
    const y = Math.min(Math.max(c.y + cell.y + d.dy, c.y + inner.y), c.y + inner.y + Math.max(0, inner.height - e.height));
    if (Math.abs(x - e.x) > 0.01 || Math.abs(y - e.y) > 0.01) out.push({ id: e.id, patch: { x, y } });
  }
  return out;
}

export type DueChip = { id: string; text: string; status: CardStatus; done: boolean };

/** Task cards with a due date, by day, except those sitting on a calendar's day (they already show there). */
export function dueByDay(els: BoardElement[]): Map<Day, DueChip[]> {
  const out = new Map<Day, DueChip[]>();
  for (const e of els) {
    if (e.type !== "card" || e.meta?.day) continue;
    const c = e as CardElement;
    if (!c.due || !isDay(c.due)) continue;
    const list = out.get(c.due) ?? [];
    list.push({ id: c.id, text: c.text || "Untitled task", status: c.status, done: c.status === "done" });
    out.set(c.due, list);
  }
  return out;
}

/** A new calendar's size: a month is 7 × up to 6 roomy days; a week is 7 tall days. */
export function calendarSize(view: CalendarElement["view"]) {
  return view === "week" ? { width: 1400, height: 640 } : { width: 1400, height: 1060 };
}

/** What's on each of a calendar's days: items on it and task cards due, for its agenda. */
export function agenda(c: CalendarElement, els: BoardElement[]): { day: Day; items: BoardElement[]; due: DueChip[] }[] {
  const due = dueByDay(els);
  const days = cells(c).filter((x) => x.inMonth).map((x) => x.day);
  return days.map((day) => ({
    day,
    items: els.filter((e) => e.meta?.day?.cal === c.id && e.meta.day.date === day).sort((a, b) => a.y - b.y || a.x - b.x),
    due: due.get(day) ?? [],
  }));
}

/** The calendar day under an item's middle, if any (the topmost calendar). */
export function dayUnder(el: BoardElement, cals: CalendarElement[]): { cal: CalendarElement; cell: Cell } | null {
  const pt = { x: el.x + el.width / 2, y: el.y + el.height / 2 };
  for (let i = cals.length - 1; i >= 0; i--) {
    const cal = cals[i];
    if (cal.id === el.id) continue;
    const cell = dayAt(cal, pt);
    if (cell) return { cal, cell };
  }
  return null;
}

/** The patch for an item just moved to where it is now: onto a day, off its day, or nothing. */
export function dayPatch(el: BoardElement, cals: CalendarElement[]): Partial<BoardElement> | null {
  if (!canGoOnDay(el)) return null;
  const hit = dayUnder(el, cals);
  if (hit) return placeOnDay(el, hit.cal, hit.cell);
  return el.meta?.day ? offDay(el) : null;
}

/** Items being added, each tied to the calendar day it is put down on (or untied from a day it was copied from). */
export function onCalendarDays(els: BoardElement[], existing: Iterable<BoardElement>): BoardElement[] {
  const cals = [...existing, ...els].filter((e): e is CalendarElement => e.type === "calendar").sort((a, b) => a.z - b.z);
  if (!cals.length && !els.some((e) => e.meta?.day)) return els;
  return els.map((e) => {
    const patch = dayPatch(e, cals);
    return patch ? ({ ...e, ...patch } as BoardElement) : e;
  });
}

/** What an item on a day says, in one line (its event's title in Google Calendar). */
export function itemLabel(e: BoardElement): string {
  const t = (e.text ?? "").replace(/\s+/g, " ").trim();
  if (t) return t.slice(0, 300);
  const o = e as { title?: string; url?: string };
  switch (e.type) {
    case "image": return "Picture";
    case "doc": return o.title || "Document";
    case "folder": return o.title || "Folder";
    case "gen": return "AI image";
    case "embed": return o.title || o.url || "Link";
    case "sticker": return "Sticker";
    case "video": return "Video";
    case "model": return (e as { name?: string }).name || "3D model";
    case "card": return "Untitled task";
    default: return "Note";
  }
}

/** An event from the Google calendar a board calendar shows. */
export type GoogleEvent = {
  id: string; title: string; start: Day; end: Day; allDay: boolean; time?: string; link?: string; item?: string;
  /** The Google calendar it is from, and that calendar's color. */
  calendar?: string; color?: string;
};

/** Google events by day (an event over several days is on each), leaving out those added from items on this board. */
export function eventsByDay(events: GoogleEvent[] | undefined, onBoard: (id: string) => boolean): Map<Day, GoogleEvent[]> {
  const out = new Map<Day, GoogleEvent[]>();
  for (const e of events ?? []) {
    if (e.item && onBoard(e.item)) continue;
    for (let d = e.start, n = 0; d <= e.end && n < 62; d = addDays(d, 1), n++) {
      const list = out.get(d) ?? [];
      list.push(e);
      out.set(d, list);
    }
  }
  for (const list of out.values()) list.sort((a, b) => Number(b.allDay) - Number(a.allDay) || (a.time ?? "").localeCompare(b.time ?? ""));
  return out;
}

/** The first and last day a calendar's grid shows. */
export function gridRange(c: Pick<CalendarElement, "view" | "start" | "weekStart">): { from: Day; to: Day } {
  const rows = gridDays(c);
  return { from: rows[0][0], to: rows[rows.length - 1][6] };
}

/**
 * What adding a calendar's items to Google Calendar has left to do: items on its days that aren't there yet or whose day or
 * title changed, and events whose items left its days or were deleted.
 */
export function pendingGoogle(c: CalendarElement, els: BoardElement[]) {
  const sent = c.google?.sent ?? {};
  const put: { id: string; title: string; date: Day; eventId?: string }[] = [];
  const onDays = new Set<string>();
  for (const e of els) {
    const d = e.meta?.day;
    if (!d || d.cal !== c.id) continue;
    onDays.add(e.id);
    const title = itemLabel(e), was: GoogleSent | undefined = sent[e.id];
    if (!was || was.date !== d.date || was.title !== title) put.push({ id: e.id, title, date: d.date, ...(was ? { eventId: was.event } : {}) });
  }
  const remove = Object.entries(sent).filter(([id]) => !onDays.has(id)).map(([id, s]) => ({ id, eventId: s.event }));
  return { put, remove };
}
