import "server-only";
import * as Y from "yjs";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { atLeast, boardAccessForUser } from "@/lib/permissions";
import { initialBoardState, elementsMap } from "@/lib/board/doc";
import { TEMPLATES } from "@/lib/board/templates";
import { cellLine } from "@/lib/board/table";
import { shownCells } from "@/lib/board/tableFormulas";
import { dropOnBoard } from "@/lib/boardDrop";
import { audit } from "@/lib/audit";
import { APP_URL } from "@/lib/mail";
import {
  docFragment, makeElement, STICKY_COLORS,
  type BoardElement, type CalendarElement, type CardElement, type DocElement, type EmbedElement, type FolderElement, type GenElement, type ImageElement, type TableElement,
} from "@/lib/board/types";
import { periodLabel } from "@/lib/board/calendar";
import { colorName, itemProps, styleParts } from "@/lib/board/itemStyle";
import type { ConnectorElement } from "@/lib/board/types";

// The tools of Schema's MCP server (/api/mcp). Each runs as the person who connected the assistant, and only reaches
// boards they can see (reading) or edit (adding, and in editTools.ts moving, editing and deleting). What they add goes through the board's live room, like Keystone's
// "Send to Schema", so people with the board open see it arrive.

export type Caller = { user: { id: string; name: string; email: string }; client: string };
export class ToolError extends Error {}

const MAX_READ_CHARS = 60_000;
export const COLORS = { yellow: 0, pink: 1, blue: 2, green: 3, purple: 4, orange: 5, gray: 6 } as const;

export const boardUrl = (id: string) => `${APP_URL()}/board/${id}`;

/** The person's workspaces with the boards they can see, newest first. */
export async function visibleBoards(userId: string, query?: string) {
  const [memberships, teams] = await Promise.all([
    db.workspaceMember.findMany({ where: { userId }, include: { workspace: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } }),
    db.teamMember.findMany({ where: { userId }, select: { teamId: true } }),
  ]);
  const myTeams = new Set(teams.map((t) => t.teamId));
  const boards = await db.board.findMany({
    where: { workspaceId: { in: memberships.map((m) => m.workspaceId) }, ...(query ? { title: { contains: query, mode: "insensitive" as const } } : {}) },
    select: { id: true, title: true, workspaceId: true, teamId: true, visibility: true, createdById: true, updatedAt: true },
    orderBy: { updatedAt: "desc" }, take: 1000,
  });
  return memberships.map((m) => {
    const admin = atLeast(m.role, "ADMIN");
    const seen = boards.filter((b) => b.workspaceId === m.workspaceId && (admin || b.createdById === userId || b.visibility === "WORKSPACE"
      || (b.visibility === "TEAM" && !!b.teamId && myTeams.has(b.teamId))));
    return { workspace: m.workspace, role: m.role, boards: seen };
  });
}

export async function boardFor(caller: Caller, boardId: string, edit: boolean) {
  const board = await db.board.findUnique({ where: { id: boardId } });
  const access = board ? await boardAccessForUser(caller.user.id, board) : null;
  if (!board || !access?.canView) throw new ToolError("There's no board with that id that you can see. Use list_boards to find one.");
  if (edit && !access.canEdit) throw new ToolError("You can see this board but not edit it.");
  return board;
}

/** The board's saved contents (its Yjs state). Board rows come without them unless asked: they can be megabytes. */
export async function savedContent(boardId: string): Promise<Uint8Array | null> {
  const row = await db.board.findUnique({ where: { id: boardId }, select: { content: true } });
  return row?.content ? new Uint8Array(row.content) : null;
}

