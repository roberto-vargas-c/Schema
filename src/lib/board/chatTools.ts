// What the chat in the AI panel may do on its board. The chat uses the tools of Schema's MCP server (src/lib/mcpServer),
// narrowed to the board the chat is on: the model never names a board, and can't reach another one.

import type { WebSource } from "./research";

/** MCP tools the chat doesn't get: they are about other boards, or make new ones. */
export const NOT_IN_CHAT = new Set(["list_boards", "search_boards", "create_board", "list_templates"]);

type Schema = { properties?: Record<string, unknown>; required?: string[]; [k: string]: unknown };

/** A tool's input schema without its board_id: the chat fills that in itself. */
export function withoutBoardId(schema: Record<string, unknown>): Record<string, unknown> {
  const s = schema as Schema;
  const { board_id: _board, ...properties } = s.properties ?? {};
  void _board;
  return { ...s, properties, ...(s.required ? { required: s.required.filter((k) => k !== "board_id") } : {}) };
}

/** The model's arguments for a tool, on this board whatever it wrote. */
export function onBoard(input: unknown, boardId: string): Record<string, unknown> {
  return { ...(input && typeof input === "object" && !Array.isArray(input) ? input : {}), board_id: boardId };
}

/** Where a tool says it put what it added ("… at (1200, -40): …"), to show it to the person; null when it added nothing. */
export function placedAt(result: string): { x: number; y: number } | null {
  const m = result.match(/ at \((-?\d+), (-?\d+)\)/);
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
}

/** The two ways an answer in the chat can be turned into board items with one click. */
export const CONVERT = {
  table: { tool: "add_table", ask: "a table (add_table): find the rows and columns in the text, give the columns a header row, and keep every figure as it is written. Put a section's name in its own first column rather than in a row of its own when the text has sections" },
  notes: { tool: "add_sticky_notes", ask: "sticky notes (add_sticky_notes): one note per point, each a few words to a sentence, with a short frame title" },
} as const;
export type ConvertTo = keyof typeof CONVERT;

/** What the chat says while a reply is on its way, by the tool Claude started on ("mcp": a connection's tool, "web_search" and "web_fetch": research, "reply": the closing answer). English messages, translated where shown. */
export const STEP_LABELS: Record<string, string> = {
  read_board: "Reading the board…", get_items: "Looking at items…", list_comments: "Reading comments…",
  add_shapes: "Drawing shapes…", add_table: "Making a table…", add_sticky_notes: "Writing sticky notes…", add_text: "Writing text…",
  add_flowchart: "Drawing a flowchart…", add_mind_map: "Drawing a mind map…", add_task_cards: "Making task cards…",
  add_calendar: "Setting up a calendar…", put_on_calendar: "Putting items on the calendar…", add_frames: "Adding frames…",
  add_stickers: "Adding stickers…", add_connectors: "Connecting items…", add_link: "Adding a link…", add_image: "Adding a picture…",
  add_widget: "Building a widget…", update_widget: "Changing the widget…", get_widget_code: "Reading the widget's code…",
  add_comment: "Writing a comment…", move_items: "Moving items…", update_items: "Editing items…", delete_items: "Deleting items…",
  web_search: "Searching the web…", web_fetch: "Reading a page…",
  mcp: "Checking your connections…", reply: "Writing the answer…",
};
/** The label for a step; a tool without one of its own is "Working on the board…". */
export const stepLabel = (tool: string) => (Object.hasOwn(STEP_LABELS, tool) ? STEP_LABELS[tool] : "Working on the board…");

/** One line of the chat's reply stream (newline-delimited JSON): steps while it works, then the reply or an error. */
export type ChatLine =
  | { step: string }
  | { ping: 1 }
  | { done: { reply: string; sources: string[]; actions: string[]; placed: { x: number; y: number } | null; /** The web pages the reply drew on. */ links?: WebSource[]; /** Widgets the reply made or changed, to start for the person who asked. */ widgets?: { id: string; key: string }[] } }
  | { error: string };

/** Reads the chat's reply stream: calls onStep for each step and returns the reply; throws the stream's error. */
export async function readChatStream(body: ReadableStream<Uint8Array>, onStep: (tool: string) => void) {
  const reader = body.getReader(), dec = new TextDecoder();
  let buf = "";
  let done: Extract<ChatLine, { done: unknown }>["done"] | null = null;
  const line = (l: string) => {
    if (!l.trim()) return;
    let m: ChatLine;
    try { m = JSON.parse(l); } catch { return; }
    if ("step" in m) onStep(m.step);
    else if ("error" in m) throw new ChatStreamError(m.error);
    else if ("done" in m) done = m.done;
  };
  for (;;) {
    const r = await reader.read();
    buf += dec.decode(r.value ?? new Uint8Array(), { stream: !r.done });
    const lines = buf.split("\n");
    buf = r.done ? "" : lines.pop()!;
    for (const l of lines) line(l);
    if (r.done) break;
  }
  return done;
}
/** An error the server sent in the stream, already worded for the person. */
export class ChatStreamError extends Error {}
