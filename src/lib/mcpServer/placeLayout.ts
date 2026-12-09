// Pure layout for the MCP tools in placeTools.ts: calendars with notes and task cards on their days, free shapes, frames,
// stickers and connectors. Everything is laid out from (0, 0); no network, so it can be tested on its own.
import { calendarSize, cells, dayInner, inPeriod, periodStart, placeOnDay, type Cell } from "@/lib/board/calendar";
import { SHAPE_BY_ID } from "@/lib/board/shapes";
import { STICKER_BY_ID } from "@/lib/board/stickers";
import {
  makeElement, STICKY_COLORS, type BoardElement, type CalendarElement, type CardElement, type CardStatus, type ConnectorElement,
  type ConnectorSide, type ShapeElement, type StickerElement,
} from "@/lib/board/types";

type Author = { id: string; name: string };

export const NOTE_COLORS = { yellow: 0, pink: 1, blue: 2, green: 3, purple: 4, orange: 5, gray: 6 } as const;
export type NoteColor = keyof typeof NOTE_COLORS;

export type CalendarEntry = { date: string; text: string; kind?: "note" | "task"; color?: NoteColor; status?: CardStatus };
export type CalendarSpec = {
  view: "month" | "week";
  /** Any day in the month or week to show. */
  start: string;
  weekStart?: 0 | 1;
  title?: string;
  width?: number;
  entries?: CalendarEntry[];
};

/** Most entries one day can hold before they get too small to read. */
export const MAX_PER_DAY = 6;

/**
 * A calendar and its entries, calendar first: each entry is a sticky note (or a task card, due that day) tied to its day,
 * stacked in the day's box. Entries outside the shown month or week are tied to their day too: the board shows them when
 * the calendar is turned to their month or week.
 */
export function calendarElements(spec: CalendarSpec, author?: Author): BoardElement[] {
  const weekStart = spec.weekStart ?? 1;
  const base = calendarSize(spec.view);
  const width = spec.width ?? base.width;
  const height = Math.round(base.height * (width / base.width));
  const cal = makeElement("calendar", 0, 0, {
    width, height, view: spec.view, start: periodStart(spec.view, spec.start, weekStart), weekStart,
    ...(spec.title ? { title: spec.title } : {}),
  } as Partial<BoardElement>) as CalendarElement;
  const out: BoardElement[] = [cal];
  const byDay = new Map<string, CalendarEntry[]>();
  for (const e of spec.entries ?? []) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
  for (const [date, entries] of byDay) {
    // The day's box: on this calendar when it shows that day, else where it will be once turned to that month or week.
    const shown = inPeriod(cal, date) ? cal : ({ ...cal, start: periodStart(cal.view, date, weekStart) } as CalendarElement);
    const cell = cells(shown).find((c) => c.day === date && c.inMonth) as Cell;
    const inner = dayInner(cell);
    const gap = 4, n = entries.length;
    const h = Math.max(20, Math.min(64, (inner.height - gap * (n - 1)) / n));
    entries.forEach((e, i) => {
      const common = { width: inner.width, height: h, text: e.text, fontSize: 13, ...(author ? { author } : {}) };
      const el = e.kind === "task"
        ? makeElement("card", inner.x, inner.y + i * (h + gap), { ...common, status: e.status ?? "todo", due: date } as Partial<CardElement>)
        : makeElement("sticky", inner.x, inner.y + i * (h + gap), { ...common, fill: STICKY_COLORS[NOTE_COLORS[e.color ?? "yellow"]] });
      out.push({ ...el, ...placeOnDay(el, shown, cell) } as BoardElement);
    });
  }
  return out;
}

/** Shape kinds: the three basic ones (their own element types) and every extra diagram shape. */
export const BASIC_SHAPES = ["rect", "ellipse", "diamond"] as const;
export const SHAPE_KINDS = [...BASIC_SHAPES, ...SHAPE_BY_ID.keys()];

export type ShapeSpec = {
  shape: string;
  text?: string;
  x: number; y: number;
  width?: number; height?: number;
  fill?: string; stroke?: string; text_color?: string; font_size?: number;
  pattern?: "solid" | "dashed" | "dotted";
};

