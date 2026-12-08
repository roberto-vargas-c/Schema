import { db } from "@/lib/db";
import { aiEnabled } from "@/lib/ai";
import { atLeast } from "@/lib/permissions";
import { loadWorkspace } from "@/lib/workspace";
import { MAX_MCP_SERVERS } from "@/lib/mcp";
import { McpConnections, type McpServerRow } from "@/components/McpConnections";

export const metadata = { title: "MCP connections" };

/** MCP connections: the MCP servers this workspace connected, whose tools AI assist can use on its boards. */
export default async function McpPage({ params }: { params: Promise<{ wid: string }> }) {
  const { wid } = await params;
  const { role } = await loadWorkspace(wid);
  const rows = await db.mcpServer.findMany({ where: { workspaceId: wid }, orderBy: { createdAt: "asc" } });
  const servers: McpServerRow[] = rows.map((r) => ({
    id: r.id, name: r.name, url: r.url, tokenHint: r.tokenHint, enabled: r.enabled, tools: r.tools,
    checkedAt: r.checkedAt?.toISOString() ?? null, lastError: r.lastError,
  }));
  return <McpConnections wid={wid} canManage={atLeast(role, "ADMIN")} aiReady={aiEnabled()} servers={servers} max={MAX_MCP_SERVERS} />;
}
