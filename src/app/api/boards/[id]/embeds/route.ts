import { NextResponse } from "next/server";
import { boardAndAccess } from "@/lib/boardAccess";
import { saveEmbed } from "@/lib/embedStore";
import { HTML_EMBED_MAX_BYTES, utf8Bytes } from "@/lib/board/htmlEmbed";

// Saves the code of an HTML embed for a board and answers with its key. Editors only. The code is stored as it is: it
// is never run or shown by the app itself, only served from the embed origin into a sandboxed frame (see htmlEmbed.ts).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  // Refuse a body that is clearly too large before reading it (the limit plus JSON's own escaping).
  if (Number(req.headers.get("content-length") ?? 0) > HTML_EMBED_MAX_BYTES * 2 + 4096) return tooLarge();
  const body = (await req.json().catch(() => null)) as { html?: unknown } | null;
  const raw = typeof body?.html === "string" ? body.html : "";
  if (!raw.trim()) return NextResponse.json({ error: "There is no code to save" }, { status: 400 });
  if (utf8Bytes(raw) > HTML_EMBED_MAX_BYTES) return tooLarge();
  const saved = await saveEmbed(id, raw, { by: { id: r.user?.id ?? null, name: r.user?.name ?? "Guest" }, at: new Date().toISOString() });
  return NextResponse.json(saved);
}

const tooLarge = () => NextResponse.json({ error: `The code must be under ${HTML_EMBED_MAX_BYTES / 1024} KB` }, { status: 413 });
