import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { memberScope, resolveBoardAccess, visibleBoardsWhere } from "@/lib/permissions";
import { backlinkNeedle, isBoardId } from "@/lib/board/boardLinks";

/** At most this many boards are listed. */
const MAX_BACKLINKS = 30;

/**
 * "Linked from": the boards of this board's workspace that have a link to it (found in their previews, which always keep their
 * board links) and that the person asking can open. Nothing for people who aren't members, like share-link visitors.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const none = () => NextResponse.json({ boards: [] }, { headers: { "cache-control": "private, no-store" } });
  if (!isBoardId(id)) return none();
  const board = await db.board.findUnique({
    where: { id },
    select: { id: true, workspaceId: true, teamId: true, folderId: true, visibility: true, createdById: true, linkAccess: true, shareToken: true },
  });
  const user = await currentUser();
  if (!board || !user) return none();
  const access = await resolveBoardAccess(user.id, board, new URL(req.url).searchParams.get("share"));
  if (!access.canView) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const scope = await memberScope(user.id, board.workspaceId);
  if (!scope) return none();
  const boards = await db.board.findMany({
    where: { workspaceId: board.workspaceId, id: { not: id }, preview: { contains: backlinkNeedle(id) }, ...visibleBoardsWhere(scope) },
    orderBy: { updatedAt: "desc" },
    take: MAX_BACKLINKS,
    select: { id: true, title: true, cover: true, updatedAt: true },
  });
  return NextResponse.json(
    { boards: boards.map((b) => ({ id: b.id, title: b.title, cover: b.cover ?? null, version: b.updatedAt.getTime() })) },
    { headers: { "cache-control": "private, no-store" } },
  );
}
