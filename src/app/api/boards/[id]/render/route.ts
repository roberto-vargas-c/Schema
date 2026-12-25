import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { boardAndAccess } from "@/lib/boardAccess";
import { PER_DAY, credsFor, usageSummary, usedToday } from "@/lib/renderUsage";
import { runRender } from "@/lib/renderRun";

/**
 * What the panel needs: whether renders work for this person and through which service, whether they connected their own Magnific
 * account, how many pictures they have left today on the server's key, and their credits counter.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit || !r.user) return NextResponse.json({ enabled: false, provider: null, signedIn: false, left: 0, perDay: PER_DAY });
  const [creds, conn, used, usage] = await Promise.all([
    credsFor(r.user.id), db.magnificConnection.findUnique({ where: { userId: r.user.id }, select: { keyHint: true, createdAt: true } }),
    usedToday(r.user.id), usageSummary(r.user.id),
  ]);
  return NextResponse.json({
    enabled: !!creds, provider: creds?.provider ?? null, own: !!creds?.own, signedIn: true,
    connected: conn ? { hint: conn.keyHint, since: conn.createdAt.toISOString() } : null,
    left: creds?.own ? null : Math.max(0, PER_DAY - used), perDay: PER_DAY, usage,
  });
}

/** Makes AI renders (and upscales, with Magnific) for someone who may edit the board: see runRender. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit || !r.user) return NextResponse.json({ error: "Sign in with edit access to render on this board." }, { status: 403 });
  return runRender(req, r.user.id, id);
}
