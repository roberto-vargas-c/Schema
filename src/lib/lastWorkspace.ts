import "server-only";
import { cookies } from "next/headers";
import { db } from "./db";
import { LAST_WORKSPACE_COOKIE, readLastWorkspaceCookie } from "./lastWorkspaceCookie";

/**
 * Saves the workspace a person is in, so /w reopens it next time, on any device. Writes only when it changed,
 * and never fails the page it is called from.
 */
export async function rememberWorkspace(userId: string, workspaceId: string) {
  try {
    await db.user.updateMany({
      where: { id: userId, OR: [{ lastWorkspaceId: null }, { lastWorkspaceId: { not: workspaceId } }] },
      data: { lastWorkspaceId: workspaceId },
    });
  } catch (e) {
    console.error("Could not remember the last workspace", e);
  }
}

/**
 * The workspace to open for a person who lands on /w: the one they were last in (saved on the server, else on
 * this browser) if they are still a member of it, otherwise the first workspace they joined. Null when they
 * belong to none.
 */
export async function workspaceToOpen(userId: string): Promise<string | null> {
  const [row, jar] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { lastWorkspaceId: true } }).catch(() => null),
    cookies(),
  ]);
  const local = readLastWorkspaceCookie(jar.get(LAST_WORKSPACE_COOKIE)?.value, userId);
  const candidates = [...new Set([row?.lastWorkspaceId, local].filter((x): x is string => !!x))];
  if (candidates.length) {
    const found = await db.workspaceMember.findMany({
      where: { userId, workspaceId: { in: candidates } },
      select: { workspaceId: true },
    });
    const ok = new Set(found.map((m) => m.workspaceId));
    const pick = candidates.find((c) => ok.has(c));
    if (pick) return pick;
  }
  const first = await db.workspaceMember.findFirst({ where: { userId }, orderBy: { createdAt: "asc" }, select: { workspaceId: true } });
  return first?.workspaceId ?? null;
}