/** What an item says, as one line (or a few for tables and documents). */
export function itemText(el: BoardElement, doc: Y.Doc): string {
  switch (el.type) {
    case "table": return shownCells((el as TableElement).cells).map((r) => r.map(cellLine).join(" | ")).join("\n");
    case "doc": {
      const d = el as DocElement;
      const body = doc.getXmlFragment(docFragment(d.id)).toString().replace(/<\/(paragraph|heading|listItem|blockquote|codeBlock)>/g, "\n").replace(/<[^>]+>/g, "").replace(/\n{2,}/g, "\n").trim();
      return [d.title, body.slice(0, 4000)].filter(Boolean).join("\n");
    }
    case "model": {
      const m = el as import("@/lib/board/types").ModelElement;
      return `3D model: ${m.name}${m.layers?.length ? ` (layers: ${m.layers.slice(0, 40).join(", ")})` : ""}`;
    }
    case "embed": {
      const e = el as EmbedElement;
      if (e.board) return `link to another board (board_id: ${e.board.id}${e.board.frame ? `, frame: ${e.board.frame}` : ""})`;
      if (e.html?.key) return `widget (interactive embed): ${e.title ?? ""}`;
      return [e.title, e.url].filter(Boolean).join(" ");
    }
    case "image": { const i = el as ImageElement; return i.plan?.name ? `picture: ${i.plan.name}` : el.text ?? ""; }
    case "folder": { const f = el as FolderElement; return `${f.title} (${f.files.length} files)`; }
    case "gen": { const g = el as GenElement; return [`AI image node (${g.pictures?.length ?? 0} pictures)`, g.made || el.text].filter(Boolean).join(": "); }
    case "calendar": { const c = el as CalendarElement; return `calendar: ${periodLabel(c)}${c.title ? ` (${c.title})` : ""}`; }
    case "card": {
      const c = el as CardElement;
      return [el.text, `status: ${c.status}`, c.assignee ? `assignee: ${c.assignee.name}` : "", c.due ? `due: ${c.due}` : ""].filter(Boolean).join("; ");
    }
    default: return el.text ?? "";
  }
}

const inside = (el: BoardElement, f: BoardElement) =>
  el.x + el.width / 2 >= f.x && el.x + el.width / 2 <= f.x + f.width && el.y + el.height / 2 >= f.y && el.y + el.height / 2 <= f.y + f.height;

/** The board as text: its frames, each with the items whose middle is inside it, then the items outside any frame. */
function boardText(title: string, id: string, content: Uint8Array | null, layout = false, style = false) {
  const doc = new Y.Doc();
  if (content) Y.applyUpdate(doc, content);
  const everything = [...elementsMap(doc).values()].filter((e) => !e.privateOwner);
  const all = everything.filter((e) => e.type !== "connector" && e.type !== "pen");
  const frames = all.filter((e) => e.type === "frame").sort((a, b) => a.y - b.y || a.x - b.x);
  const items = all.filter((e) => e.type !== "frame").sort((a, b) => a.y - b.y || a.x - b.x);
  const line = (e: BoardElement) => {
    const t = itemText(e, doc).trim();
    // A sticky note's color is always given: people sort and group by it. With style, everything about how the item looks.
    const look = style ? styleParts(e) : e.type === "sticky" ? [colorName(e.fill)] : [];
    const where = layout ? [`at ${Math.round(e.x)}, ${Math.round(e.y)}`, `${Math.round(e.width)}×${Math.round(e.height)}`, ...(e.locked && !style ? ["locked"] : [])] : [];
    const at = look.length || where.length ? ` (${[...look, ...where].join("; ")})` : "";
    const day = e.meta?.day ? ` (on calendar ${e.meta.day.cal}, ${e.meta.day.date})` : "";
    return t || layout || style ? `- [${e.type} ${e.id}]${at}${day} ${t.replace(/\n/g, "\n  ")}` : null;
  };
  const out: string[] = [`# ${title}`, boardUrl(id), ""];
  const placed = new Set<string>();
  for (const f of frames) {
    const mine = items.filter((e) => !placed.has(e.id) && inside(e, f));
    mine.forEach((e) => placed.add(e.id));
    const fparts = [...(style ? styleParts(f) : []), ...(layout ? [`at ${Math.round(f.x)}, ${Math.round(f.y)}`, `${Math.round(f.width)}×${Math.round(f.height)}`] : [])];
    const fat = fparts.length ? ` (${fparts.join("; ")})` : "";
    out.push(`## Frame: ${f.text || "Untitled frame"} [${f.id}]${fat}`, ...mine.map(line).filter((l): l is string => !!l), "");
  }
  const rest = items.filter((e) => !placed.has(e.id)).map(line).filter((l): l is string => !!l);
  if (rest.length) out.push(frames.length ? "## Outside frames" : "## Items", ...rest);
  if (!items.length) out.push("(The board is empty.)");
  if (layout || style) {
    // Connectors and pen strokes have no text of their own; with positions or styles asked for, they are listed too.
    const lines = everything.filter((e) => e.type === "connector").map((e) => {
      const c = e as ConnectorElement;
      const end = (x: ConnectorElement["from"]) => x.id ?? `(${Math.round(x.x)}, ${Math.round(x.y)})`;
      return `- [connector ${c.id}] ${end(c.from)} → ${end(c.to)}${style ? ` (${styleParts(c).join("; ")})` : ""}${c.text ? ` ${c.text}` : ""}`;
    });
    if (lines.length) out.push("", "## Connectors", ...lines);
    const pens = everything.filter((e) => e.type === "pen");
    if (pens.length) out.push("", "## Pen strokes", ...pens.map((e) => `- [pen ${e.id}] (${[...(style ? styleParts(e) : []), `at ${Math.round(e.x)}, ${Math.round(e.y)}`, `${Math.round(e.width)}×${Math.round(e.height)}`].join("; ")})`));
  }
  doc.destroy();
  const text = out.join("\n");
  return text.length > MAX_READ_CHARS ? `${text.slice(0, MAX_READ_CHARS)}\n…(cut: the board has more)` : text;
}

