import "server-only";
import * as Y from "yjs";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { TABLE_STYLE_IDS, cellLines, tableDesign, tracks, withPaint, type TableColors, type TableStyleId } from "@/lib/board/table";
import { db } from "@/lib/db";
import { elementsMap } from "@/lib/board/doc";
import { dropOnBoard } from "@/lib/boardDrop";
import { audit } from "@/lib/audit";
import { createDbAsset } from "@/lib/assetBytes";
import { DB_MAX_BYTES, mediaBucket } from "@/lib/media";
import { imageSize } from "@/lib/apps";
import { fetchPublic, readLimited } from "@/lib/safeFetch";
import { TEMPLATES } from "@/lib/board/templates";
import { BOARD_LINK_SIZE, boardRefFromUrl } from "@/lib/board/boardLinks";
import { flowchartElements, mindmapElements } from "@/components/board/aiLayout";
import {
  makeElement, type BoardElement, type CardElement, type CardStatus, type EmbedElement, type ImageElement, type TableElement,
} from "@/lib/board/types";
import { At, atOf, atProps, boardFor, boardUrl, itemText, parse, savedContent, ToolError, visibleBoards, where, type Caller, type Tool } from "./tools";

// More tools of Schema's MCP server: search across boards, diagrams, tables, task cards, links, pictures and comments.
// Like the first five, they only add to boards (editTools.ts moves, edits and deletes) and only reach boards the person can
// see or edit. Everything new lands next to what's on the board, through its live room.

const PAD = 60, HEAD = 60;
const SEARCH_BOARDS = 200, SEARCH_HITS = 60;

const id = z.string().min(1).max(60);
const label = (max = 200) => z.string().trim().min(1).max(max);

/** Moves elements so their top-left corner is at (x, y), connector ends included. */
function shiftTo(els: BoardElement[], x: number, y: number) {
  const shapes = els.filter((e) => e.type !== "connector");
  const minX = Math.min(...shapes.map((e) => e.x)), minY = Math.min(...shapes.map((e) => e.y));
  const dx = x - minX, dy = y - minY;
  return els.map((e) => {
    const m = { ...e, x: e.x + dx, y: e.y + dy } as BoardElement & { from?: { x: number; y: number }; to?: { x: number; y: number } };
    if (m.from) m.from = { ...m.from, x: m.from.x + dx, y: m.from.y + dy };
    if (m.to) m.to = { ...m.to, x: m.to.x + dx, y: m.to.y + dy };
    return m as BoardElement;
  });
}

/** Lays elements out from (0, 0), in a frame named `title` when there is one. */
function framed(els: BoardElement[], title: string | undefined) {
  if (!title) return shiftTo(els, 0, 0);
  const inner = shiftTo(els, PAD, PAD + HEAD);
  const shapes = inner.filter((e) => e.type !== "connector");
  const w = Math.max(...shapes.map((e) => e.x + e.width)) + PAD, h = Math.max(...shapes.map((e) => e.y + e.height)) + PAD;
  return [makeElement("frame", 0, 0, { width: Math.max(w, 400), height: h, text: title, z: 0 }), ...inner];
}

async function add(caller: Caller, boardId: string, els: BoardElement[], what: string, details: Record<string, unknown>, at?: { x?: number; y?: number }) {
  const board = await boardFor(caller, boardId, true);
  const area = await dropOnBoard(board.id, els, caller.client, at && atOf(at));
  await audit(board.workspaceId, caller.user, "board.items_added", { type: "board", id: board.id, name: board.title }, { via: caller.client, ...details });
  const frame = els[0]?.type === "frame" ? ` in the frame [${els[0].id}]` : "";
  return `Added ${what} to “${board.title}”${frame}${where(area)}: ${boardUrl(board.id)}`;
}

const author = (c: Caller) => ({ id: c.user.id, name: c.user.name });

// ── Arguments ────────────────────────────────────────────────────────────────

