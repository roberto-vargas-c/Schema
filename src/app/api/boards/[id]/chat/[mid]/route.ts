import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { boardAndAccess } from "@/lib/boardAccess";

/** Delete one of your own chat messages. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string; mid: string }> }) {
  const { id, mid } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canView || !r.user) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const { count } = await db.chatMessage.deleteMany({ where: { id: mid, boardId: id, authorId: r.user.id } });
  return count ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
