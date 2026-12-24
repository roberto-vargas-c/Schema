import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { boardAndAccess } from "@/lib/boardAccess";

/** Takes a workflow out of the workspace: whoever added it, or someone who manages the board. Nodes that used it keep their pictures. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string; wid: string }> }) {
  const { id, wid } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit || !r.user) return NextResponse.json({ error: "Sign in with edit access to remove a workflow." }, { status: 403 });
  const w = await db.comfyWorkflow.findFirst({ where: { id: wid, workspaceId: r.board.workspaceId }, select: { userId: true } });
  if (!w) return NextResponse.json({ ok: true });
  if (w.userId !== r.user.id && !r.access.canManage) return NextResponse.json({ error: "Only the person who added this workflow or a board manager can remove it." }, { status: 403 });
  await db.comfyWorkflow.delete({ where: { id: wid } });
  return NextResponse.json({ ok: true });
}
