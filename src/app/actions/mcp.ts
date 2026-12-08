"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { atLeast, workspaceRole } from "@/lib/permissions";
import { audit } from "@/lib/audit";
import { open, seal } from "@/lib/auth/secretBox";
import { MAX_MCP_SERVERS, McpError, parseMcpUrl, probeMcpServer } from "@/lib/mcp";
import type { FormState } from "@/app/actions/auth";

async function requireAdmin(workspaceId: string) {
  const user = await requireUser();
  if (!atLeast(await workspaceRole(user.id, workspaceId), "ADMIN")) throw new Error("Only workspace admins can change MCP connections");
  return user;
}

const page = (wid: string) => revalidatePath(`/w/${wid}/mcp`);

/** Runs the check and keeps what it found (or why it failed) on the server's row. */
async function check(id: string, url: string, token: string | null) {
  try {
    const { tools } = await probeMcpServer(url, token);
    await db.mcpServer.update({ where: { id }, data: { tools, checkedAt: new Date(), lastError: null } });
    return { ok: true as const, tools };
  } catch (e) {
    const message = e instanceof McpError ? e.message : "Couldn't reach the server.";
    await db.mcpServer.update({ where: { id }, data: { checkedAt: new Date(), lastError: message } });
    return { ok: false as const, error: message };
  }
}

const AddForm = z.object({
  name: z.string().trim().min(1, "Give it a name").max(60, "Keep the name under 60 characters"),
  url: z.string().trim().min(1, "Paste the server's address").max(2000),
  token: z.string().trim().max(4000).optional(),
});

/** Adds an MCP server to the workspace, then checks it. It's kept even when the check fails, so it can be fixed and tested again. */
export async function addMcpServer(workspaceId: string, _: FormState, form: FormData): Promise<FormState> {
  const user = await requireAdmin(workspaceId);
  const parsed = AddForm.safeParse({ name: form.get("name"), url: form.get("url"), token: form.get("token") || undefined });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form" };
  const where = parseMcpUrl(parsed.data.url);
  if ("error" in where) return { error: where.error };
  const count = await db.mcpServer.count({ where: { workspaceId } });
  if (count >= MAX_MCP_SERVERS) return { error: `A workspace can connect up to ${MAX_MCP_SERVERS} MCP servers. Remove one first.` };
  if (await db.mcpServer.findFirst({ where: { workspaceId, url: where.url }, select: { id: true } })) {
    return { error: "That server is already connected." };
  }
  const token = parsed.data.token || null;
  const row = await db.mcpServer.create({
    data: {
      workspaceId, name: parsed.data.name, url: where.url, createdById: user.id,
      tokenEnc: token ? seal(token) : null, tokenHint: token ? token.slice(-4) : null,
    },
  });
  await audit(workspaceId, user, "mcp.added", { type: "mcp", id: row.id, name: row.name }, { url: where.url });
  const result = await check(row.id, where.url, token);
  page(workspaceId);
  return result.ok
    ? { ok: `Connected ${row.name}: ${result.tools.length} tool${result.tools.length === 1 ? "" : "s"}.` }
    : { error: `Added ${row.name}, but the check failed: ${result.error}` };
}

async function rowFor(workspaceId: string, id: string) {
  const row = await db.mcpServer.findFirst({ where: { id, workspaceId } });
  if (!row) throw new Error("That MCP server isn't in this workspace");
  return row;
}

/** Checks a server again and refreshes its list of tools. */
export async function testMcpServer(workspaceId: string, id: string) {
  await requireAdmin(workspaceId);
  const row = await rowFor(workspaceId, id);
  let token: string | null = null;
  try { token = row.tokenEnc ? open(row.tokenEnc) : null; } catch { return { ok: false as const, error: "The saved token can't be read any more. Remove the server and add it again." }; }
  const result = await check(row.id, row.url, token);
  page(workspaceId);
  return result;
}

/** Turns a server on or off for AI assist without forgetting it. */
export async function setMcpServerEnabled(workspaceId: string, id: string, enabled: boolean) {
  const user = await requireAdmin(workspaceId);
  const row = await rowFor(workspaceId, id);
  if (row.enabled === enabled) return;
  await db.mcpServer.update({ where: { id: row.id }, data: { enabled } });
  await audit(workspaceId, user, enabled ? "mcp.enabled" : "mcp.disabled", { type: "mcp", id: row.id, name: row.name });
  page(workspaceId);
}

/** Replaces or clears a server's access token, then checks it again. */
export async function setMcpServerToken(workspaceId: string, id: string, token: string) {
  const user = await requireAdmin(workspaceId);
  const row = await rowFor(workspaceId, id);
  const t = token.trim().slice(0, 4000) || null;
  await db.mcpServer.update({ where: { id: row.id }, data: { tokenEnc: t ? seal(t) : null, tokenHint: t ? t.slice(-4) : null } });
  await audit(workspaceId, user, "mcp.token_changed", { type: "mcp", id: row.id, name: row.name });
  const result = await check(row.id, row.url, t);
  page(workspaceId);
  return result;
}

/** Disconnects a server and forgets its token. */
export async function removeMcpServer(workspaceId: string, id: string) {
  const user = await requireAdmin(workspaceId);
  const row = await rowFor(workspaceId, id);
  await db.mcpServer.delete({ where: { id: row.id } });
  await audit(workspaceId, user, "mcp.removed", { type: "mcp", id: row.id, name: row.name });
  page(workspaceId);
}
