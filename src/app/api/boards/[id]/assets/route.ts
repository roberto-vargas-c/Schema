import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { boardAndAccess } from "@/lib/boardAccess";
import { IMAGE_TYPES, MODEL_TYPES, VIDEO_TYPES, mediaBucket, uploadLimit } from "@/lib/media";
import { loadSuperAdminRole } from "@/lib/superAdminGuard";
import { PIECE_BYTES, createDbAsset } from "@/lib/assetBytes";
import { EMBED_MIME } from "@/lib/board/htmlEmbed";

const MEDIA = new Set([...IMAGE_TYPES, ...VIDEO_TYPES]);
/** Media types as sent, anything else kept as a plain download (see the asset route). */
/** The mark of an HTML embed is never taken from an upload: those are saved through their own route, with their own checks. */
const typeOf = (t: string) => (MEDIA.has(t) || (/^[a-z]+\/[a-z0-9.+-]+$/.test(t) && t !== EMBED_MIME) ? t : "application/octet-stream");
const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;

// Uploads a file for a board: an image, a video or any other file (kept as a download). The body is either the raw file (with its type as the
// content-type, which lets big videos stream straight into object storage) or a form with "file".
// Without object storage, files are kept in Postgres and anything over 4 MB comes in pieces: this request carries the first piece and
// says the whole size in `x-file-size`; the rest go to the asset's own route (PUT with `offset`). The answer says `pieceBytes` then.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const query = new URL(req.url).searchParams;
  const r = await boardAndAccess(id, query.get("share"));
  if (!r?.access.canEdit) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  const ctype = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const bucket = mediaBucket();
  // A picture over the board's limit, kept as it is in a folder to download (see uploadLimit).
  const kept = query.get("keep") === "1";
  let type: string, size: number, body: ReadableStream | null = null, bytes: ArrayBuffer | null = null;
  // A super admin's 3D models may be larger still. Only looked up for a model over everyone's limit.
  const limitFor = async (type: string, size: number) => {
    const usual = uploadLimit(type, !!bucket, kept);
    if (size <= usual || !bucket || !MODEL_TYPES.includes(type)) return usual;
    return uploadLimit(type, true, kept, !!(await loadSuperAdminRole(r.user)));
  };
  let limit: number;
  if (ctype === "multipart/form-data") {
    const file = (await req.formData()).get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "No file" }, { status: 400 });
    type = typeOf((file.type || "application/octet-stream").toLowerCase()); size = file.size;
    limit = await limitFor(type, size);
    if (size <= limit) bytes = await file.arrayBuffer();
  } else {
    type = typeOf(ctype || "application/octet-stream");
    size = Number(req.headers.get("content-length") ?? NaN);
    if (!Number.isFinite(size)) return NextResponse.json({ error: "Missing file size" }, { status: 411 });
    limit = await limitFor(type, size);
    body = req.body;
  }

  // 3D models may be larger than other files where there is object storage (see uploadLimit).
  if (size > limit) return NextResponse.json({ error: `Files must be under ${mb(limit)}` }, { status: 413 });

  const aid = randomBytes(16).toString("hex");
  if (bucket) {
    let value: ReadableStream | ArrayBuffer;
    if (bytes) value = bytes;
    else {
      // R2 needs a stream of known length; the request is re-wrapped on its way here, so say it again.
      const FLS = (globalThis as unknown as { FixedLengthStream?: new (n: number) => TransformStream }).FixedLengthStream;
      if (FLS) {
        const fixed = new FLS(size);
        body!.pipeTo(fixed.writable).catch(() => {});
        value = fixed.readable;
      } else value = await new Response(body).arrayBuffer();
    }
    await bucket.put(aid, value, { httpMetadata: { contentType: type } });
    await db.asset.create({ data: { id: aid, boardId: id, mimeType: type, storage: "r2", size }, select: { id: true } });
    return NextResponse.json({ url: `/api/assets/${aid}`, type });
  }

  const data = new Uint8Array(bytes ?? (await new Response(body).arrayBuffer()));
  if (data.length > limit) return NextResponse.json({ error: `Files must be under ${mb(limit)}` }, { status: 413 });
  const total = Number(req.headers.get("x-file-size") ?? data.length);
  if (!Number.isInteger(total) || total < data.length) return NextResponse.json({ error: "Bad file size" }, { status: 400 });
  if (total > limit) return NextResponse.json({ error: `Files must be under ${mb(limit)}` }, { status: 413 });
  // A bigger first piece than agreed would bring back the memory problem this avoids.
  if (total > data.length && data.length > PIECE_BYTES) return NextResponse.json({ error: "Piece too large" }, { status: 413 });
  await createDbAsset(aid, id, type, total, data);
  return NextResponse.json({ url: `/api/assets/${aid}`, type, ...(total > data.length && { pieceBytes: PIECE_BYTES }) });
}
