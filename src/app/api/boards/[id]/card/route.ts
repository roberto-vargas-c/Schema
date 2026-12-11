import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { resolveBoardAccess } from "@/lib/permissions";
import { parsePreview, previewOfContent, type BoardPreview } from "@/lib/board/preview";
import { framesToPick, isBoardId, type LinkedBoardInfo } from "@/lib/board/boardLinks";

/**
 * What a board link card (src/lib/board/boardLinks.ts) shows of the board it opens: its name, cover and when it last changed,
 * and the frame the card lands on (`?frame=<id>`). With `?frames=1`, also the board's frames, to pick one when linking.
 * Answered only to people who can open this board themselves (a share link to the board the card is on doesn't count); everyone
 * else, and a board that is gone, gets the same `{ locked: true }`, so a card tells nobody a board exists or what it's called.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const locked = () => NextResponse.json({ locked: true } satisfies LinkedBoardInfo, { headers: { "cache-control": "private, no-store" } });
  if (!isBoardId(id)) return locked();
  const board = await db.board.findUnique({
    where: { id },
    select: { id: true, workspaceId: true, teamId: true, folderId: true, visibility: true, createdById: true, linkAccess: true, shareToken: true,
      title: true, cover: true, updatedAt: true, preview: true },
  });
  const user = await currentUser();
  if (!board || !user) return locked();
  const access = await resolveBoardAccess(user.id, board, null);
  if (!access.canView) return locked();

  const sp = new URL(req.url).searchParams;
  const frameId = sp.get("frame");
  const wantFrames = sp.get("frames") === "1";
  let preview: BoardPreview | null = null;
  if (frameId || wantFrames) {
    preview = parsePreview(board.preview);
    if (!preview) {
      const saved = await db.board.findUnique({ where: { id }, select: { content: true } });
      preview = previewOfContent(saved?.content ? new Uint8Array(saved.content) : null);
    }
  }
  const f = frameId ? preview?.elements.find((e) => e.id === frameId && e.type === "frame") : undefined;
  const info: LinkedBoardInfo & { frames?: { id: string; title: string }[] } = {
    title: board.title,
    cover: board.cover ?? null,
    version: board.updatedAt.getTime(),
    ...(frameId ? { frame: f ? { id: f.id, title: (f.text ?? "").trim(), x: f.x, y: f.y, width: f.width, height: f.height } : null } : {}),
    ...(wantFrames && preview ? { frames: framesToPick(preview.elements) } : {}),
  };
  return NextResponse.json(info, { headers: { "cache-control": "private, no-store" } });
}
