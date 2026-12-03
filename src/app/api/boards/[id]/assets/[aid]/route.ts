import { NextResponse } from "next/server";
import { boardAndAccess } from "@/lib/boardAccess";
import { PIECE_BYTES, appendBytes } from "@/lib/assetBytes";

// The next piece of a file being uploaded in pieces (see the board's assets route). `offset` must be where the stored part ends,
// so pieces can't be lost, repeated or reordered; the file can't grow past the size given when it was started.
export async function PUT(req: Request, { params }: { params: Promise<{ id: string; aid: string }> }) {
  const { id, aid } = await params;
  const sp = new URL(req.url).searchParams;
  const r = await boardAndAccess(id, sp.get("share"));
  if (!r?.access.canEdit) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const offset = Number(sp.get("offset"));
  if (!Number.isInteger(offset) || offset < 0) return NextResponse.json({ error: "Bad offset" }, { status: 400 });
  const declared = Number(req.headers.get("content-length") ?? NaN);
  if (Number.isFinite(declared) && declared > PIECE_BYTES) return NextResponse.json({ error: "Piece too large" }, { status: 413 });
  const piece = new Uint8Array(await req.arrayBuffer());
  if (!piece.length || piece.length > PIECE_BYTES) return NextResponse.json({ error: "Bad piece" }, { status: 400 });
  if (!(await appendBytes(aid, id, offset, piece))) return NextResponse.json({ error: "This piece doesn't fit the upload" }, { status: 409 });
  return NextResponse.json({ ok: true });
}
