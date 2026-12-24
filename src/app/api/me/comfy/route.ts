import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { seal } from "@/lib/auth/secretBox";
import { ComfyError, comfyKeyWorks } from "@/lib/comfy";

const Body = z.object({ key: z.string().trim().min(16, "That doesn't look like a Comfy Cloud API key").max(300).regex(/^[\w.-]+$/, "That doesn't look like a Comfy Cloud API key") });

/**
 * Connect Comfy Cloud: saves the person's own Comfy Cloud API key (sealed) after checking it with Comfy Cloud, so the ComfyUI
 * workflows they run use their account.
 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Paste your API key" }, { status: 400 });
  const { key } = parsed.data;
  try {
    if (!(await comfyKeyWorks(key))) return NextResponse.json({ error: "Comfy Cloud didn't accept that key. Copy it again from platform.comfy.org → API Keys." }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof ComfyError ? e.message : "Couldn't check the key." }, { status: 502 });
  }
  const data = { keyEnc: seal(key), keyHint: key.slice(-4) };
  await db.comfyConnection.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data });
  return NextResponse.json({ ok: true, hint: data.keyHint });
}

/** Disconnect Comfy Cloud: forgets the key. */
export async function DELETE() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  await db.comfyConnection.deleteMany({ where: { userId: user.id } });
  return NextResponse.json({ ok: true });
}
