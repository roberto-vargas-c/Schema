import { db } from "./db";
import { memberScope, visibleBoardsWhere } from "./permissions";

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
  const q = query.trim().slice(0, 100);
  const boards = await db.board.findMany({
    where: { workspaceId, ...visibleBoardsWhere(scope), ...(q ? { title: { contains: q, mode: "insensitive" as const } } : {}) },
    orderBy: { updatedAt: "desc" },
    take: BOARDS_TO_OPEN_MAX,
    select: { id: true, title: true, cover: true, updatedAt: true, folder: { select: { name: true } } },
  });
  return boards.map((b) => ({ id: b.id, title: b.title, folder: b.folder?.name ?? null, cover: b.cover ?? null, version: b.updatedAt.getTime() }));
}
