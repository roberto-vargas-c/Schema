import { db } from "./db";
import { memberScope, visibleBoardsWhere, type MemberScope } from "./permissions";

/** A board in the "Open a board" and "Link another board" lists. `version` is when it last changed (for its picture). */
export type BoardToOpen = { id: string; title: string; folder: string | null; cover: string | null; version: number };

/** At most this many boards are listed; searching finds the rest. */
export const BOARDS_TO_OPEN_MAX = 50;

/**
 * Boards a person can open in a workspace: the most recently changed first, or those whose title contains `query`. Null when
 * they aren't a member of it.
 */
export async function listBoardsToOpen(userId: string, workspaceId: string, query: string): Promise<BoardToOpen[] | null> {
  const scope = await memberScope(userId, workspaceId);
  if (!scope) return null;
  return boardsIn(workspaceId, scope, query, BOARDS_TO_OPEN_MAX);
}

async function boardsIn(workspaceId: string, scope: MemberScope, query: string, take: number): Promise<BoardToOpen[]> {
  const q = query.trim().slice(0, 100);
  const boards = await db.board.findMany({
    where: { workspaceId, ...visibleBoardsWhere(scope), ...(q ? { title: { contains: q, mode: "insensitive" as const } } : {}) },
    orderBy: { updatedAt: "desc" },
    take,
    select: { id: true, title: true, cover: true, updatedAt: true, folder: { select: { name: true } } },
  });
  return boards.map((b) => ({ id: b.id, title: b.title, folder: b.folder?.name ?? null, cover: b.cover ?? null, version: b.updatedAt.getTime() }));
}

/** The boards of one other workspace the person belongs to. */
export type WorkspaceBoards = { workspace: { id: string; name: string }; boards: BoardToOpen[] };

/** At most this many other workspaces are looked in, and this many boards listed from each; searching finds the rest. */
const OTHER_WORKSPACES_MAX = 20, BOARDS_PER_OTHER_WORKSPACE = 20;

/**
 * The boards the person can open in the other workspaces they belong to (all but `exceptWorkspaceId`), by workspace name, for
 * "Link another board". Workspaces with no board to show are left out.
 */
export async function listBoardsElsewhere(userId: string, exceptWorkspaceId: string, query: string): Promise<WorkspaceBoards[]> {
  const memberships = await db.workspaceMember.findMany({
    where: { userId, workspaceId: { not: exceptWorkspaceId } },
    orderBy: { workspace: { name: "asc" } },
    take: OTHER_WORKSPACES_MAX,
    select: { workspace: { select: { id: true, name: true } } },
  });
  const groups = await Promise.all(memberships.map(async ({ workspace }) => {
    const scope = await memberScope(userId, workspace.id);
    return { workspace, boards: scope ? await boardsIn(workspace.id, scope, query, BOARDS_PER_OTHER_WORKSPACE) : [] };
  }));
  return groups.filter((g) => g.boards.length);
}
