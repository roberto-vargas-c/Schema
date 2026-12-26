import { NextResponse } from "next/server";
import { z } from "zod";
import { exchangeCode } from "@/lib/apps";

const Body = z.object({ code: z.string().min(10).max(2000), redirect_uri: z.string().url().max(500), code_verifier: z.string().max(200).optional() });

/** An app trades the one-time code for its token (src/lib/apps.ts); a desktop app sends the secret behind its challenge too. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Send { code, redirect_uri } and, from a desktop app, code_verifier" }, { status: 400 });
  const r = await exchangeCode(parsed.data.code, parsed.data.redirect_uri, parsed.data.code_verifier);
  if (!r) return NextResponse.json({ error: "That code is unknown, expired or used" }, { status: 400 });
  return NextResponse.json({ token: r.token, user: { name: r.user.name, email: r.user.email } }, { headers: { "cache-control": "no-store" } });
}
