// What the chat in the AI panel may do on its board. The chat uses the tools of Schema's MCP server (src/lib/mcpServer),
// narrowed to the board the chat is on: the model never names a board, and can't reach another one.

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
