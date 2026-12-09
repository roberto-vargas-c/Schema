import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { boardAndAccess } from "@/lib/boardAccess";
import { signRealtime } from "@/lib/token";
import { avatarUrl } from "@/lib/avatar";
import { renewSession } from "@/lib/session";

const GUEST_COLORS = ["#64748b", "#a16207", "#0e7490", "#9333ea"];

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(req.url);
  const share = url.searchParams.get("share");
  const r = await boardAndAccess(id, share);
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Signed out (for example a sign-in that ran out) on a board that needs one: say so, so the page can offer
  // to sign in again instead of saying the person has no access.
  if (!r.access.canView) return NextResponse.json({ error: "Not allowed", signedIn: !!r.user }, { status: r.user ? 403 : 401 });
  const { user, access } = r;
  // The board page asks for a token each time it (re)connects, so this keeps someone who uses the app signed in.
  if (user) await renewSession(user);
  // A guest reconnecting keeps the id they had, so they stay the same person on the board.
  const guest = url.searchParams.get("guest");
  const name = user?.name ?? "Guest";
  const color = user?.color ?? GUEST_COLORS[Math.floor(Math.random() * GUEST_COLORS.length)];
  const sub = user?.id ?? (guest && /^guest:[0-9a-f]{12}$/.test(guest) ? guest : `guest:${randomBytes(6).toString("hex")}`);
  const token = await signRealtime({
    sub,
    name,
    color,
    boardId: id,
    canEdit: access.canEdit,
  });
  const avatar = user ? avatarUrl(user) ?? null : null;
  return NextResponse.json({ token, id: sub, name, color, avatar, canEdit: access.canEdit });
}
