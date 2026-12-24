import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { boardAndAccess } from "@/lib/boardAccess";
import { comfyCredsFor, comfyWorkflows } from "@/lib/comfy";
import { PER_DAY, usedToday } from "@/lib/renderUsage";

/**
 * What an AI image node needs to run ComfyUI workflows: whether runs work for this person and with whose Comfy Cloud account,
 * how many runs they have left today on the server's key, and the workspace's workflows.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit || !r.user) return NextResponse.json({ signedIn: false, enabled: false, own: false, connected: null, left: 0, workflows: [] });
  const [creds, conn, used, workflows] = await Promise.all([
    comfyCredsFor(r.user.id), db.comfyConnection.findUnique({ where: { userId: r.user.id }, select: { keyHint: true } }),
    usedToday(r.user.id), comfyWorkflows(r.board.workspaceId),
  ]);
  return NextResponse.json({
    signedIn: true, enabled: !!creds, own: !!creds?.own, connected: conn ? { hint: conn.keyHint } : null,
    left: creds?.own ? null : Math.max(0, PER_DAY - used), workflows,
  });
}
