import "server-only";
import type { WorkspaceRole } from "@prisma/client";
import { db } from "./db";
import { atLeast, memberScope, visibleBoardsWhere, visibleFoldersWhere } from "./permissions";
import { avatarUrl } from "./avatar";
import { loadSuperAdminRole } from "./superAdminGuard";

export type SidebarData = {
  workspace: { id: string; name: string };
  workspaces: { id: string; name: string }[];
  user: { name: string; color: string; avatar: string | null; role: string };
  isAdmin: boolean;
  /** Runs Schema itself: the sidebar links to the hidden stats page at /admin. */
  isSuperAdmin: boolean;
  folders: { id: string; name: string; starred: boolean }[];
  starredBoards: { id: string; title: string }[];
};

/** Everything the app sidebar shows: workspaces, projects (folders) and the viewer's starred boards and projects. */
export async function loadSidebar(
  wid: string,
  user: { id: string; name: string; color: string; avatarVersion: number; email: string; emailVerifiedAt: Date | null },
  role: WorkspaceRole,
): Promise<SidebarData> {
  const isAdmin = atLeast(role, "ADMIN");
  const scope = await memberScope(user.id, wid);
  const boardsWhere = scope ? visibleBoardsWhere(scope) : { id: "" };
  const [workspace, memberships, folders, folderStars, superAdmin] = await Promise.all([
    db.workspace.findUnique({ where: { id: wid }, select: { id: true, name: true } }),
    db.workspaceMember.findMany({
      where: { userId: user.id },
      include: { workspace: { select: { id: true, name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.folder.findMany({ where: { workspaceId: wid, ...(scope ? visibleFoldersWhere(scope) : { id: "" }) }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.folderStar.findMany({ where: { userId: user.id, folder: { workspaceId: wid } }, select: { folderId: true } }),
    loadSuperAdminRole(user),
  ]);
  // Only boards the viewer can still open (a starred board may since have gone private).
  const starredBoards = await db.board.findMany({
    where: {
      workspaceId: wid,
      stars: { some: { userId: user.id } },
      ...boardsWhere,
    },
    orderBy: { title: "asc" },
    select: { id: true, title: true },
  });
  const starredFolders = new Set(folderStars.map((s) => s.folderId));
  return {
    workspace: workspace ?? { id: wid, name: "" },
    workspaces: memberships.map((m) => m.workspace),
    user: { name: user.name, color: user.color, avatar: avatarUrl(user) ?? null, role: role.toLowerCase() },
    isAdmin,
    isSuperAdmin: superAdmin !== null,
    folders: folders.map((f) => ({ ...f, starred: starredFolders.has(f.id) })),
    starredBoards,
  };
}
