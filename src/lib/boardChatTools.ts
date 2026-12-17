import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { TOOLS as BASE_TOOLS, ToolError, type Caller } from "@/lib/mcpServer/tools";
import { MORE_TOOLS } from "@/lib/mcpServer/moreTools";
import { EDIT_TOOLS } from "@/lib/mcpServer/editTools";
import { PLACE_TOOLS } from "@/lib/mcpServer/placeTools";
import { WIDGET_TOOLS } from "@/lib/mcpServer/widgetTools";
import { NOT_IN_CHAT, onBoard, placedAt, withoutBoardId } from "@/lib/board/chatTools";

// The board tools the chat in the AI panel hands to Claude: the MCP server's own, on the chat's board only. They run as
// the person chatting, through the board's live room, so what Claude adds or changes shows up while it answers.

// The widget tools are the chat's alone for now: there the code is written for the person asking, who sees it arrive.
const ALL = [...BASE_TOOLS, ...MORE_TOOLS, ...PLACE_TOOLS, ...EDIT_TOOLS, ...WIDGET_TOOLS].filter((t) => !NOT_IN_CHAT.has(t.name));

export type BoardTools = {
  defs: Anthropic.Beta.BetaTool[];
  /** Runs one tool call and returns what to tell the model. */
  run: (name: string, input: unknown) => Promise<{ text: string; ok: boolean; /** Whether it changed the board. */ changed: boolean; title: string; at: { x: number; y: number } | null }>;
};

/** The chat's tools for one board and person; with `only`, just those tools. */
export function boardTools(boardId: string, user: Caller["user"], only?: string[]): BoardTools {
  const tools = only ? ALL.filter((t) => only.includes(t.name)) : ALL;
  const caller: Caller = { user, client: "Claude" };
  return {
    defs: tools.map((t) => ({ name: t.name, description: t.description, input_schema: withoutBoardId(t.inputSchema) as Anthropic.Beta.BetaTool["input_schema"] })),
    run: async (name, input) => {
      const tool = tools.find((t) => t.name === name);
      if (!tool) return { text: `There is no tool “${name}”.`, ok: false, changed: false, title: name, at: null };
      try {
        const text = await tool.run(caller, onBoard(input, boardId));
        const changed = !tool.annotations.readOnlyHint;
        return { text, ok: true, changed, title: tool.title, at: changed ? placedAt(text) : null };
      } catch (e) {
        if (e instanceof ToolError) return { text: e.message, ok: false, changed: false, title: tool.title, at: null };
        console.error("[ai chat tool]", name, e);
        return { text: "The board couldn't be reached. Try again.", ok: false, changed: false, title: tool.title, at: null };
      }
    },
  };
}
