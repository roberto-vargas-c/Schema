import { db } from "@/lib/db";
import { boardAndAccess } from "@/lib/boardAccess";
import { parseRange } from "@/lib/media";

/** A chat voice note, for anyone who can see the board. Byte ranges are served because Safari asks for them before it plays audio. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; mid: string }> }) {
  const { id, mid } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canView) return new Response("Not allowed", { status: 403 });
  const m = await db.chatMessage.findFirst({ where: { id: mid, boardId: id }, select: { audio: true, audioType: true } });
  if (!m?.audio || !m.audioType) return new Response("Not found", { status: 404 });
  const data = new Uint8Array(m.audio);
  const headers: Record<string, string> = {
    "content-type": m.audioType, "accept-ranges": "bytes", "x-content-type-options": "nosniff",
    "cache-control": "private, max-age=31536000, immutable",
  };
  const range = parseRange(req.headers.get("range"), data.length);
  if (range) {
    return new Response(data.subarray(range.start, range.end + 1), {
      status: 206,
      headers: { ...headers, "content-range": `bytes ${range.start}-${range.end}/${data.length}`, "content-length": String(range.end - range.start + 1) },
    });
  }
  return new Response(data, { headers: { ...headers, "content-length": String(data.length) } });
}
