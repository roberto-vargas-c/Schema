import { NextResponse } from "next/server";
import * as Y from "yjs";
import { db } from "@/lib/db";
import { boardAndAccess } from "@/lib/boardAccess";
import { coverPictures, isCoverSrc } from "@/lib/board/cover";
import type { BoardElement } from "@/lib/board/types";

const share = (req: Request) => new URL(req.url).searchParams.get("share");

/** The board's cover, and the pictures on its saved content that could become one (src/lib/board/cover.ts). Editors only. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, share(req));
  if (!r?.access.canEdit) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const els: BoardElement[] = [];
  // The saved contents are read only here, for the people who open the cover picker (board rows come without them).
  const content = (await db.board.findUnique({ where: { id }, select: { content: true } }))?.content;
  if (content?.length) {
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, new Uint8Array(content));
      doc.getMap<BoardElement>("elements").forEach((e) => { els.push(e); });
    } catch { /* unreadable content: no pictures */ } finally { doc.destroy(); }
  }
  return NextResponse.json({ cover: r.board.cover ?? null, pictures: coverPictures(els) }, { headers: { "cache-control": "no-store" } });
}

/**
 * Sets the board's cover (`{ src }`: a picture uploaded to this board) or takes it away (`{ src: null }`, the card shows the
 * drawing of the board again). Editors only.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, share(req));
  if (!r?.access.canEdit) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { src?: unknown } | null;
  const src = body?.src ?? null;
  if (src !== null) {
    if (!isCoverSrc(src)) return NextResponse.json({ error: "Not a picture" }, { status: 400 });
    const aid = src.slice("/api/assets/".length);
    const a = await db.asset.findUnique({ where: { id: aid }, select: { boardId: true, mimeType: true } });
    if (!a || a.boardId !== id || !a.mimeType.startsWith("image/")) return NextResponse.json({ error: "Not a picture on this board" }, { status: 400 });
  }
  // Raw, so a new cover doesn't count as a change to the board (Prisma would move updatedAt, and the board up the list).
  await db.$executeRaw`UPDATE "Board" SET "cover" = ${src as string | null} WHERE "id" = ${id}`;
  return NextResponse.json({ cover: src });
}
