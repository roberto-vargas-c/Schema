import "server-only";
import { assertPublic, readLimited } from "@/lib/safeFetch";

// MCP servers a workspace connects (Workspace → MCP connections). Schema talks to them in two places:
// - here, to check a server when it's added or tested: the MCP handshake over Streamable HTTP, then tools/list;
// - in AI assist, which hands the workspace's servers to Claude through Anthropic's MCP connector (src/lib/ai.ts),
//   so Anthropic, not Schema, calls their tools while answering.
// Both need an https address on the public internet. Checks here go through the same guard as link previews
// (public IPs only, no redirects), so a server address can't be used to reach the server's own network.

/** How many MCP servers one workspace can connect. */
export const MAX_MCP_SERVERS = 10;

const PROTOCOL_VERSION = "2025-06-18";
const LIMIT = 512 * 1024;

export class McpError extends Error {}

/** A cleaned-up MCP server address, or an error message for the form. */
export function parseMcpUrl(raw: string): { url: string } | { error: string } {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return { error: "That isn't a web address. It looks like https://example.com/mcp" }; }
  if (u.protocol !== "https:") return { error: "The address has to start with https://" };
  if (u.username || u.password) return { error: "Put the access token in its own field, not in the address" };
  u.hash = "";
  return { url: u.toString() };
}

/** The name Claude sees for a server: lowercase letters, digits, - and _, unique within one request. */
export function connectorName(name: string, i: number) {
  const slug = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  return `${slug || "server"}_${i + 1}`;
}

type RpcResult = { result?: Record<string, unknown>; error?: { message?: string } };

/** The JSON-RPC answer with this id, from a JSON body or an event stream. */
function pickAnswer(body: string, contentType: string, id: number): RpcResult | null {
  const candidates: unknown[] = [];
  if (contentType.includes("text/event-stream")) {
    for (const event of body.split(/\r?\n\r?\n/)) {
      const data = event.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
      if (data) { try { candidates.push(JSON.parse(data)); } catch { /* not JSON */ } }
    }
  } else {
    try { const v = JSON.parse(body); candidates.push(...(Array.isArray(v) ? v : [v])); } catch { /* not JSON */ }
  }
  for (const c of candidates) {
    if (c && typeof c === "object" && (c as { id?: unknown }).id === id) return c as RpcResult;
  }
  return null;
}

async function post(url: string, token: string | null, session: string | null, message: Record<string, unknown>) {
  const u = new URL(url);
  await assertPublic(u).catch(() => { throw new McpError("That address isn't on the public internet."); });
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    "user-agent": "Schema-MCP-Check/1.0",
  };
  if (token) headers.authorization = `Bearer ${token}`;
  if (session) { headers["mcp-session-id"] = session; headers["mcp-protocol-version"] = PROTOCOL_VERSION; }
  let res: Response;
  try {
    res = await fetch(u, { method: "POST", redirect: "manual", headers, body: JSON.stringify(message), signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new McpError("The server didn't answer within 10 seconds.");
  }
  if (res.status >= 300 && res.status < 400) {
    res.body?.cancel().catch(() => {});
    throw new McpError("The server sent us to another address. Use the address it redirects to.");
  }
  if (res.status === 401 || res.status === 403) {
    res.body?.cancel().catch(() => {});
    throw new McpError(token ? "The server didn't accept the access token." : "The server asks for sign-in. Add an access token.");
  }
  if (res.status === 404 || res.status === 405) {
    res.body?.cancel().catch(() => {});
    throw new McpError("No MCP server answered at that address. Check the path (it often ends in /mcp).");
  }
  return res;
}

async function call(url: string, token: string | null, session: string | null, id: number, method: string, params: Record<string, unknown>) {
  const res = await post(url, token, session, { jsonrpc: "2.0", id, method, params });
  if (!res.ok) { res.body?.cancel().catch(() => {}); throw new McpError(`The server answered with an error (${res.status}).`); }
  let body: string;
  try { body = new TextDecoder().decode(await readLimited(res, LIMIT)); } catch { throw new McpError("The server's answer was too large."); }
  const answer = pickAnswer(body, res.headers.get("content-type") ?? "", id);
  if (!answer) throw new McpError("The server didn't answer like an MCP server.");
  if (answer.error) throw new McpError(`The server said: ${String(answer.error.message ?? "error").slice(0, 200)}`);
  return { result: answer.result ?? {}, session: res.headers.get("mcp-session-id") ?? session };
}

/**
 * Checks an MCP server: the initialize handshake, then its tools. Returns the server's own name and its tool names;
 * throws McpError with a message for people when something is wrong.
 */
export async function probeMcpServer(url: string, token: string | null): Promise<{ serverName: string | null; tools: string[] }> {
  const init = await call(url, token, null, 1, "initialize", {
    protocolVersion: PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: "Schema", version: "1.0" },
  });
  const session = init.session;
  const info = init.result.serverInfo as { name?: unknown } | undefined;
  // Tell the server we're ready; servers answer 202 with no body.
  const note = await post(url, token, session, { jsonrpc: "2.0", method: "notifications/initialized" });
  note.body?.cancel().catch(() => {});

  const tools: string[] = [];
  let cursor: string | undefined;
  for (let page = 0, id = 2; page < 5; page++, id++) {
    const r = await call(url, token, session, id, "tools/list", cursor ? { cursor } : {});
    const list = Array.isArray(r.result.tools) ? r.result.tools as { name?: unknown }[] : [];
    for (const t of list) if (typeof t.name === "string") tools.push(t.name.slice(0, 100));
    cursor = typeof r.result.nextCursor === "string" ? r.result.nextCursor : undefined;
    if (!cursor) break;
  }
  if (session) {
    // End the session; best effort.
    fetch(url, { method: "DELETE", redirect: "manual", headers: { "mcp-session-id": session, ...(token ? { authorization: `Bearer ${token}` } : {}) }, signal: AbortSignal.timeout(3000) })
      .then((r) => r.body?.cancel()).catch(() => {});
  }
  return { serverName: typeof info?.name === "string" ? info.name.slice(0, 100) : null, tools: tools.slice(0, 200) };
}
