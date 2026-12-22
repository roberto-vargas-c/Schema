import type { Viewport } from "next";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { boardAndAccess } from "@/lib/boardAccess";
import { BoardApp } from "@/components/board/BoardApp";
import { aiEnabled } from "@/lib/ai";
import { webResearchOn } from "@/lib/board/research";
import { gifSearchEnabled } from "@/lib/gifSearch";
import { boardAccessForUser, memberScope, visibleFoldersWhere } from "@/lib/permissions";
import { loadSidebar } from "@/lib/sidebar";
import { loadSuperAdminRole } from "@/lib/superAdminGuard";
import { MODEL_TYPES, UPLOAD_MAX_BYTES, mediaBucket, uploadLimit } from "@/lib/media";
import { addedPlugins, pinnedShown } from "@/components/board/plugins/registry";
import { rememberWorkspace } from "@/lib/lastWorkspace";
import { RememberWorkspace } from "@/components/RememberWorkspace";
import { asOnboarding } from "@/lib/onboarding/state";

// The board zooms itself, so keep the phone from zooming the page: otherwise iOS zooms in when a text field
// (like the board title) gets focus and stays zoomed, cropping the top bar.
export const viewport: Viewport = {
  themeColor: "#0d6b5e", viewportFit: "cover",
  width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false,
};

export default async function BoardPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ share?: string }> }) {
  const { id } = await params;
  const { share } = await searchParams;
  const r = await boardAndAccess(id, share ?? null);
  if (!r) notFound();
  const { board, user, access } = r;
  if (!access.canView) {
    if (!user) redirect(`/login?next=${encodeURIComponent(`/board/${id}${share ? `?share=${share}` : ""}`)}`);
    notFound();
  }
  const isMember = !!access.role;
  const teams = isMember ? await db.team.findMany({ where: { workspaceId: board.workspaceId }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [];
  const members = isMember
    ? (await db.workspaceMember.findMany({ where: { workspaceId: board.workspaceId }, select: { user: { select: { id: true, name: true, color: true } } } }))
        .map((m) => m.user).sort((a, b) => a.name.localeCompare(b.name))
    : [];
  const sidebar = user && access.role ? await loadSidebar(board.workspaceId, user, access.role) : null;
  // Super admins may add larger 3D models (see uploadLimit). The sidebar has already looked the role up for a member.
  const superAdmin = sidebar ? sidebar.isSuperAdmin : !!(await loadSuperAdminRole(user));
  // Starring needs workspace access to the board, not only a share link.
  const canStar = !!user && !!access.role && (await boardAccessForUser(user.id, board)).canView;
  const starred = canStar && !!(await db.boardStar.findUnique({ where: { userId_boardId: { userId: user!.id, boardId: board.id } } }));
  const scope = user && isMember ? await memberScope(user.id, board.workspaceId) : null;
  const [folders, creator, workspace, mcp, pins] = await Promise.all([
    scope ? db.folder.findMany({ where: { workspaceId: board.workspaceId, ...visibleFoldersWhere(scope) }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : [],
    isMember ? db.user.findUnique({ where: { id: board.createdById }, select: { name: true } }) : null,
    db.workspace.findUnique({ where: { id: board.workspaceId }, select: { removedPlugins: true } }),
    // The same servers the AI route hands to Claude for Ask (src/app/api/boards/[id]/ai/route.ts)
    access.canEdit && isMember
      ? db.mcpServer.findMany({ where: { workspaceId: board.workspaceId, enabled: true, lastError: null, checkedAt: { not: null } }, select: { name: true }, orderBy: { createdAt: "asc" } })
      : [],
    user ? db.user.findUnique({ where: { id: user.id }, select: { pinnedPlugins: true, onboarding: true } }) : null,
    // A board in a workspace the person belongs to counts as being in that workspace, so /w reopens it.
    user && isMember ? rememberWorkspace(user.id, board.workspaceId) : null,
  ]);
  return (
    <>
      {user && isMember && <RememberWorkspace userId={user.id} workspaceId={board.workspaceId} />}
      {/* Keyed by board, so going to another board (its tab, the sidebar) starts that board afresh. */}
      <BoardApp
        key={board.id}
        boardId={board.id}
        title={board.title}
        workspaceId={isMember ? board.workspaceId : null}
        user={user ? { id: user.id, name: user.name, color: user.color } : null}
        canEdit={access.canEdit}
        canManage={access.canManage}
        shareToken={share ?? null}
        sharing={isMember ? { linkAccess: board.linkAccess, visibility: board.visibility, teamId: board.teamId, shareToken: board.shareToken } : null}
        teams={teams}
        members={members}
        realtimeUrl={process.env.NEXT_PUBLIC_REALTIME_URL || "ws://localhost:1234"}
        ai={aiEnabled()}
        aiWeb={webResearchOn()}
        mcpServers={mcp.map((m) => m.name)}
        gifSearch={gifSearchEnabled()}
        sidebar={sidebar}
        starred={canStar ? starred : null}
        folders={folders}
        plugins={addedPlugins(workspace?.removedPlugins ?? [])}
        pinnedPlugins={pins ? pinnedShown(pins.pinnedPlugins) : null}
        tips={isMember && access.canEdit && asOnboarding(pins?.onboarding) !== "done"}
        embedOrigin={process.env.EMBED_ORIGIN ?? ""}
        uploads={{ maxBytes: UPLOAD_MAX_BYTES, pieces: !mediaBucket(), modelMaxBytes: uploadLimit(MODEL_TYPES[0], !!mediaBucket(), false, superAdmin), keepMaxBytes: uploadLimit("image/png", !!mediaBucket(), true) }}
        details={isMember ? {
          folderId: board.folderId, createdBy: creator?.name ?? null,
          createdAt: board.createdAt.toISOString(), updatedAt: board.updatedAt.toISOString(),
        } : null}
      />
    </>
  );
}