export function shapeElement(s: ShapeSpec, author?: Author): BoardElement {
  const basic = (BASIC_SHAPES as readonly string[]).includes(s.shape);
  const extra = {
    x: s.x, y: s.y, text: s.text ?? "",
    ...(s.width ? { width: s.width } : {}), ...(s.height ? { height: s.height } : {}),
    ...(s.fill ? { fill: s.fill } : {}), ...(s.stroke ? { stroke: s.stroke } : {}),
    ...(s.text_color ? { textColor: s.text_color } : {}), ...(s.font_size ? { fontSize: s.font_size } : {}),
    ...(s.pattern ? { pattern: s.pattern } : {}), ...(author ? { author } : {}),
  };
  if (basic) return makeElement(s.shape as "rect", s.x, s.y, extra);
  const def = SHAPE_BY_ID.get(s.shape);
  const size = def?.size && !s.width && !s.height ? { width: def.size[0], height: def.size[1] } : {};
  return makeElement("shape", s.x, s.y, { ...size, ...extra, shape: s.shape } as Partial<ShapeElement>);
}

export type StickerSpec = { sticker?: string; emoji?: string; x: number; y: number; size?: number };

export function stickerElement(s: StickerSpec): StickerElement {
  const emoji = !s.sticker;
  const size = s.size ?? (emoji ? 120 : 180);
  const h = emoji ? size : size * (228 / 224);
  const el = makeElement("sticker", s.x, s.y, { width: size, height: h, fill: "transparent", stroke: "transparent" }) as StickerElement;
  return Object.assign(el, emoji ? { emoji: s.emoji } : { sticker: s.sticker });
}

export const isSticker = (id: string) => STICKER_BY_ID.has(id);

export type ConnectorSpec = {
  label?: string;
  style?: "straight" | "curved" | "elbow";
  pattern?: "solid" | "dashed" | "dotted";
  arrow?: "end" | "start" | "both" | "none";
  color?: string;
  from_side?: ConnectorSide; to_side?: ConnectorSide;
};

/** A connector attached to two items, its free ends (used only when an item is gone) at their middles. */
export function connectorBetween(a: BoardElement, b: BoardElement, c: ConnectorSpec = {}): ConnectorElement {
  const el = makeElement("connector", 0, 0) as ConnectorElement;
  const arrow = c.arrow ?? "end";
  const mid = (e: BoardElement) => ({ x: e.x + e.width / 2, y: e.y + e.height / 2 });
  const ma = mid(a), mb = mid(b);
  return Object.assign(el, {
    x: Math.min(ma.x, mb.x), y: Math.min(ma.y, mb.y), width: 0, height: 0,
    stroke: c.color ?? "#475569", text: c.label ?? "",
    arrowEnd: arrow === "end" || arrow === "both", arrowStart: arrow === "start" || arrow === "both",
    from: { id: a.id, ...ma, ...(c.from_side ? { side: c.from_side } : {}) },
    to: { id: b.id, ...mb, ...(c.to_side ? { side: c.to_side } : {}) },
    ...(c.style && c.style !== "straight" ? { style: c.style } : {}),
    ...(c.pattern && c.pattern !== "solid" ? { pattern: c.pattern } : {}),
  });
}

/** The patches that put existing items on a calendar's day, stacked under what is already on it. */
export function onDayPatches(cal: CalendarElement, date: string, items: BoardElement[], all: BoardElement[]) {
  const shown = inPeriod(cal, date) ? cal : ({ ...cal, start: periodStart(cal.view, date, cal.weekStart ?? 1) } as CalendarElement);
  const cell = cells(shown).find((c) => c.day === date && c.inMonth);
  if (!cell) return null;
  const inner = dayInner(cell);
  const moving = new Set(items.map((e) => e.id));
  // Below the lowest item already on that day.
  let y = shown.y + inner.y;
  for (const e of all) if (!moving.has(e.id) && e.meta?.day?.cal === cal.id && e.meta.day.date === date) y = Math.max(y, e.y + e.height + 4);
  return items.map((e) => {
    const at = { ...e, x: shown.x + inner.x, y } as BoardElement;
    const patch = placeOnDay(at, shown, cell);
    y = (patch.y ?? y) + (patch.height ?? e.height) + 4;
    return { id: e.id, patch: { x: at.x, y: at.y, ...patch } as Partial<BoardElement> };
  });
}