/** Sticky notes in a grid inside a frame named `title`, laid out from 0, 0. */
function stickyFrame(notes: string[], title: string, color: number, author: Caller["user"]) {
  const cols = Math.min(5, Math.max(2, Math.ceil(Math.sqrt(notes.length))));
  const S = 200, G = 24, PAD = 60, HEAD = 60;
  const z = Date.now();
  const stickies = notes.map((t, i) => makeElement("sticky", PAD + (i % cols) * (S + G), PAD + HEAD + Math.floor(i / cols) * (S + G), {
    width: S, height: S, text: t, fill: STICKY_COLORS[color], z: z + i + 1, author: { id: author.id, name: author.name },
  }));
  const rows = Math.ceil(notes.length / cols);
  const frame = makeElement("frame", 0, 0, { width: 2 * PAD + cols * S + (cols - 1) * G, height: 2 * PAD + HEAD + rows * S + (rows - 1) * G, text: title, z });
  return [frame, ...stickies];
}

// ── The tools ────────────────────────────────────────────────────────────────

const ListArgs = z.object({ query: z.string().trim().max(120).optional() });
/** Optional x and y of where to put what a tool adds (its top-left corner, in board units). */
export const At = { x: z.number().finite().min(-1e6).max(1e6).optional(), y: z.number().finite().min(-1e6).max(1e6).optional() };
export const atProps = {
  x: { type: "number", description: "Left edge of what's added, in board units (read_board with layout: true shows where things are). Right of everything on the board when left out." },
  y: { type: "number", description: "Top edge of what's added, in board units. Level with the top of the board's contents when left out." },
};
export const atOf = (a: { x?: number; y?: number }) => (a.x === undefined && a.y === undefined ? undefined : { x: a.x, y: a.y });
export const where = (area: { x: number; y: number }) => ` at (${Math.round(area.x)}, ${Math.round(area.y)})`;

const ReadArgs = z.object({ board_id: z.string().min(1).max(60), layout: z.boolean().optional(), style: z.boolean().optional() });
const GetArgs = z.object({ board_id: z.string().min(1).max(60), item_ids: z.array(z.string().min(1).max(64)).min(1).max(50) });
const CreateArgs = z.object({ workspace_id: z.string().min(1).max(60), title: z.string().trim().min(1).max(120), template: z.string().max(40).optional() });
const StickyArgs = z.object({
  board_id: z.string().min(1).max(60),
  notes: z.array(z.string().trim().min(1).max(500)).min(1).max(50),
  frame_title: z.string().trim().max(120).optional(),
  color: z.enum(Object.keys(COLORS) as [keyof typeof COLORS, ...(keyof typeof COLORS)[]]).optional(),
  ...At,
});
const TextArgs = z.object({ board_id: z.string().min(1).max(60), text: z.string().trim().min(1).max(8000), title: z.string().trim().max(200).optional(), ...At });

