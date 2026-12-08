import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { boardAndAccess } from "@/lib/boardAccess";
import { gifSearchEnabled, isGifSearchFile, searchGifs } from "@/lib/gifSearch";
import { UPLOAD_MAX_BYTES, mediaBucket } from "@/lib/media";
import { createDbAsset } from "@/lib/assetBytes";
import { fetchPublic, readLimited } from "@/lib/safeFetch";

// GIF search for the sticker picker (trending when there's no query). Editors of the board only, so the key's
// quota is spent on people adding to a board.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sp = new URL(req.url).searchParams;
  const r = await boardAndAccess(id, sp.get("share"));
  if (!r?.access.canEdit) return Response.json({ error: "Not allowed" }, { status: 403 });
  if (!gifSearchEnabled()) return Response.json({ error: "GIF search isn't set up on this server. An admin needs to add KLIPY_API_KEY." }, { status: 503 });
  try {
    const page = await searchGifs(sp.get("q") ?? "", Number(sp.get("page") ?? 1));
    return Response.json(page, { headers: { "cache-control": "private, max-age=300" } });
  } catch {
    return Response.json({ error: "GIF search isn't answering right now" }, { status: 502 });
  }
}

// Copies a GIF picked from search into the board's own files, server to server, so it keeps playing if KLIPY drops it and
// viewers of a shared board see it. Doing it here spares the browser downloading the GIF and uploading it again (megabytes
// each way, the slow part on a phone). Body: { url }, a file on KLIPY's CDN. Answers { url } of the board's copy.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit) return Response.json({ error: "Not allowed" }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
  let url: URL;
  try { url = new URL(typeof body?.url === "string" ? body.url : ""); } catch { return Response.json({ error: "Invalid link" }, { status: 400 }); }
  if (!isGifSearchFile(url)) return Response.json({ error: "Only GIFs from GIF search can be added this way" }, { status: 400 });

  let bytes: Uint8Array<ArrayBuffer>;
  try {
    const { res } = await fetchPublic(url, { timeoutMs: 15000, headers: { accept: "image/gif,image/*;q=0.8" } });
    if (!res.ok) return Response.json({ error: `KLIPY answered ${res.status}` }, { status: 502 });
    bytes = await readLimited(res, UPLOAD_MAX_BYTES);
  } catch (e) {
    const msg = e instanceof Error && e.message === "too big" ? "That GIF is over 25 MB" : "Couldn't download that GIF";
    return Response.json({ error: msg }, { status: 502 });
  }
  // GIF89a / GIF87a: the file is checked, not the header the CDN sent.
  if (bytes.length < 6 || String.fromCharCode(...bytes.subarray(0, 3)) !== "GIF") return Response.json({ error: "That wasn't a GIF" }, { status: 415 });

  const aid = randomBytes(16).toString("hex");
  const bucket = mediaBucket();
  if (bucket) {
    await bucket.put(aid, bytes, { httpMetadata: { contentType: "image/gif" } });
    await db.asset.create({ data: { id: aid, boardId: id, mimeType: "image/gif", storage: "r2", size: bytes.length }, select: { id: true } });
  } else {
    await createDbAsset(aid, id, "image/gif", bytes.length, bytes);
  }
  return Response.json({ url: `/api/assets/${aid}` });
}
