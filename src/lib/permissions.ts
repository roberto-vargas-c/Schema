import { WorkspaceRole, type Board, type Prisma } from "@prisma/client";
import { db } from "./db";

export const ROLE_RANK: Record<WorkspaceRole, number> = { VIEWER: 0, MEMBER: 1, ADMIN: 2, OWNER: 3 };

export function atLeast(role: WorkspaceRole | null | undefined, min: WorkspaceRole) {
  return !!role && ROLE_RANK[role] >= ROLE_RANK[min];
}

export async function workspaceRole(userId: string, workspaceId: string) {
  const m = await db.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    select: { role: true },
  });
  return m?.role ?? null;
}

/**
 * What decides which boards a member opens in one workspace:
 * - admins and owners open every board;
 * - everyone opens the boards they made;
 * - team boards open to the team's members;
 * - boards shared with the whole workspace open to everyone, unless the member is `restricted` (set on the Members
 *   page), who then opens only those picked for them;
 * - folders and boards picked for a member on the Members page open to them, whatever their team (private boards
 *   stay with their owner).
 */
export type MemberScope = {
  userId: string;
  role: WorkspaceRole;
  restricted: boolean;
  teamIds: string[];
  folderIds: string[];
  boardIds: string[];
};

type BoardForAccess = Pick<Board, "id" | "workspaceId" | "teamId" | "visibility" | "createdById"> & { folderId?: string | null };

/** The member's role, teams and picked folders and boards in a workspace; null when they aren't a member. */
export async function memberScope(userId: string, workspaceId: string): Promise<MemberScope | null> {
  const m = await db.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
    select: {
      role: true, restricted: true,
      folderAccess: { select: { folderId: true } },
      boardAccess: { select: { boardId: true } },
    },
  });
  if (!m) return null;
  const teams = atLeast(m.role, "ADMIN") ? [] : await db.teamMember.findMany({
    where: { userId, team: { workspaceId } }, select: { teamId: true },
  });
  return {
    userId,
    role: m.role,
    restricted: m.restricted && !atLeast(m.role, "ADMIN"),
    teamIds: teams.map((t) => t.teamId),
    folderIds: m.folderAccess.map((f) => f.folderId),
    boardIds: m.boardAccess.map((b) => b.boardId),
  };
}

/** Whether a member can open a board, by the rules on MemberScope. */
export function canSeeBoard(scope: MemberScope, board: BoardForAccess) {
  if (atLeast(scope.role, "ADMIN") || board.createdById === scope.userId) return true;
  if (board.visibility === "PRIVATE") return false;
  if (board.visibility === "TEAM" && board.teamId && scope.teamIds.includes(board.teamId)) return true;
  if (board.visibility === "WORKSPACE" && !scope.restricted) return true;
  return scope.boardIds.includes(board.id) || (!!board.folderId && scope.folderIds.includes(board.folderId));
}

/** A Prisma filter for the boards of the scope's workspace that the member can open (add `workspaceId` yourself). */
export function visibleBoardsWhere(scope: MemberScope): Prisma.BoardWhereInput {
  if (atLeast(scope.role, "ADMIN")) return {};
  const or: Prisma.BoardWhereInput[] = [
    { createdById: scope.userId },
    { visibility: "TEAM", teamId: { in: scope.teamIds } },
  ];
  if (!scope.restricted) or.push({ visibility: "WORKSPACE" });
  if (scope.boardIds.length) or.push({ visibility: { not: "PRIVATE" }, id: { in: scope.boardIds } });
  if (scope.folderIds.length) or.push({ visibility: { not: "PRIVATE" }, folderId: { in: scope.folderIds } });
  return { OR: or };
}

export type BoardAccess = { canView: boolean; canEdit: boolean; canManage: boolean; role: WorkspaceRole | null };
const NONE: BoardAccess = { canView: false, canEdit: false, canManage: false, role: null };

/** Access a signed-in user has to a board through workspace / team membership and the access picked for them. */
export async function boardAccessForUser(userId: string, board: BoardForAccess): Promise<BoardAccess> {
  const scope = await memberScope(userId, board.workspaceId);
  if (!scope) return NONE;
  const { role } = scope;
  // Callers that didn't load the folder: look it up only when a picked folder could matter.
  let b = board;
  if (b.folderId === undefined && scope.folderIds.length && !atLeast(role, "ADMIN")) {
    const row = await db.board.findUnique({ where: { id: board.id }, select: { folderId: true } });
    b = { ...board, folderId: row?.folderId ?? null };
  }
  if (!canSeeBoard(scope, b)) return { ...NONE, role };
  const isAdmin = atLeast(role, "ADMIN");
  const isCreator = board.createdById === userId;
  return { canView: true, canEdit: atLeast(role, "MEMBER"), canManage: isAdmin || isCreator, role };
}

/** Combine membership access with share-link access. */
export async function resolveBoardAccess(
  userId: string | null,
  board: BoardForAccess & Pick<Board, "linkAccess" | "shareToken">,
  shareToken?: string | null,
): Promise<BoardAccess> {
  const member = userId ? await boardAccessForUser(userId, board) : NONE;
  const viaLink = !!shareToken && shareToken === board.shareToken && board.linkAccess !== "NONE";
  if (!viaLink) return member;
  return {
    ...member,
    canView: true,
    canEdit: member.canEdit || board.linkAccess === "EDIT",
  };
}

/**
 * A Prisma filter for the folders a member sees (add `workspaceId` yourself): every folder, except for a restricted
 * member, who sees the folders picked for them and those holding a board they can open.
 */
export function visibleFoldersWhere(scope: MemberScope): Prisma.FolderWhereInput {
  if (!scope.restricted) return {};
  return { OR: [{ id: { in: scope.folderIds } }, { boards: { some: visibleBoardsWhere(scope) } }] };
}
