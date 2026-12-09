import { db } from "@/lib/db";
import { aiEnabled } from "@/lib/ai";
import { atLeast } from "@/lib/permissions";
import { loadWorkspace } from "@/lib/workspace";
import { MAX_MCP_SERVERS } from "@/lib/mcp";
import { mcpResource } from "@/lib/mcpServer/oauth";
import { McpConnections, type McpServerRow, type McpGrantRow } from "@/components/McpConnections";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("MCP connections") };
}

/**
 * MCP connections: the MCP servers this workspace connected, whose tools AI assist can use on its boards, and the AI
 * assistants the viewer connected to Schema's own MCP server.
 */
export default async function McpPage({ params }: { params: Promise<{ wid: string }> }) {
  const { wid } = await params;
  const { user, role } = await loadWorkspace(wid);
  const [rows, grantRows] = await Promise.all([
    db.mcpServer.findMany({ where: { workspaceId: wid }, orderBy: { createdAt: "asc" } }),
    db.mcpGrant.findMany({ where: { userId: user.id }, include: { client: { select: { name: true, redirectUris: true } } }, orderBy: { createdAt: "desc" } }),
  ]);
  const grants: McpGrantRow[] = grantRows.map((g) => ({
    id: g.id, name: g.client.name, host: hostOf(g.client.redirectUris[0]),
    createdAt: g.createdAt.toISOString(), lastUsedAt: g.lastUsedAt?.toISOString() ?? null,
  }));
  const servers: McpServerRow[] = rows.map((r) => ({
    id: r.id, name: r.name, url: r.url, tokenHint: r.tokenHint, enabled: r.enabled, tools: r.tools,
    checkedAt: r.checkedAt?.toISOString() ?? null, lastError: r.lastError,
  }));
  return (
    <McpConnections wid={wid} canManage={atLeast(role, "ADMIN")} aiReady={aiEnabled()} servers={servers} max={MAX_MCP_SERVERS}
      serverUrl={mcpResource()} grants={grants} />
  );
}

const hostOf = (u: string | undefined) => { try { return u ? new URL(u).host : ""; } catch { return ""; } };
