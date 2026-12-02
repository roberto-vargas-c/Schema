import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { boardAndAccess } from "@/lib/boardAccess";
import { avatarUrl } from "@/lib/avatar";
import { CHAT_AUDIO_MAX_BYTES, CHAT_AUDIO_MAX_MS, toChatMessage } from "@/lib/chat";

const PAGE = 60;
const select = {
  id: true, body: true, audioType: true, audioMs: true, createdAt: true,
  author: { select: { id: true, name: true, color: true, avatarVersion: true } },
} as const;

/**
 * The board's chat, oldest first. `after` (a message's createdAt) returns what's newer, for live updates;
 * `before` returns the page older than that, for scrolling back. Without either: the latest page.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sp = new URL(req.url).searchParams;
  const r = await boardAndAccess(id, sp.get("share"));
  if (!r?.access.canView) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const after = sp.get("after"), before = sp.get("before");
  const date = (s: string | null) => (s && !Number.isNaN(Date.parse(s)) ? new Date(s) : null);
  let rows;
  if (date(after)) {
    rows = await db.chatMessage.findMany({ where: { boardId: id, createdAt: { gt: date(after)! } }, orderBy: { createdAt: "asc" }, take: 200, select });
  } else {
    rows = (await db.chatMessage.findMany({
      where: { boardId: id, ...(date(before) ? { createdAt: { lt: date(before)! } } : {}) },
      orderBy: { createdAt: "desc" }, take: PAGE + 1, select,
    })).reverse();
  }
  const more = !date(after) && rows.length > PAGE;
  if (more) rows = rows.slice(1);
  return NextResponse.json({ messages: rows.map((m) => toChatMessage(id, m, avatarUrl)), more });
}

const textBody = z.object({ body: z.string().trim().min(1).max(4000) });

/** Post a text message (JSON `{ body }`), or a voice note (a form with `audio`, `durationMs` and an optional `body`). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  // Like comments: anyone signed in who can see the board can chat.
  if (!r?.access.canView || !r.user) return NextResponse.json({ error: "Sign in to chat" }, { status: 403 });

  const ctype = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  let data: { body: string; audio?: Uint8Array<ArrayBuffer>; audioType?: string; audioMs?: number };
  if (ctype === "multipart/form-data") {
    const form = await req.formData();
    const file = form.get("audio");
    if (!(file instanceof File)) return NextResponse.json({ error: "No recording" }, { status: 400 });
    const type = (file.type || "").split(";")[0].toLowerCase();
    if (!/^audio\/(mp4|webm|ogg|mpeg|aac|x-m4a)$/.test(type)) return NextResponse.json({ error: "Unsupported recording format" }, { status: 400 });
    if (file.size === 0) return NextResponse.json({ error: "The recording is empty" }, { status: 400 });
    if (file.size > CHAT_AUDIO_MAX_BYTES) return NextResponse.json({ error: "Voice messages must be under 3 MB" }, { status: 413 });
    const ms = Math.round(Number(form.get("durationMs") ?? 0));
    data = {
      body: String(form.get("body") ?? "").trim().slice(0, 4000),
      audio: new Uint8Array(await file.arrayBuffer()), audioType: type,
      audioMs: Number.isFinite(ms) ? Math.max(0, Math.min(ms, CHAT_AUDIO_MAX_MS + 5000)) : 0,
    };
  } else {
    const parsed = textBody.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Write a message first" }, { status: 400 });
    data = { body: parsed.data.body };
  }
  const m = await db.chatMessage.create({ data: { ...data, boardId: id, authorId: r.user.id }, select });
  return NextResponse.json({ message: toChatMessage(id, m, avatarUrl) });
}