const SearchArgs = z.object({ query: label(200) });
const FlowArgs = z.object({
  board_id: id, ...At,
  title: z.string().trim().max(120).optional(),
  nodes: z.array(z.object({ id: label(40), label: label(120), kind: z.enum(["start_end", "step", "decision", "data"]).optional() })).min(2).max(40),
  edges: z.array(z.object({ from: label(40), to: label(40), label: z.string().trim().max(40).optional() })).max(80),
});
const MindArgs = z.object({
  board_id: id, ...At,
  title: z.string().trim().max(120).optional(),
  nodes: z.array(z.object({ id: label(40), label: label(120), parent: z.string().trim().max(40).optional() })).min(2).max(60),
});
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const TableArgs = z.object({
  board_id: id, ...At,
  title: z.string().trim().max(120).optional(),
  rows: z.array(z.array(z.string().max(500)).min(1).max(12)).min(1).max(60),
  header: z.boolean().optional(),
  style: z.enum(TABLE_STYLE_IDS as [TableStyleId, ...TableStyleId[]]).optional(),
  colors: z.array(z.object({
    row: z.number().int().min(0).max(59).optional(),
    column: z.number().int().min(0).max(11).optional(),
    fill: z.string().regex(HEX_COLOR).optional(),
    text: z.string().regex(HEX_COLOR).optional(),
  })).max(200).optional(),
  column_widths: z.array(z.number().positive().max(2000)).max(12).optional(),
});
const TaskArgs = z.object({
  board_id: id, ...At,
  title: z.string().trim().max(120).optional(),
  tasks: z.array(z.object({
    title: label(200),
    status: z.enum(["todo", "doing", "done", "blocked"]).optional(),
    due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").optional(),
    assignee: z.string().trim().max(200).optional(),
  })).min(1).max(30),
});
const LinkArgs = z.object({ board_id: id, ...At, url: z.string().url().max(2000), title: z.string().trim().max(200).optional(), description: z.string().trim().max(500).optional() });
const ImageArgs = z.object({ board_id: id, url: z.string().url().max(2000), caption: z.string().trim().max(200).optional() });
const CommentsArgs = z.object({ board_id: id, include_resolved: z.boolean().optional() });
const CommentArgs = z.object({ board_id: id, text: label(4000), item_id: z.string().max(60).optional(), reply_to: z.string().max(60).optional() });

const str = (description: string) => ({ type: "string", description });
const boardIdProp = { board_id: str("From list_boards or search_boards") };
const titleProp = { title: str("Name of a frame put around what's added (optional)") };
const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

// ── The tools ────────────────────────────────────────────────────────────────

