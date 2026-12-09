import "server-only";
import { z } from "zod";
import { dropOnBoard, changeOnBoard } from "@/lib/boardDrop";
import { audit } from "@/lib/audit";
import { isDay } from "@/lib/board/calendar";
import { STICKER_PACKS } from "@/lib/board/stickers";
import { makeElement, type BoardElement, type CalendarElement } from "@/lib/board/types";
import {
  calendarElements, connectorBetween, isSticker, MAX_PER_DAY, NOTE_COLORS, onDayPatches, shapeElement, SHAPE_KINDS, stickerElement,
} from "./placeLayout";
import { editable } from "./editTools";
import { At, atOf, atProps, boardFor, boardUrl, parse, ToolError, where, type Caller, type Tool } from "./tools";

// Tools for the board items the first ones couldn't make: calendars (with notes and task cards on their days), empty frames
// for sections or slides, free shapes in any color (bars, bands, diagrams of your own), stickers, and connectors between
// items already on a board. Like the others they act as the person who connected the assistant, only on boards they can
// edit, and add through the board's live room.

const id = z.string().min(1).max(64);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "use #rrggbb");
const fillHex = z.string().regex(/^(#[0-9a-fA-F]{6}|transparent)$/, "use #rrggbb or transparent");
const day = z.string().refine(isDay, "use YYYY-MM-DD");
const size = z.number().finite().min(10).max(20000);
const pos = z.number().finite().min(-20000).max(20000);
const PAD = 60, HEAD = 60;

const ConnectorStyle = {
  label: z.string().trim().max(120).optional(),
  style: z.enum(["straight", "curved", "elbow"]).optional(),
  pattern: z.enum(["solid", "dashed", "dotted"]).optional(),
  arrow: z.enum(["end", "start", "both", "none"]).optional(),
  color: hex.optional(),
  from_side: z.enum(["l", "r", "t", "b"]).optional(),
  to_side: z.enum(["l", "r", "t", "b"]).optional(),
};

const CalendarArgs = z.object({
  board_id: id, ...At,
  view: z.enum(["month", "week"]).optional(),
  date: day.optional(),
  week_starts: z.enum(["monday", "sunday"]).optional(),
  title: z.string().trim().max(120).optional(),
  width: z.number().finite().min(600).max(6000).optional(),
  entries: z.array(z.object({
    date: day,
    text: z.string().trim().min(1).max(300),
    kind: z.enum(["note", "task"]).optional(),
    color: z.enum(Object.keys(NOTE_COLORS) as [keyof typeof NOTE_COLORS, ...(keyof typeof NOTE_COLORS)[]]).optional(),
    status: z.enum(["todo", "doing", "done", "blocked"]).optional(),
  })).max(150).optional(),
});
const FrameArgs = z.object({
  board_id: id, ...At,
  frames: z.array(z.object({
    title: z.string().trim().max(200),
    width: size.optional(), height: size.optional(),
    fill: fillHex.optional(),
    x: pos.optional(), y: pos.optional(),
  })).min(1).max(40),
});
const ShapeArgs = z.object({
  board_id: id, ...At,
  title: z.string().trim().max(120).optional(),
  shapes: z.array(z.object({
    key: z.string().trim().max(40).optional(),
    shape: z.string().refine((s) => SHAPE_KINDS.includes(s), "not a known shape"),
    text: z.string().max(2000).optional(),
    x: pos, y: pos,
    width: size.optional(), height: size.optional(),
    fill: fillHex.optional(), stroke: fillHex.optional(), text_color: hex.optional(),
    font_size: z.number().finite().min(6).max(400).optional(),
    pattern: z.enum(["solid", "dashed", "dotted"]).optional(),
  })).min(1).max(120),
  connectors: z.array(z.object({ from: z.string().trim().min(1).max(40), to: z.string().trim().min(1).max(40), ...ConnectorStyle })).max(200).optional(),
});
const StickerArgs = z.object({
  board_id: id, ...At,
  stickers: z.array(z.object({
    sticker: z.string().max(40).optional(), emoji: z.string().min(1).max(16).optional(),
    x: pos.optional(), y: pos.optional(), size: z.number().finite().min(20).max(2000).optional(),
  })).min(1).max(40),
});
const ConnectArgs = z.object({
  board_id: id,
  connectors: z.array(z.object({ from: id, to: id, ...ConnectorStyle })).min(1).max(100),
});
const OnDayArgs = z.object({
  board_id: id,
  calendar_id: id,
  items: z.array(z.object({ item_id: id, date: day })).min(1).max(100),
});

const str = (description: string) => ({ type: "string", description });
const boardIdProp = { board_id: str("From list_boards or search_boards") };
const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const colorEnum = { type: "string", enum: Object.keys(NOTE_COLORS) };
const connectorStyleProps = {
  label: str("Text on the line"),
  style: { type: "string", enum: ["straight", "curved", "elbow"], description: "straight when left out" },
  pattern: { type: "string", enum: ["solid", "dashed", "dotted"], description: "solid when left out" },
  arrow: { type: "string", enum: ["end", "start", "both", "none"], description: "An arrowhead at the end (to) when left out" },
  color: str("Line color, #rrggbb"),
  from_side: { type: "string", enum: ["l", "r", "t", "b"], description: "Attach to the middle of this side of the first item (left, right, top, bottom); the side facing the other item when left out" },
  to_side: { type: "string", enum: ["l", "r", "t", "b"], description: "The same for the second item" },
};
const author = (c: Caller) => ({ id: c.user.id, name: c.user.name });
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

async function put(caller: Caller, boardId: string, els: BoardElement[], at: { x?: number; y?: number } | undefined, details: Record<string, unknown>) {
  const board = await boardFor(caller, boardId, true);
  const area = await dropOnBoard(board.id, els, caller.client, at);
  await audit(board.workspaceId, caller.user, "board.items_added", { type: "board", id: board.id, name: board.title }, { via: caller.client, ...details });
  return { board, area };
}

/** Elements moved so their top-left corner is at (0, 0). */
function fromOrigin(els: BoardElement[]) {
  const solid = els.filter((e) => e.type !== "connector");
  const mx = Math.min(...solid.map((e) => e.x)), my = Math.min(...solid.map((e) => e.y));
  if (!mx && !my) return els;
  return els.map((e) => {
    const m = { ...e, x: e.x - mx, y: e.y - my } as BoardElement & { from?: { x: number; y: number }; to?: { x: number; y: number } };
    if (m.from) m.from = { ...m.from, x: m.from.x - mx, y: m.from.y - my };
    if (m.to) m.to = { ...m.to, x: m.to.x - mx, y: m.to.y - my };
    return m as BoardElement;
  });
}

export const PLACE_TOOLS: Tool[] = [
  {
    name: "add_calendar",
    title: "Add a calendar",
    description: "Adds a calendar to a board: a month or a week, with optional entries (sticky notes, or task cards due that day) put on their days. Entries outside the shown month or week belong to their day too and appear when the calendar is turned to it (update_items with calendar_date). Task cards anywhere on the board also show on their due day. Returns the calendar's id.",
    inputSchema: {
      type: "object",
      properties: {
        ...boardIdProp, ...atProps,
        view: { type: "string", enum: ["month", "week"], description: "month when left out" },
        date: str("A day in the month or week to show, YYYY-MM-DD; this month when left out"),
        week_starts: { type: "string", enum: ["monday", "sunday"], description: "monday when left out" },
        title: str("The calendar's name, e.g. Launch plan"),
        width: { type: "number", description: "Width in board units, 600 to 6000 (the height follows); 1400 when left out" },
        entries: {
          type: "array", maxItems: 150,
          items: {
            type: "object", required: ["date", "text"], additionalProperties: false,
            properties: {
              date: str("YYYY-MM-DD"), text: str("A few words"),
              kind: { type: "string", enum: ["note", "task"], description: "note (a sticky note) when left out; task makes a task card due that day" },
              color: { ...colorEnum, description: "Notes only; yellow when left out" },
              status: { type: "string", enum: ["todo", "doing", "done", "blocked"], description: "Tasks only; todo when left out" },
            },
          },
        },
      },
      required: ["board_id"], additionalProperties: false,
    },
    annotations: write,
    run: async (caller, args) => {
      const a = parse(CalendarArgs, args);
      const view = a.view ?? "month";
      const date = a.date ?? a.entries?.map((e) => e.date).sort()[0] ?? new Date().toISOString().slice(0, 10);
      const perDay = new Map<string, number>();
      for (const e of a.entries ?? []) perDay.set(e.date, (perDay.get(e.date) ?? 0) + 1);
      const full = [...perDay].find(([, n]) => n > MAX_PER_DAY);
      if (full) throw new ToolError(`${full[0]} has ${full[1]} entries; a day holds up to ${MAX_PER_DAY}. Merge some, or use a week view and a wider calendar.`);
      const els = calendarElements({ view, start: date, weekStart: a.week_starts === "sunday" ? 0 : 1, title: a.title, width: a.width, entries: a.entries }, author(caller));
      const cal = els[0] as CalendarElement;
      const { board, area } = await put(caller, a.board_id, els, atOf(a), { calendar: 1, entries: els.length - 1 });
      const n = els.length - 1;
      return `Added a ${view === "week" ? "week" : "month"} calendar [${cal.id}] starting ${cal.start}${n ? ` with ${n === 1 ? "1 entry" : `${n} entries`}` : ""} to “${board.title}”${where(area)}: ${boardUrl(board.id)}`;
    },
  },
  {
    name: "add_frames",
    title: "Add frames",
    description: "Adds empty frames to a board: named areas for sections, or slides (presentation mode shows each frame as a slide, in rows from top left). Give each frame x and y relative to the first one's corner, or leave them out to stack the frames top to bottom. Returns their ids; put things in them with x and y on the other add tools, or with move_items.",
    inputSchema: {
      type: "object",
      properties: {
        ...boardIdProp, ...atProps,
        frames: {
          type: "array", minItems: 1, maxItems: 40,
          items: {
            type: "object", required: ["title"], additionalProperties: false,
            properties: {
              title: str("The frame's name"),
              width: { type: "number", description: "1600 when left out (with height 900: a 16:9 slide)" },
              height: { type: "number", description: "900 when left out" },
              fill: str("Background color, #rrggbb or transparent; white when left out"),
              x: { type: "number", description: "Left edge, relative to the group's corner" },
              y: { type: "number", description: "Top edge, relative to the group's corner" },
            },
          },
        },
      },
      required: ["board_id", "frames"], additionalProperties: false,
    },
    annotations: write,
    run: async (caller, args) => {
      const a = parse(FrameArgs, args);
      let nextY = 0;
      const els = a.frames.map((f) => {
        const w = f.width ?? 1600, h = f.height ?? 900;
        const y = f.y ?? nextY;
        nextY = Math.max(nextY, y + h + 200);
        return makeElement("frame", f.x ?? 0, y, { width: w, height: h, text: f.title, z: 0, ...(f.fill ? { fill: f.fill } : {}) });
      });
      const { board, area } = await put(caller, a.board_id, fromOrigin(els), atOf(a), { frames: els.length });
      return `Added ${plural(els.length, "frame")} to “${board.title}”${where(area)}: ${els.map((f) => `“${f.text}” [${f.id}]`).join(", ")}. ${boardUrl(board.id)}`;
    },
  },
  {
    name: "add_shapes",
    title: "Add shapes",
    description: `Draws shapes where you say, in the colors you pick, with optional connectors between them: for diagrams of your own, timelines and Gantt bars, bands and zones, org charts, maps of ideas. Positions are relative to the group's corner; x and y on the tool place the group on the board. Shapes: rect, ellipse, diamond and ${SHAPE_KINDS.length - 3} more (${SHAPE_KINDS.slice(3).join(", ")}). Give a shape a key to connect it. Returns each key's item id.`,
    inputSchema: {
      type: "object",
      properties: {
        ...boardIdProp, ...atProps,
        title: str("Name of a frame put around the shapes (optional)"),
        shapes: {
          type: "array", minItems: 1, maxItems: 120,
          items: {
            type: "object", required: ["shape", "x", "y"], additionalProperties: false,
            properties: {
              key: str("A short name, used by connectors"),
              shape: { type: "string", enum: SHAPE_KINDS },
              text: str("Text inside the shape"),
              x: { type: "number" }, y: { type: "number" },
              width: { type: "number", description: "180 for rect, ellipse and diamond when left out; 160 for others" },
              height: { type: "number", description: "120 when left out" },
              fill: str("#rrggbb or transparent; white when left out"),
              stroke: str("Outline color, #rrggbb or transparent; near-black when left out"),
              text_color: str("#rrggbb; dark or white to suit the fill when left out"),
              font_size: { type: "number", description: "16 when left out" },
              pattern: { type: "string", enum: ["solid", "dashed", "dotted"], description: "The outline's pattern" },
            },
          },
        },
        connectors: {
          type: "array", maxItems: 200,
          items: {
            type: "object", required: ["from", "to"], additionalProperties: false,
            properties: { from: str("A shape's key"), to: str("A shape's key"), ...connectorStyleProps },
          },
        },
      },
      required: ["board_id", "shapes"], additionalProperties: false,
    },
    annotations: write,
    run: async (caller, args) => {
      const a = parse(ShapeArgs, args);
      const keys = new Map<string, BoardElement>();
      const shapes = a.shapes.map((s) => {
        const el = shapeElement(s, author(caller));
        if (s.key) {
          if (keys.has(s.key)) throw new ToolError(`Two shapes have the key “${s.key}”.`);
          keys.set(s.key, el);
        }
        return el;
      });
      const lines = (a.connectors ?? []).map((c) => {
        const from = keys.get(c.from), to = keys.get(c.to);
        if (!from || !to) throw new ToolError(`The connector ${c.from} → ${c.to} names a key no shape has.`);
        if (from === to) throw new ToolError(`The connector ${c.from} → ${c.to} goes from a shape to itself.`);
        return connectorBetween(from, to, c);
      });
      let els = fromOrigin([...shapes, ...lines]);
      if (a.title) {
        els = els.map((e) => {
          const m = { ...e, x: e.x + PAD, y: e.y + PAD + HEAD } as BoardElement & { from?: { x: number; y: number }; to?: { x: number; y: number } };
          if (m.from) m.from = { ...m.from, x: m.from.x + PAD, y: m.from.y + PAD + HEAD };
          if (m.to) m.to = { ...m.to, x: m.to.x + PAD, y: m.to.y + PAD + HEAD };
          return m as BoardElement;
        });
        const solid = els.filter((e) => e.type !== "connector");
        const w = Math.max(...solid.map((e) => e.x + e.width)) + PAD, h = Math.max(...solid.map((e) => e.y + e.height)) + PAD;
        els = [makeElement("frame", 0, 0, { width: Math.max(w, 400), height: h, text: a.title, z: 0 }), ...els];
      }
      const { board, area } = await put(caller, a.board_id, els, atOf(a), { shapes: shapes.length, connectors: lines.length });
      const ids = [...keys].map(([k, e]) => `${k} → ${e.id}`);
      const frame = a.title ? ` in the frame [${els[0].id}]` : "";
      return `Added ${plural(shapes.length, "shape")}${lines.length ? ` and ${plural(lines.length, "connector")}` : ""} to “${board.title}”${frame}${where(area)}: ${boardUrl(board.id)}${ids.length ? `\nItem ids: ${ids.join(", ")}` : ""}`;
    },
  },
  {
    name: "add_stickers",
    title: "Add stickers",
    description: `Puts stickers or big emoji on a board, for reactions, status and fun. Sticker ids: ${STICKER_PACKS.map((p) => `${p.name}: ${p.stickers.map((s) => s.id).join(", ")}`).join("; ")}. Or give emoji, any emoji character. Positions are relative to the group's corner; when left out they go in a row.`,
    inputSchema: {
      type: "object",
      properties: {
        ...boardIdProp, ...atProps,
        stickers: {
          type: "array", minItems: 1, maxItems: 40,
          items: {
            type: "object", additionalProperties: false,
            properties: {
              sticker: str("A sticker id"), emoji: str("An emoji, when there's no sticker id"),
              x: { type: "number" }, y: { type: "number" },
              size: { type: "number", description: "Width; 180 for stickers and 120 for emoji when left out" },
            },
          },
        },
      },
      required: ["board_id", "stickers"], additionalProperties: false,
    },
    annotations: write,
    run: async (caller, args) => {
      const a = parse(StickerArgs, args);
      let rowX = 0;
      const els = a.stickers.map((s, i) => {
        if (!s.sticker === !s.emoji) throw new ToolError(`Sticker ${i + 1}: give either sticker or emoji.`);
        if (s.sticker && !isSticker(s.sticker)) throw new ToolError(`There's no sticker “${s.sticker}”. Use one of the ids in this tool's description, or an emoji.`);
        const el = stickerElement({ ...s, x: s.x ?? rowX, y: s.y ?? 0 });
        rowX = Math.max(rowX, el.x + el.width + 40);
        return el;
      });
      const { board, area } = await put(caller, a.board_id, fromOrigin(els), atOf(a), { stickers: els.length });
      return `Added ${plural(els.length, "sticker")} to “${board.title}”${where(area)}: ${boardUrl(board.id)}`;
    },
  },
  {
    name: "add_connectors",
    title: "Connect items",
    description: "Draws connectors (lines or arrows) between items already on a board, by their ids from read_board: sticky notes, shapes, frames, cards, pictures, anything. A connector stays attached when the items move. Items added in the last few seconds may not be found yet: draw connectors between new shapes with add_shapes instead.",
    inputSchema: {
      type: "object",
      properties: {
        ...boardIdProp,
        connectors: {
          type: "array", minItems: 1, maxItems: 100,
          items: {
            type: "object", required: ["from", "to"], additionalProperties: false,
            properties: { from: str("An item id"), to: str("An item id"), ...connectorStyleProps },
          },
        },
      },
      required: ["board_id", "connectors"], additionalProperties: false,
    },
    annotations: write,
    run: async (caller, args) => {
      const a = parse(ConnectArgs, args);
      // Joining an item doesn't change it, so locked items can be connected.
      const { els } = await editable(caller, a.board_id, a.connectors.flatMap((c) => [c.from, c.to]), { locked: true });
      const bad = a.connectors.find((c) => c.from === c.to || [c.from, c.to].some((i) => els.get(i)!.type === "connector"));
      if (bad) throw new ToolError(`The connector ${bad.from} → ${bad.to} has to join two different items that aren't connectors.`);
      const lines = a.connectors.map((c) => connectorBetween(els.get(c.from)!, els.get(c.to)!, c));
      // Connectors carry board positions: dropped with their (0, 0) at the board's (0, 0).
      const { board } = await put(caller, a.board_id, lines, { x: 0, y: 0 }, { connectors: lines.length });
      return `Connected ${plural(lines.length, "pair")} of items on “${board.title}”: ${boardUrl(board.id)}`;
    },
  },
  {
    name: "put_on_calendar",
    title: "Put items on calendar days",
    description: "Puts items already on a board (sticky notes, task cards, shapes, pictures…) on days of a calendar there, by their ids from read_board. They are shrunk to fit the day if needed and stacked under what's on it; a task card's due date becomes that day. Items on days the calendar doesn't show now are put away until it is turned to them.",
    inputSchema: {
      type: "object",
      properties: {
        ...boardIdProp,
        calendar_id: str("The calendar's id, from read_board or add_calendar"),
        items: {
          type: "array", minItems: 1, maxItems: 100,
          items: { type: "object", required: ["item_id", "date"], additionalProperties: false, properties: { item_id: str("From read_board"), date: str("YYYY-MM-DD") } },
        },
      },
      required: ["board_id", "calendar_id", "items"], additionalProperties: false,
    },
    annotations: { ...write, idempotentHint: true },
    run: async (caller, args) => {
      const a = parse(OnDayArgs, args);
      const { board, els, all } = await editable(caller, a.board_id, a.items.map((i) => i.item_id));
      // The calendar itself doesn't change, so it may be locked.
      const cal = all.find((e) => e.id === a.calendar_id && (!e.privateOwner || e.privateOwner === caller.user.id));
      if (!cal) throw new ToolError(`There's no item ${a.calendar_id} on the board (or it was just added; read_board again in a few seconds).`);
      if (cal.type !== "calendar") throw new ToolError(`${a.calendar_id} is a ${cal.type}, not a calendar.`);
      if (cal.rotation) throw new ToolError("That calendar is rotated; turn it straight on the board first.");
      const byDay = new Map<string, BoardElement[]>();
      for (const it of a.items) {
        const el = els.get(it.item_id)!;
        if (["connector", "frame", "calendar", "pen", "dimension", "area", "wall"].includes(el.type) || el.rotation) {
          throw new ToolError(`${it.item_id} is a ${el.rotation ? "rotated item" : el.type}; it can't go on a day.`);
        }
        byDay.set(it.date, [...(byDay.get(it.date) ?? []).filter((e) => e.id !== el.id), el]);
      }
      const update = [...byDay].flatMap(([date, items]) => onDayPatches(cal as CalendarElement, date, items, all) ?? []);
      const label = `Before ${caller.client} put ${plural(update.length, "item")} on the calendar`;
      const r = await changeOnBoard(board.id, { update }, label, caller.client);
      await audit(board.workspaceId, caller.user, "board.items_edited", { type: "board", id: board.id, name: board.title }, { via: caller.client, items: r.updated.length });
      return `Put ${plural(r.updated.length, "item")} on the calendar's days on “${board.title}”. To undo, restore the version “${label}” from the board's history: ${boardUrl(board.id)}`;
    },
  },
];
