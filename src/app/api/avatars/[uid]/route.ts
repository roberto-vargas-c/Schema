import { db } from "@/lib/db";
import { edgeCached } from "@/lib/edgeCache";

// Profile pictures are public to anyone who knows the user id (like names on a shared board).
// Asked for with ?v=<avatarVersion>, so a changed picture has a new address and the old one can be kept at the edge.
export async function GET(req: Request, { params }: { params: Promise<{ uid: string }> }) {
  const { uid } = await params;
  // Without a version the address stays the same when the picture changes, so that answer isn't kept.
  return new URL(req.url).searchParams.has("v") ? edgeCached(req, () => avatar(uid)) : avatar(uid);
}

async function avatar(uid: string) {
  const u = await db.user.findUnique({ where: { id: uid }, select: { avatar: true, avatarMime: true } });
  if (!u?.avatar || !u.avatarMime) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(u.avatar), {
    headers: { "content-type": u.avatarMime, "cache-control": "public, max-age=31536000, immutable" },
  });
}
