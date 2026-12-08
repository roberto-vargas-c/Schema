// AI tools that can connect to Schema's MCP server, for the gallery on Workspace → MCP connections. Each has the steps to add
// the server; "{url}" in a step or a code block is replaced with the server's address. Checked against each tool's docs in
// December 2026. Every one signs in through Schema's consent page (OAuth), so nobody pastes a token.

export type ClientStep = string | { code: string; label?: string };

export type McpClientGuide = {
  id: string;
  name: string;
  by: string;
  /** Two letters on a colored badge; no logos, so nothing here needs a brand's artwork. */
  mark: string;
  color: string;
  blurb: string;
  steps: ClientStep[];
  docs?: string;
};

export const MCP_CLIENT_GUIDES: McpClientGuide[] = [
  {
    id: "claude", name: "Claude", by: "Anthropic", mark: "Cl", color: "#d97757",
    blurb: "Summarize boards, turn a chat into sticky notes, and draft flowcharts and mind maps.",
    steps: [
      "In Claude, open Customize → Connectors and click Add custom connector.",
      "Paste the server address and click Add:",
      { code: "{url}" },
      "Click Connect, then Allow on the Schema page that opens.",
      "On a Team or Enterprise plan, an Owner adds it once under Organization settings → Connectors, and each member clicks Connect.",
    ],
    docs: "https://claude.com/docs/connectors/custom/add-unlisted",
  },
  {
    id: "chatgpt", name: "ChatGPT", by: "OpenAI", mark: "GP", color: "#10a37f",
    blurb: "Turn a conversation into sticky notes, frames, tables and task cards.",
    steps: [
      "On chatgpt.com, open Plugins, click +, then Add custom MCP server.",
      "Give it the name Schema and paste the Server URL:",
      { code: "{url}" },
      "Choose OAuth for authentication, accept the warning and click Create as a plugin.",
      "Install the plugin, then click Allow on the Schema page that opens.",
    ],
    docs: "https://developers.openai.com/api/docs/guides/custom-mcp-server",
  },
  {
    id: "claude-code", name: "Claude Code", by: "Anthropic", mark: "CC", color: "#c96442",
    blurb: "Read briefs and room schedules from your boards while you code, and post notes back.",
    steps: [
      "In a terminal, run:",
      { code: "claude mcp add --transport http schema {url}" },
      "In Claude Code, type /mcp, pick schema and sign in. A browser opens the Schema page; click Allow.",
    ],
    docs: "https://code.claude.com/docs/en/mcp-quickstart",
  },
  {
    id: "codex", name: "Codex", by: "OpenAI", mark: "Cx", color: "#0f0f0f",
    blurb: "Build from the specs and flows on your boards, from the Codex CLI or IDE extension.",
    steps: [
      "In a terminal, run:",
      { code: "codex mcp add schema --url {url}\ncodex mcp login schema" },
      "Click Allow on the Schema page that opens.",
      "Or, instead of the first command, add it to ~/.codex/config.toml and run codex mcp login schema:",
      { code: "[mcp_servers.schema]\nurl = \"{url}\"", label: "config.toml" },
    ],
    docs: "https://developers.openai.com/codex/mcp",
  },
  {
    id: "cursor", name: "Cursor", by: "Grok Build", mark: "Cu", color: "#1f2937",
    blurb: "Build from specs and diagrams on your board, and write decisions back to it.",
    steps: [
      "Add this to ~/.cursor/mcp.json (all projects) or .cursor/mcp.json in a project:",
      { code: "{\n  \"mcpServers\": {\n    \"schema\": { \"url\": \"{url}\" }\n  }\n}", label: "mcp.json" },
      "Open the MCP section of Cursor's settings, sign in to schema when it asks, then click Allow on the Schema page.",
    ],
    docs: "https://cursor.com/docs/mcp",
  },
  {
    id: "vscode", name: "VS Code", by: "Microsoft", mark: "VS", color: "#0078d4",
    blurb: "Use boards as context in Copilot's agent mode.",
    steps: [
      "Add this to .vscode/mcp.json in your project (or run MCP: Open User Configuration for all projects):",
      { code: "{\n  \"servers\": {\n    \"schema\": { \"type\": \"http\", \"url\": \"{url}\" }\n  }\n}", label: "mcp.json" },
      "Click Start above the server in mcp.json, then Allow on the Schema page.",
    ],
    docs: "https://code.visualstudio.com/docs/agents/reference/mcp-configuration",
  },
  {
    id: "gemini-cli", name: "Gemini CLI", by: "Google", mark: "Ge", color: "#4285f4",
    blurb: "Work with boards from the Gemini CLI.",
    steps: [
      "In a terminal, run:",
      { code: "gemini mcp add --transport http schema {url}" },
      "In Gemini CLI, run /mcp auth schema. A browser opens the Schema page; click Allow.",
    ],
  },
  {
    id: "windsurf", name: "Windsurf", by: "Cognition", mark: "Ws", color: "#0b8f73",
    blurb: "Pull board specs into Cascade.",
    steps: [
      "In Cascade, open the MCP menu and choose Open MCP config file, then add:",
      { code: "{\n  \"mcpServers\": {\n    \"schema\": { \"serverUrl\": \"{url}\" }\n  }\n}", label: "mcp_config.json" },
      "Press refresh, then Allow on the Schema page that opens.",
    ],
    docs: "https://docs.windsurf.com/plugins/cascade/mcp",
  },
  {
    id: "kiro", name: "Kiro", by: "AWS", mark: "Ki", color: "#7b3fe4",
    blurb: "Turn board specs into Kiro specs, in the IDE or the Kiro CLI.",
    steps: [
      "Add this to .kiro/settings/mcp.json in a project, or ~/.kiro/settings/mcp.json for all of them:",
      { code: "{\n  \"mcpServers\": {\n    \"schema\": { \"url\": \"{url}\" }\n  }\n}", label: "mcp.json" },
      "Kiro opens the Schema page to sign in; click Allow.",
    ],
    docs: "https://kiro.dev/docs/mcp/configuration/",
  },
  {
    id: "other", name: "Any MCP client", by: "Other tools", mark: "+", color: "#64748b",
    blurb: "Microsoft Copilot, Lovable, Replit, Amazon Q and any tool that supports remote MCP servers with OAuth sign-in.",
    steps: [
      "Add a remote MCP server (Streamable HTTP) with this address:",
      { code: "{url}" },
      "Choose OAuth sign-in if the tool asks. Schema supports dynamic client registration and client metadata documents, so there's no client ID to set up.",
      "Click Allow on the Schema page that opens.",
    ],
  },
];
