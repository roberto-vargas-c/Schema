import { NextResponse } from "next/server";
import { boardAndAccess } from "@/lib/boardAccess";
import { AiError, aiEnabled, findInPicture } from "@/lib/ai";
import { PER_HOUR, allowAi } from "@/lib/aiLimit";
import { recordUse } from "@/lib/usage";
import { credsFor } from "@/lib/renderUsage";

/** The picture arrives already shrunk by the board (LOOK_MAX_SIDE, JPEG), so this is generous. */
const MAX_BYTES = 4 * 1024 * 1024;
const PICTURE = new Set(["image/png", "image/jpeg", "image/webp"]);

/**
 * Whether this person can have pictures on this board looked at (the server has an AI key and they can edit), and whether stock
 * pictures can stand in for what is found (they or the server have a Magnific key).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  const allowed = !!(r?.access.canEdit && r.user);
  const stock = allowed && (await credsFor(r!.user!.id))?.provider === "magnific";
  return NextResponse.json({ enabled: aiEnabled(), allowed, stock });
}

/**
 * Names the materials and the furniture and objects in a picture from the board (the Color swatches plug-in). A form with
 * `image`, the picture shrunk by the board, and `lang` (en, de or es) for the names. The picture goes to the AI service and
 * nowhere else: it isn't stored, and neither is the answer. Counts as one AI request against the hourly limit.
 * Answers { materials: [{ name, finish, box }], objects: [{ name, box, point }] }, with boxes in fractions of the picture.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!aiEnabled()) return NextResponse.json({ error: "AI isn't set up on this server. An admin needs to add ANTHROPIC_API_KEY." }, { status: 503 });
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit || !r.user) return NextResponse.json({ error: "Sign in with edit access to use AI on this board." }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("image");
  if (!(file instanceof File)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  if (!PICTURE.has(file.type)) return NextResponse.json({ error: "Pictures must be PNG, JPEG or WebP." }, { status: 415 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: `That picture is too big (${MAX_BYTES / 1024 / 1024} MB at most).` }, { status: 413 });
  const lang = form?.get("lang");
  if (!allowAi(r.user.id)) return NextResponse.json({ error: `You've used AI ${PER_HOUR} times in the last hour. Try again later.` }, { status: 429 });
  await recordUse("ai.picture", r.user.id);
  try {
    const data = Buffer.from(await file.arrayBuffer()).toString("base64");
    return NextResponse.json(await findInPicture({ data, type: file.type as "image/jpeg" | "image/png" | "image/webp" }, lang === "de" || lang === "es" ? lang : "en"));
  } catch (e) {
    if (e instanceof AiError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[extract]", e);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