export const MORE_TOOLS: Tool[] = [
  {
    name: "search_boards",
    title: "Search boards",
    description: "Searches the text on the boards you can see (sticky notes, text, shapes, tables, task cards, documents, links) and board titles. Returns the matching items with their board. Looks at your 200 most recently changed boards.",
    inputSchema: { type: "object", properties: { query: str("Words to look for") }, required: ["query"], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (caller, args) => {
      const { query } = parse(SearchArgs, args);
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      const hit = (t: string) => { const l = t.toLowerCase(); return words.every((w) => l.includes(w)); };
      const ws = await visibleBoards(caller.user.id);
      const boards = ws.flatMap((w) => w.boards.map((b) => ({ ...b, workspace: w.workspace.name })))
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).slice(0, SEARCH_BOARDS);
      const contents = await db.board.findMany({ where: { id: { in: boards.map((b) => b.id) } }, select: { id: true, content: true } });
      const byId = new Map(contents.map((c) => [c.id, c.content]));
      const out: string[] = [];
      let hits = 0;
      for (const b of boards) {
        if (hits >= SEARCH_HITS) break;
        const lines: string[] = [];
        if (hit(b.title)) lines.push("- (the board's title)");
        const content = byId.get(b.id);
        if (content) {
          const doc = new Y.Doc();
          Y.applyUpdate(doc, new Uint8Array(content));
          for (const e of elementsMap(doc).values()) {
            if (e.privateOwner || hits + lines.length >= SEARCH_HITS) continue;
            const t = itemText(e, doc).trim();
            if (t && hit(t)) lines.push(`- [${e.type} ${e.id}] ${t.replace(/\s+/g, " ").slice(0, 300)}`);
          }
          doc.destroy();
        }
        if (lines.length) {
          hits += lines.length;
          out.push(`## ${b.title} (board_id: ${b.id}; ${b.workspace}) ${boardUrl(b.id)}`, ...lines, "");
        }
      }
      return out.length ? out.join("\n") + (hits >= SEARCH_HITS ? "\n…(more matches; search for something more specific)" : "") : `Nothing on your boards matches “${query}”.`;
    },
  },
  {
    name: "list_templates",
    title: "List board templates",
    description: "Lists the templates create_board can start a board from (kickoff, retrospective, SWOT, mind map, templates for architecture studios, and start-up ones such as business model canvas, pitch deck, sales pipeline and KPI dashboard), with their ids.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async () => TEMPLATES.map((t) => `- ${t.id}: ${t.name}. ${t.description}`).join("\n"),
  },
  {
    name: "add_flowchart",
    title: "Add a flowchart",
    description: "Draws a flowchart on a board: boxes for steps, diamonds for decisions, rounded ends for start and end, and arrows between them, laid out top to bottom.",
    inputSchema: {
      type: "object",
      properties: {
        ...boardIdProp, ...titleProp, ...atProps,
        nodes: {
          type: "array", minItems: 2, maxItems: 40,
          items: {
            type: "object", required: ["id", "label"], additionalProperties: false,
            properties: { id: str("Short id used by edges"), label: str("Text in the box"), kind: { type: "string", enum: ["start_end", "step", "decision", "data"], description: "step when left out" } },
          },
        },
        edges: {
          type: "array", maxItems: 80,
          items: { type: "object", required: ["from", "to"], additionalProperties: false, properties: { from: str("Node id"), to: str("Node id"), label: str("e.g. Yes or No") } },
        },
      },
      required: ["board_id", "nodes", "edges"], additionalProperties: false,
    },
    annotations: write,
    run: async (caller, args) => {
      const a = parse(FlowArgs, args);
      const ids = new Set(a.nodes.map((n) => n.id));
      if (ids.size !== a.nodes.length) throw new ToolError("Each node needs its own id.");
      const bad = a.edges.find((e) => !ids.has(e.from) || !ids.has(e.to));
      if (bad) throw new ToolError(`The edge ${bad.from} → ${bad.to} names a node that isn't in nodes.`);
      const els = flowchartElements(
        a.nodes.map((n) => ({ id: n.id, label: n.label, kind: n.kind ?? "step", parent: "" })),
        a.edges.filter((e) => e.from !== e.to).map((e) => ({ from: e.from, to: e.to, label: e.label ?? "" })), { x: 0, y: 0 });
      return add(caller, a.board_id, framed(els, a.title), `a flowchart with ${a.nodes.length} steps`, { flowchart: a.nodes.length }, a);
    },
  },
  {
    name: "add_mind_map",
    title: "Add a mind map",
    description: "Draws a mind map on a board: one central topic (the node without a parent) with branches around it. Give each node an id and the id of its parent.",
    inputSchema: {
      type: "object",
      properties: {
        ...boardIdProp, ...titleProp, ...atProps,
        nodes: {
          type: "array", minItems: 2, maxItems: 60,
          items: {
            type: "object", required: ["id", "label"], additionalProperties: false,
            properties: { id: str("Short id"), label: str("The topic's text"), parent: str("Parent node id; leave out for the central topic") },
          },
        },
      },
      required: ["board_id", "nodes"], additionalProperties: false,
    },
    annotations: write,
    run: async (caller, args) => {
      const a = parse(MindArgs, args);
      const ids = new Set(a.nodes.map((n) => n.id));
      if (ids.size !== a.nodes.length) throw new ToolError("Each node needs its own id.");
      const roots = a.nodes.filter((n) => !n.parent || !ids.has(n.parent) || n.parent === n.id);
      if (roots.length !== 1) throw new ToolError(`A mind map has one central topic (a node without a parent); this one has ${roots.length}.`);
      const els = mindmapElements(a.nodes.map((n) => ({ id: n.id, label: n.label, kind: "step" as const, parent: n.parent && n.parent !== n.id && ids.has(n.parent) ? n.parent : "" })), { x: 0, y: 0 });
      return add(caller, a.board_id, framed(els, a.title), `a mind map with ${a.nodes.length} topics`, { mindmap: a.nodes.length }, a);
    },
  },
  {
    name: "add_table",
    title: "Add a table",
    description: "Adds a table to a board, for example a room schedule, a comparison or a list of options. The first row is the header unless header is false. A cell that starts with = is an equation worked out from other cells, as in a spreadsheet: =B2*C2, =SUM(B2:B5), with + - * / ^, parentheses and SUM, AVERAGE, MIN, MAX, COUNT, ROUND and ABS. Columns are lettered from A and rows numbered from 1, the header row included.",
    inputSchema: {
      type: "object",
      properties: {
        ...boardIdProp, ...titleProp, ...atProps,
        rows: { type: "array", minItems: 1, maxItems: 60, items: { type: "array", minItems: 1, maxItems: 12, items: { type: "string" } }, description: "Rows of cells" },
        header: { type: "boolean", description: "Whether the first row is a header; true when left out" },
        style: { type: "string", enum: TABLE_STYLE_IDS, description: "A ready-made look for the header, rows, lines and corners: minimal, striped, editorial, bordered, card, teal-line, pastel, sand, first-column (bold first column), contrast, midnight and blueprint (dark in both modes), or a colored header with light bands (slate, teal, blue, green, amber, rose, violet). Plain when left out." },
        colors: {
          type: "array", maxItems: 200,
          description: "Fill and text colors (#rrggbb). Give row and column (counted from 0, the header is row 0) for one cell, only row for a whole row, only column for a whole column. A cell's own color wins over its row's, a row's over its column's. A dark fill gets white text unless text is given.",
          items: {
            type: "object",
            properties: {
              row: { type: "integer", minimum: 0 }, column: { type: "integer", minimum: 0 },
              fill: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" }, text: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
            },
            additionalProperties: false,
          },
        },
        column_widths: { type: "array", items: { type: "number", exclusiveMinimum: 0 }, maxItems: 12, description: "Relative widths of the columns, left to right (for example [1, 3, 1]); even when left out" },
      },
      required: ["board_id", "rows"], additionalProperties: false,
    },
    annotations: write,
    run: async (caller, args) => {
      const a = parse(TableArgs, args);
      const cols = Math.max(...a.rows.map((r) => r.length));
      const cells = a.rows.map((r) => [...r, ...Array(cols - r.length).fill("")]);
      const width = Math.max(240, cols * 180);
      const colWidths = a.column_widths?.length === cols ? tracks(a.column_widths, cols) : undefined;
      const colPx = tracks(colWidths, cols).map((w) => w * width);
      // Each row is as tall as its longest cell needs once its words wrap (about 8 board pixels a character at 14 px).
      // A cell's own line breaks start new lines, and each of those lines wraps by itself.
      const linesOf = (c: string, i: number) => cellLines(c).reduce((n, line) => n + Math.max(1, Math.ceil(line.length / Math.max(4, (colPx[i] - 16) / 8))), 0);
      const rowPx = cells.map((r) => 16 + Math.max(1, ...r.map(linesOf)) * 20);
      const height = rowPx.reduce((h, v) => h + v, 0);
      let colors: TableColors | undefined;
      for (const k of a.colors ?? []) {
        const where = k.row !== undefined && k.column !== undefined ? { cell: [k.row, k.column] as [number, number] }
          : k.row !== undefined ? { row: k.row } : k.column !== undefined ? { col: k.column } : null;
        if (!where) throw new ToolError("Each color needs a row, a column, or both.");
        colors = withPaint(colors, where, { fill: k.fill, ink: k.text });
      }
      const t = makeElement("table", 0, 0, {
        width, height, cells, header: a.header ?? true, author: author(caller),
        ...(colWidths ? { colWidths } : {}), rowHeights: rowPx.map((v) => v / height),
        ...(a.style && a.style !== "plain" ? { style: a.style, ...(tableDesign(a.style).line ? { stroke: tableDesign(a.style).line } : {}) } : {}), ...(colors ? { colors } : {}),
      } as Partial<BoardElement>) as TableElement;
      return add(caller, a.board_id, framed([t], a.title), `a table with ${cells.length} rows`, { table: cells.length }, a);
    },
  },
  {
    name: "add_task_cards",
    title: "Add task cards",
    description: "Adds task cards to a board, each with a status (todo, doing, done, blocked), an optional due date and an optional assignee (a workspace member's name or email).",
    inputSchema: {
      type: "object",
      properties: {
        ...boardIdProp, ...titleProp, ...atProps,
        tasks: {
          type: "array", minItems: 1, maxItems: 30,
          items: {
            type: "object", required: ["title"], additionalProperties: false,
            properties: {
              title: str("What to do"),
              status: { type: "string", enum: ["todo", "doing", "done", "blocked"], description: "todo when left out" },
              due: str("Due date, YYYY-MM-DD"),
              assignee: str("A workspace member's name or email"),
            },
          },
        },
      },
      required: ["board_id", "tasks"], additionalProperties: false,
    },
    annotations: write,
    run: async (caller, args) => {
      const a = parse(TaskArgs, args);
      const board = await boardFor(caller, a.board_id, true);
      const members = (await db.workspaceMember.findMany({ where: { workspaceId: board.workspaceId }, select: { user: { select: { id: true, name: true, email: true, color: true } } } })).map((m) => m.user);
      const unknown: string[] = [];
      const find = (who: string | undefined) => {
        if (!who) return null;
        const w = who.toLowerCase();
        const m = members.find((u) => u.email.toLowerCase() === w) ?? members.find((u) => u.name.toLowerCase() === w)
          ?? (members.filter((u) => u.name.toLowerCase().includes(w)).length === 1 ? members.find((u) => u.name.toLowerCase().includes(w)) : undefined);
        if (!m) { unknown.push(who); return null; }
        return { id: m.id, name: m.name, color: m.color };
      };
      const cols = Math.min(3, a.tasks.length);
      const els = a.tasks.map((t, i) => makeElement("card", (i % cols) * 290, Math.floor(i / cols) * 150, {
        text: t.title, status: (t.status ?? "todo") as CardStatus, due: t.due ?? null, assignee: find(t.assignee), author: author(caller),
      } as Partial<CardElement>));
      const msg = await add(caller, board.id, framed(els, a.title), `${a.tasks.length} task card${a.tasks.length === 1 ? "" : "s"}`, { tasks: a.tasks.length }, a);
      return unknown.length ? `${msg}\nNot assigned, because nobody in the workspace matches: ${unknown.join(", ")}.` : msg;
    },
  },
  {
    name: "add_link",
    title: "Add a link card",
    description: "Adds a link card to a board. YouTube, Vimeo, Loom, Figma and Keystone links open inline on the board. A link to another Schema board (https://schematrace.app/board/<id>, with ?at=<frame id> for a frame) becomes a board link card that opens it.",
    inputSchema: {
      type: "object",
      properties: { ...boardIdProp, ...atProps, url: str("An https or http address"), title: str("Title shown on the card"), description: str("A line under the title") },
      required: ["board_id", "url"], additionalProperties: false,
    },
    annotations: write,
    run: async (caller, args) => {
      const a = parse(LinkArgs, args);
      const u = new URL(a.url);
      if (u.protocol !== "https:" && u.protocol !== "http:") throw new ToolError("Only http and https links can go on a board.");
      // A link to a Schema board becomes a board link card, which opens that board (or frame) in a tab.
      const ref = boardRefFromUrl(u.toString(), process.env.APP_URL);
      if (ref) {
        const { width, height } = BOARD_LINK_SIZE;
        const card = makeElement("embed", 0, 0, { width, height, url: "", stroke: "#0f8573", board: ref, author: author(caller) } as Partial<BoardElement>) as EmbedElement;
        return add(caller, a.board_id, [card], "a link to another board", { link: "board" }, a);
      }
      const e = makeElement("embed", 0, 0, { url: u.toString(), title: a.title, description: a.description, site: u.host, author: author(caller) } as Partial<BoardElement>) as EmbedElement;
      return add(caller, a.board_id, [e], `a link to ${u.host}`, { link: u.host }, a);
    },
  },
  {
    name: "add_image",
    title: "Add a picture",
    description: "Downloads a picture (PNG, JPEG or WebP) from a public web address and puts it on a board, with an optional caption. Use it for renders, references or diagrams made elsewhere.",
    inputSchema: {
      type: "object",
      properties: { ...boardIdProp, url: str("The picture's public address"), caption: str("Shown under the picture") },
      required: ["board_id", "url"], additionalProperties: false,
    },
    annotations: { ...write, openWorldHint: true },
    run: async (caller, args) => {
      const a = parse(ImageArgs, args);
      const board = await boardFor(caller, a.board_id, true);
      let bytes: Uint8Array;
      try {
        const { res } = await fetchPublic(new URL(a.url), { headers: { accept: "image/png, image/jpeg, image/webp", "user-agent": "Schema/1.0" }, timeoutMs: 15000 });
        if (!res.ok) { res.body?.cancel().catch(() => {}); throw new ToolError(`The address answered ${res.status}.`); }
        bytes = await readLimited(res, DB_MAX_BYTES);
      } catch (e) {
        if (e instanceof ToolError) throw e;
        throw new ToolError(e instanceof Error && e.message === "too big" ? `The picture is over ${DB_MAX_BYTES / 1024 / 1024} MB.` : "Couldn't download the picture. It has to be on the public internet.");
      }
      const size = imageSize(bytes);
      if (!size || size.width < 1 || size.height < 1) throw new ToolError("That address isn't a PNG, JPEG or WebP picture.");
      const aid = randomBytes(16).toString("hex");
      const bucket = mediaBucket();
      if (bucket) {
        await bucket.put(aid, bytes, { httpMetadata: { contentType: size.type } });
        await db.asset.create({ data: { id: aid, boardId: board.id, mimeType: size.type, storage: "r2", size: bytes.length }, select: { id: true } });
      } else {
        await createDbAsset(aid, board.id, size.type, bytes.length, bytes);
      }
      const h = Math.min(900, size.height), w = (size.width / size.height) * h;
      const el = makeElement("image", 0, 0, { width: w, height: h, fill: "transparent", stroke: "transparent", author: author(caller) }) as ImageElement;
      el.src = `/api/assets/${aid}`;
      if (a.caption) el.plan = { name: a.caption };
      await dropOnBoard(board.id, [el], caller.client);
      await audit(board.workspaceId, caller.user, "board.items_added", { type: "board", id: board.id, name: board.title }, { via: caller.client, pictures: 1 });
      return `Added the picture to “${board.title}”: ${boardUrl(board.id)}`;
    },
  },
  {
    name: "list_comments",
    title: "List comments",
    description: "Lists the comment threads on a board, oldest first, with who wrote each comment, its replies, and the item it sits on when there is one. Resolved threads are left out unless include_resolved is true.",
    inputSchema: { type: "object", properties: { ...boardIdProp, include_resolved: { type: "boolean" } }, required: ["board_id"], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
    run: async (caller, args) => {
      const a = parse(CommentsArgs, args);
      const board = await boardFor(caller, a.board_id, false);
      const threads = await db.comment.findMany({
        where: { boardId: board.id, parentId: null, ...(a.include_resolved ? {} : { resolved: false }) },
        orderBy: { createdAt: "asc" }, take: 100,
        include: { author: { select: { name: true } }, replies: { orderBy: { createdAt: "asc" }, include: { author: { select: { name: true } } } } },
      });
      if (!threads.length) return `No ${a.include_resolved ? "" : "open "}comments on “${board.title}”.`;
      return threads.map((c) => [
        `- [comment ${c.id}${c.resolved ? ", resolved" : ""}] ${c.author.name} (${c.createdAt.toISOString().slice(0, 10)}): ${c.body}`,
        ...c.replies.map((r) => `  - ${r.author.name} (${r.createdAt.toISOString().slice(0, 10)}): ${r.body}`),
      ].join("\n")).join("\n");
    },
  },
  {
    name: "add_comment",
    title: "Add a comment",
    description: "Comments on a board as you, pinned on an item (item_id from read_board) or at the top left of the board, or replies to a comment thread (reply_to from list_comments).",
    inputSchema: {
      type: "object",
      properties: { ...boardIdProp, text: str("The comment"), item_id: str("Pin it on this item"), reply_to: str("Reply to this comment thread") },
      required: ["board_id", "text"], additionalProperties: false,
    },
    annotations: write,
    run: async (caller, args) => {
      const a = parse(CommentArgs, args);
      const board = await boardFor(caller, a.board_id, false);
      let x = 0, y = 0;
      if (a.reply_to) {
        const parent = await db.comment.findFirst({ where: { id: a.reply_to, boardId: board.id, parentId: null } });
        if (!parent) throw new ToolError("There's no comment thread with that id on this board. Use list_comments.");
        x = parent.x; y = parent.y;
      } else if (a.item_id) {
        const doc = new Y.Doc();
        const content = await savedContent(board.id);
        if (content) Y.applyUpdate(doc, content);
        const el = elementsMap(doc).get(a.item_id);
        doc.destroy();
        if (!el) throw new ToolError("There's no item with that id on this board. Use read_board.");
        x = el.x + el.width; y = el.y;
      }
      const c = await db.comment.create({ data: { boardId: board.id, authorId: caller.user.id, parentId: a.reply_to ?? null, x, y, body: a.text } });
      return `${a.reply_to ? "Replied" : "Commented"} on “${board.title}” (comment ${c.id}): ${boardUrl(board.id)}`;
    },
  },
];