export type Tool = {
  name: string; title: string; description: string;
  inputSchema: Record<string, unknown>;
  annotations: Record<string, boolean | string>;
  run: (caller: Caller, args: unknown) => Promise<string>;
};

export const parse = <T>(schema: z.ZodType<T>, args: unknown): T => {
  const r = schema.safeParse(args ?? {});
  if (!r.success) throw new ToolError(`Invalid arguments: ${r.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ")}`);
  return r.data;
};

export const TOOLS: Tool[] = [
  {
    name: "list_boards",
    title: "List boards",
    description: "Lists the Schema workspaces you belong to and the whiteboards you can see in each, newest first, with their ids. Pass query to find boards by title.",
    inputSchema: { type: "object", properties: { query: { type: "string", description: "Part of a board title to search for" } }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (caller, args) => {
      const { query } = parse(ListArgs, args);
      const ws = await visibleBoards(caller.user.id, query || undefined);
      if (!ws.length) return "You aren't in any Schema workspace yet.";
      return ws.map((w) => [
        `## ${w.workspace.name} (workspace_id: ${w.workspace.id}; your role: ${w.role.toLowerCase()})`,
        ...(w.boards.length ? w.boards.slice(0, 100).map((b) => `- ${b.title} (board_id: ${b.id}; updated ${b.updatedAt.toISOString().slice(0, 10)}) ${boardUrl(b.id)}`)
          : [query ? "- No boards match." : "- No boards yet."]),
        ...(w.boards.length > 100 ? [`- …and ${w.boards.length - 100} more. Use query to narrow down.`] : []),
      ].join("\n")).join("\n\n");
    },
  },
  {
    name: "read_board",
    title: "Read a board",
    description: "Reads a Schema whiteboard as text: each frame with the sticky notes, text, shapes, tables, task cards, documents and links inside it, then the items outside any frame. Each item shows its type and id, and a sticky note its color; with layout: true also its position and size, to move or resize it; with style: true also how it looks (fill, outline and text colors, font size, bold, alignment, rotation, opacity, who wrote it), and connectors with what they join. For every property of particular items, use get_items.",
    inputSchema: {
      type: "object",
      properties: { board_id: { type: "string", description: "From list_boards" }, layout: { type: "boolean", description: "Include each item's position (x, y) and size" }, style: { type: "boolean", description: "Include each item's colors and other styling" } },
      required: ["board_id"], additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (caller, args) => {
      const { board_id, layout, style } = parse(ReadArgs, args);
      const board = await boardFor(caller, board_id, false);
      return boardText(board.title, board.id, await savedContent(board.id), !!layout, !!style);
    },
  },
  {
    name: "get_items",
    title: "Get items",
    description: "Returns every property of items on a Schema whiteboard, as JSON, by their ids from read_board: position, size, rotation, stacking order, fill, outline and text colors (a sticky note's color also by name), font and text style, opacity, lock, group, author, and whatever is particular to its type (a connector's ends and arrowheads, a table's cells and styles, a task card's status, assignee and due date, a picture's crop, a frame's slide settings, plug-in data). Use it when read_board doesn't show what you need.",
    inputSchema: {
      type: "object",
      properties: { board_id: { type: "string", description: "From list_boards" }, item_ids: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 50, description: "From read_board" } },
      required: ["board_id", "item_ids"], additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    run: async (caller, args) => {
      const { board_id, item_ids } = parse(GetArgs, args);
      const board = await boardFor(caller, board_id, false);
      const doc = new Y.Doc();
      const content = await savedContent(board.id);
      if (content) Y.applyUpdate(doc, content);
      const els = elementsMap(doc);
      const found = item_ids.flatMap((id) => { const e = els.get(id); return e && !e.privateOwner ? [itemProps(e)] : []; });
      const missing = item_ids.filter((id) => { const e = els.get(id); return !e || e.privateOwner; });
      doc.destroy();
      if (!found.length) throw new ToolError("None of those items are on the board. Take ids from read_board.");
      const text = JSON.stringify(found, null, 1);
      return `${text.length > MAX_READ_CHARS ? `${text.slice(0, MAX_READ_CHARS)}\n…(cut: ask for fewer items)` : text}${missing.length ? `\nNot on the board: ${missing.join(", ")}` : ""}`;
    },
  },
  {
    name: "create_board",
    title: "Create a board",
    description: "Creates a new whiteboard in a Schema workspace, visible to the whole workspace, blank or from a template (see list_templates). Returns its board_id and link.",
    inputSchema: {
      type: "object",
      properties: {
        workspace_id: { type: "string", description: "From list_boards" }, title: { type: "string", description: "The board's title" },
        template: { type: "string", description: "A template id from list_templates; blank when left out" },
      },
      required: ["workspace_id", "title"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (caller, args) => {
      const { workspace_id, title, template } = parse(CreateArgs, args);
      const tpl = TEMPLATES.find((t) => t.id === (template || "blank"));
      if (!tpl) throw new ToolError(`There's no template “${template}”. Use list_templates.`);
      const m = await db.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId: workspace_id, userId: caller.user.id } } });
      if (!m || !atLeast(m.role, "MEMBER")) throw new ToolError("You can't make boards in that workspace.");
      const board = await db.board.create({
        data: {
          workspaceId: m.workspaceId, title, createdById: caller.user.id, visibility: "WORKSPACE",
          shareToken: randomBytes(18).toString("base64url"), content: Buffer.from(initialBoardState(tpl.id)),
        },
      });
      await audit(m.workspaceId, caller.user, "board.created", { type: "board", id: board.id, name: board.title }, { via: caller.client, template: tpl.id });
      return `Created “${board.title}” (board_id: ${board.id}): ${boardUrl(board.id)}`;
    },
  },
  {
    name: "add_sticky_notes",
    title: "Add sticky notes",
    description: "Adds sticky notes to a Schema whiteboard, in a grid inside a new frame placed next to what is already there (or at x, y). Keep each note short (a few words to a sentence).",
    inputSchema: {
      type: "object",
      properties: {
        board_id: { type: "string", description: "From list_boards" },
        notes: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 50, description: "One string per sticky note" },
        frame_title: { type: "string", description: "Name of the frame around the notes" },
        color: { type: "string", enum: Object.keys(COLORS), description: "Sticky note color; yellow when left out" },
        ...atProps,
      },
      required: ["board_id", "notes"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (caller, args) => {
      const a = parse(StickyArgs, args);
      const board = await boardFor(caller, a.board_id, true);
      const els = stickyFrame(a.notes, a.frame_title || `From ${caller.client}`, COLORS[a.color ?? "yellow"], caller.user);
      const area = await dropOnBoard(board.id, els, caller.client, atOf(a));
      await audit(board.workspaceId, caller.user, "board.items_added", { type: "board", id: board.id, name: board.title }, { via: caller.client, notes: a.notes.length });
      return `Added ${a.notes.length} sticky note${a.notes.length === 1 ? "" : "s"} to “${board.title}”, in the frame “${els[0].text}” [${els[0].id}]${where(area)}: ${boardUrl(board.id)}`;
    },
  },
  {
    name: "add_text",
    title: "Add a text block",
    description: "Adds a block of text (for example a summary, a brief or meeting notes) to a Schema whiteboard, next to what is already there (or at x, y). Plain text; lines starting with \"- \" read as a list.",
    inputSchema: {
      type: "object",
      properties: {
        board_id: { type: "string", description: "From list_boards" },
        text: { type: "string", description: "The text to add" },
        title: { type: "string", description: "A heading put above the text" },
        ...atProps,
      },
      required: ["board_id", "text"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (caller, args) => {
      const a = parse(TextArgs, args);
      const board = await boardFor(caller, a.board_id, true);
      const lines = [...(a.title ? [a.title, ""] : []), ...a.text.split("\n")];
      const wrapped = lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 52)), 0);
      const el = makeElement("text", 0, 0, { width: 460, height: wrapped * 22 + 8, text: lines.join("\n"), fontSize: 16, stroke: "#0f172a", author: { id: caller.user.id, name: caller.user.name } });
      const area = await dropOnBoard(board.id, [el], caller.client, atOf(a));
      await audit(board.workspaceId, caller.user, "board.items_added", { type: "board", id: board.id, name: board.title }, { via: caller.client, text: true });
      return `Added the text [${el.id}] to “${board.title}”${where(area)}: ${boardUrl(board.id)}`;
    },
  },
];
