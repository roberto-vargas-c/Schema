import "server-only";
import * as Y from "yjs";
import { z } from "zod";
import { elementsMap } from "@/lib/board/doc";
import { changeOnBoard } from "@/lib/boardDrop";
import { audit } from "@/lib/audit";
import { STICKY_COLORS, type BoardElement } from "@/lib/board/types";
import type { BoardChange } from "@/lib/board/drop";
import { COLORS, ToolError, boardFor, boardUrl, parse, type Caller, type Tool } from "./tools";

// Tools that move, edit and delete what's on a board. Like the others they act as the person who connected the assistant,
// and only on boards they can edit. Locked items and other people's private notes are left alone. Before an edit or a
// deletion the board is kept as a named version ("Before Claude deleted 3 items"), so it can be undone from the board's
// version history; people with the board open see the assistant's cursor go to each item.

const id = z.string().min(1).max(64);
const BoardId = z.string().min(1).max(60);

const MoveArgs = z.object({
  board_id: BoardId,
  moves: z.array(z.object({
    item_id: id,
    x: z.number().finite().optional(), y: z.number().finite().optional(),
    dx: z.number().finite().optional(), dy: z.number().finite().optional(),
  })).min(1).max(100),
});
const UpdateArgs = z.object({
  board_id: BoardId,
  changes: z.array(z.object({
    item_id: id,
    text: z.string().max(8000).optional(),
    color: z.enum(Object.keys(COLORS) as [keyof typeof COLORS, ...(keyof typeof COLORS)[]]).optional(),
    status: z.enum(["todo", "doing", "done", "blocked"]).optional(),
    width: z.number().finite().min(20).max(20000).optional(),
    height: z.number().finite().min(20).max(20000).optional(),
  })).min(1).max(50),
});
const DeleteArgs = z.object({ board_id: BoardId, item_ids: z.array(id).min(1).max(100) });

/** Types whose text is plain `text` on the element (others keep it elsewhere: tables in cells, documents in their own text). */
const TEXT_TYPES = new Set(["sticky", "text", "rect", "ellipse", "diamond", "shape", "cloud", "topic", "frame", "card", "connector"]);

