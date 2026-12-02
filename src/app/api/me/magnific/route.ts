import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { seal } from "@/lib/auth/secretBox";
import { RenderError, magnificKeyWorks } from "@/lib/render";

const Body = z.object({ key: z.string().trim().min(16, "That doesn't look like a Magnific API key").max(200).regex(/^[\w.-]+$/, "That doesn't look like a Magnific API key") });

/**
 * Connect Magnific: saves the person's own Magnific API key (sealed) after checking it with Magnific, so their AI renders use their
 * credits. Magnific's API has no sign-in flow for apps, only API keys.
 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Paste your API key" }, { status: 400 });
  const { key } = parsed.data;
  try {
    if (!(await magnificKeyWorks(key))) return NextResponse.json({ error: "Magnific didn't accept that key. Copy it again from Magnific → Organization → API keys." }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof RenderError ? e.message : "Couldn't check the key." }, { status: 502 });
  }
  const data = { keyEnc: seal(key), keyHint: key.slice(-4) };
  await db.magnificConnection.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data });
  return NextResponse.json({ ok: true, hint: data.keyHint });
}

/** Disconnect Magnific: forgets the key. */
export async function DELETE() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  await db.magnificConnection.deleteMany({ where: { userId: user.id } });
  return NextResponse.json({ ok: true });
}
