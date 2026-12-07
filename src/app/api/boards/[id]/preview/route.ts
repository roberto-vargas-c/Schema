import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { resolveBoardAccess } from "@/lib/permissions";
import { parsePreview, previewOfContent } from "@/lib/board/preview";

/**
 * A board's preview (src/lib/board/preview.ts), for its card in the boards list. Saving the board keeps it up to date; a
 * board saved before previews existed, or written outside the live session, gets one worked out here the first time it is
 * asked for. The list asks with `?v=<when the board last changed>`, so an answer for that version can be kept for good.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const board = await db.board.findUnique({
    where: { id },
    select: { id: true, workspaceId: true, teamId: true, visibility: true, createdById: true, linkAccess: true, shareToken: true, updatedAt: true, preview: true },
  });
  if (!board) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const user = await currentUser();
  const access = await resolveBoardAccess(user?.id ?? null, board, new URL(req.url).searchParams.get("share"));
  if (!access.canView) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  let json = parsePreview(board.preview) ? board.preview! : null;
  if (!json) {
    const saved = await db.board.findUnique({ where: { id }, select: { content: true } });
    json = JSON.stringify(previewOfContent(saved?.content ? new Uint8Array(saved.content) : null));
    // Raw, so storing it doesn't count as a change to the board (Prisma would move updatedAt); and only if a save hasn't stored one meanwhile.
    await db.$executeRaw`UPDATE "Board" SET "preview" = ${json} WHERE "id" = ${id} AND "preview" IS NULL`;
  }
  const v = new URL(req.url).searchParams.get("v");
  const current = v === String(board.updatedAt.getTime());
  return new Response(json, {
    headers: {
      "content-type": "application/json",
      "cache-control": current ? "private, max-age=31536000, immutable" : "private, no-cache",
    },
  });
}
