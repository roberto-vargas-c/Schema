import { NextResponse } from "next/server";
import { z } from "zod";
import { boardAndAccess } from "@/lib/boardAccess";
import { RENDER_STYLES } from "@/lib/board/render";
import { RenderError, dataUri, render, renderEnabled, renderProvider, repaint, upscale } from "@/lib/render";

const PER_DAY = Number(process.env.RENDER_IMAGES_PER_DAY ?? 100);
const MAX_BYTES = 8 * 1024 * 1024;
const PICTURE = new Set(["image/png", "image/jpeg", "image/webp"]);
const made = new Map<string, number[]>();

/** Pictures this person made in the last 24 hours (per server process, like the AI assist limit). */
function used(userId: string) {
  const now = Date.now();
  const list = made.get(userId) ?? [];
  // trimmed in place, so requests running at the same time share one list
  while (list.length && now - list[0] >= 86_400_000) list.shift();
  made.set(userId, list);
  return list;
}

const fields = z.object({
  action: z.enum(["render", "vary", "edit", "upscale"]),
  prompt: z.string().trim().max(2000).default(""),
  style: z.enum(RENDER_STYLES.map((s) => s.id) as [string, ...string[]]).optional(),
  fidelity: z.enum(["exact", "balanced", "free"]).default("balanced"),
  count: z.coerce.number().int().min(1).max(4).default(1),
  aspect: z.string().regex(/^\d{1,2}:\d{1,2}$/).default("1:1"),
});

/** Whether renders are set up, and how many pictures this person has left today. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  const provider = renderProvider();
  if (!r?.access.canEdit || !r.user) return NextResponse.json({ enabled: renderEnabled(), provider, signedIn: false, left: 0, perDay: PER_DAY });
  return NextResponse.json({ enabled: renderEnabled(), provider, signedIn: true, left: Math.max(0, PER_DAY - used(r.user.id).length), perDay: PER_DAY });
}

/**
 * Makes AI renders (and upscales, with Magnific). A form with the action, prompt, style, fidelity, count and aspect, and the pictures: `image` (the selection as the
 * board shows it, or the picture to change), optionally `reference` (a picture whose look to match), `mask` (white where to repaint) and `marked` (the picture with the
 * part to repaint highlighted, for Magnific, which has no masks).
 * Answers with the new pictures as data URIs; the board uploads them like any other picture.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!renderEnabled()) return NextResponse.json({ error: "AI renders aren't set up on this server. An admin needs to add MAGNIFIC_API_KEY (or FAL_KEY)." }, { status: 503 });
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit || !r.user) return NextResponse.json({ error: "Sign in with edit access to render on this board." }, { status: 403 });

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const parsed = fields.safeParse(Object.fromEntries(["action", "prompt", "style", "fidelity", "count", "aspect"].flatMap((k) => {
    const v = form.get(k);
    return typeof v === "string" && v !== "" ? [[k, v]] : [];
  })));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const f = parsed.data;
  if (f.action === "upscale") f.count = 1;

  const picture = async (name: string) => {
    const file = form.get(name);
    if (!(file instanceof File)) return undefined;
    if (!PICTURE.has(file.type)) throw new RenderError("Pictures must be PNG, JPEG or WebP.", 415);
    const max = f.action === "upscale" ? 2 * MAX_BYTES : MAX_BYTES;
    if (file.size > max) throw new RenderError(`That picture is too big (${max / 1024 / 1024} MB at most).`, 413);
    return dataUri(await file.arrayBuffer(), file.type);
  };

  try {
    const [image, reference, mask, marked] = [await picture("image"), await picture("reference"), await picture("mask"), await picture("marked")];
    if (!image) return NextResponse.json({ error: "Nothing to render: select something on the board." }, { status: 400 });
    if (f.action === "edit" && !f.prompt) return NextResponse.json({ error: "Say what to change." }, { status: 400 });
    const list = used(r.user.id);
    if (list.length + f.count > PER_DAY) {
      return NextResponse.json({ error: list.length >= PER_DAY ? `You've made ${PER_DAY} AI pictures today. Try again tomorrow.`
        : `You have ${PER_DAY - list.length} AI pictures left today. Ask for fewer.` }, { status: 429 });
    }
    // Counted before the call, so parallel requests can't go over the limit; given back if nothing comes out.
    const stamps = Array.from({ length: f.count }, () => Date.now());
    list.push(...stamps);
    try {
      const images = f.action === "upscale" ? await upscale({ image, prompt: f.prompt })
        : f.action === "edit" ? await repaint({ image, mask, marked, prompt: f.prompt, aspect: f.aspect, count: f.count })
        : await render({
          image, reference: f.action === "render" ? reference : undefined, aspect: f.aspect, count: f.count,
          prompt: f.prompt, style: f.style, fidelity: f.fidelity, variation: f.action === "vary",
        });
      list.splice(list.length - f.count + images.length, f.count - images.length);
      return NextResponse.json({ images, left: Math.max(0, PER_DAY - list.length) });
    } catch (e) {
      for (const s of stamps) { const i = list.lastIndexOf(s); if (i >= 0) list.splice(i, 1); }
      throw e;
    }
  } catch (e) {
    if (e instanceof RenderError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[render]", e);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