/** The board's saved items, and a check that each id can be changed by this person. */
async function editable(caller: Caller, boardId: string, ids: string[]) {
  const board = await boardFor(caller, boardId, true);
  const doc = new Y.Doc();
  if (board.content) Y.applyUpdate(doc, new Uint8Array(board.content));
  const map = elementsMap(doc);
  const els = new Map<string, BoardElement>();
  const missing: string[] = [], locked: string[] = [];
  for (const i of new Set(ids)) {
    const el = map.get(i);
    if (!el || (el.privateOwner && el.privateOwner !== caller.user.id)) missing.push(i);
    else if (el.locked) locked.push(i);
    else els.set(i, el);
  }
  const all = [...map.values()];
  doc.destroy();
  if (missing.length) throw new ToolError(`These items aren't on the board (or were just added; read_board again in a few seconds): ${missing.join(", ")}`);
  if (locked.length) throw new ToolError(`These items are locked, so they can't be changed. Someone on the board can unlock them: ${locked.join(", ")}`);
  return { board, els, all };
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const kind = (els: BoardElement[]) => (els.length === 1 ? `the ${els[0].type === "sticky" ? "sticky note" : els[0].type}` : plural(els.length, "item"));

const inside = (el: BoardElement, f: BoardElement) =>
  el.x + el.width / 2 >= f.x && el.x + el.width / 2 <= f.x + f.width && el.y + el.height / 2 >= f.y && el.y + el.height / 2 <= f.y + f.height;

export const EDIT_TOOLS: Tool[] = [
  {
    name: "move_items",
    title: "Move items",
    description: "Moves items on a Schema board you can edit. For each item give either a new position (x, y: its top-left corner, in board units) or an offset (dx, dy). Moving a frame moves what's inside it too, and connectors follow the items they're attached to. Use read_board with layout: true to see where things are.",
    inputSchema: {
      type: "object",
      properties: {
        board_id: { type: "string", description: "From list_boards" },
        moves: {
          type: "array", maxItems: 100,
          items: {
            type: "object",
            properties: {
              item_id: { type: "string", description: "From read_board" },
              x: { type: "number", description: "New left edge" }, y: { type: "number", description: "New top edge" },
              dx: { type: "number", description: "Move right by this much (negative: left)" }, dy: { type: "number", description: "Move down by this much (negative: up)" },
            },
            required: ["item_id"], additionalProperties: false,
          },
        },
      },
      required: ["board_id", "moves"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (caller, args) => {
      const a = parse(MoveArgs, args);
      const { board, els, all } = await editable(caller, a.board_id, a.moves.map((m) => m.item_id));
      const offsets = new Map<string, { dx: number; dy: number }>();
      for (const m of a.moves) {
        const el = els.get(m.item_id)!;
        const hasAbs = m.x !== undefined || m.y !== undefined;
        if (hasAbs && (m.dx !== undefined || m.dy !== undefined)) throw new ToolError(`Give ${m.item_id} either x/y or dx/dy, not both.`);
        const dx = hasAbs ? (m.x ?? el.x) - el.x : m.dx ?? 0, dy = hasAbs ? (m.y ?? el.y) - el.y : m.dy ?? 0;
        if (dx || dy) offsets.set(el.id, { dx, dy });
      }
      // A frame carries its contents along (what isn't being moved on its own).
      for (const [fid, o] of [...offsets]) {
        const f = els.get(fid)!;
        if (f.type !== "frame") continue;
        for (const e of all) if (e.id !== fid && e.type !== "frame" && e.type !== "connector" && !offsets.has(e.id) && !e.locked && inside(e, f)) offsets.set(e.id, o);
      }
      if (!offsets.size) return "Nothing to move: the items are already there.";
      const change: BoardChange = { move: [...offsets].map(([i, o]) => ({ id: i, ...o })) };
      const r = await changeOnBoard(board.id, change, undefined, caller.client);
      await audit(board.workspaceId, caller.user, "board.items_moved", { type: "board", id: board.id, name: board.title }, { via: caller.client, items: r.moved.length });
      return `Moved ${plural(r.moved.length, "item")} on “${board.title}”: ${boardUrl(board.id)}`;
    },
  },
  {
    name: "update_items",
    title: "Edit items",
    description: "Edits items on a Schema board you can edit: the text of sticky notes, text blocks, shapes, mind map topics, frame titles, task cards and connector labels; a sticky note's color; a task card's status; any item's width and height. The board is first kept as a named version, so the edit can be undone from its version history.",
    inputSchema: {
      type: "object",
      properties: {
        board_id: { type: "string", description: "From list_boards" },
        changes: {
          type: "array", maxItems: 50,
          items: {
            type: "object",
            properties: {
              item_id: { type: "string", description: "From read_board" },
              text: { type: "string", description: "The new text (replaces the old)" },
              color: { type: "string", enum: Object.keys(COLORS), description: "Sticky notes only" },
              status: { type: "string", enum: ["todo", "doing", "done", "blocked"], description: "Task cards only" },
              width: { type: "number" }, height: { type: "number" },
            },
            required: ["item_id"], additionalProperties: false,
          },
        },
      },
      required: ["board_id", "changes"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    run: async (caller, args) => {
      const a = parse(UpdateArgs, args);
      const { board, els } = await editable(caller, a.board_id, a.changes.map((c) => c.item_id));
      const update: NonNullable<BoardChange["update"]> = [];
      for (const c of a.changes) {
        const el = els.get(c.item_id)!;
        const patch: Partial<BoardElement> & { status?: string } = {};
        if (c.text !== undefined) {
          if (!TEXT_TYPES.has(el.type)) throw new ToolError(`${c.item_id} is a ${el.type}; its text can't be edited here. Only sticky notes, text, shapes, mind map topics, frames, task cards and connector labels.`);
          patch.text = c.text;
        }
        if (c.color !== undefined) {
          if (el.type !== "sticky") throw new ToolError(`${c.item_id} is a ${el.type}; only sticky notes take a color.`);
          patch.fill = STICKY_COLORS[COLORS[c.color]];
        }
        if (c.status !== undefined) {
          if (el.type !== "card") throw new ToolError(`${c.item_id} is a ${el.type}; only task cards have a status.`);
          patch.status = c.status;
        }
        if (c.width !== undefined || c.height !== undefined) {
          if (el.type === "connector") throw new ToolError(`${c.item_id} is a connector; it has no size of its own.`);
          if (c.width !== undefined) patch.width = c.width;
          if (c.height !== undefined) patch.height = c.height;
        }
        if (Object.keys(patch).length) update.push({ id: el.id, patch });
      }
      if (!update.length) return "Nothing to change: give text, color, status, width or height.";
      const changed = update.map((u) => els.get(u.id)!);
      const r = await changeOnBoard(board.id, { update }, `Before ${caller.client} edited ${kind(changed)}`, caller.client);
      await audit(board.workspaceId, caller.user, "board.items_edited", { type: "board", id: board.id, name: board.title }, { via: caller.client, items: r.updated.length });
      return `Edited ${plural(r.updated.length, "item")} on “${board.title}”. To undo, restore the version “Before ${caller.client} edited ${kind(changed)}” from the board's history: ${boardUrl(board.id)}`;
    },
  },
  {
    name: "delete_items",
    title: "Delete items",
    description: "Deletes items from a Schema board you can edit. Connectors attached to them go too. Deleting a frame doesn't delete what's inside it; list those items as well to delete them. The board is first kept as a named version, so the deletion can be undone from its version history. Only delete what the person asked you to.",
    inputSchema: {
      type: "object",
      properties: {
        board_id: { type: "string", description: "From list_boards" },
        item_ids: { type: "array", items: { type: "string" }, maxItems: 100, description: "From read_board" },
      },
      required: ["board_id", "item_ids"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    run: async (caller, args) => {
      const a = parse(DeleteArgs, args);
      const { board, els } = await editable(caller, a.board_id, a.item_ids);
      const label = `Before ${caller.client} deleted ${kind([...els.values()])}`;
      const r = await changeOnBoard(board.id, { remove: [...els.keys()] }, label, caller.client);
      await audit(board.workspaceId, caller.user, "board.items_deleted", { type: "board", id: board.id, name: board.title }, { via: caller.client, items: r.removed.length });
      return `Deleted ${plural(r.removed.length, "item")} from “${board.title}”. To undo, restore the version “${label}” from the board's history: ${boardUrl(board.id)}`;
    },
  },
];
