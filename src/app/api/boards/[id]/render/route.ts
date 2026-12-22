import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { boardAndAccess } from "@/lib/boardAccess";
import { MAX_REFS, RENDER_MODELS, RENDER_STYLES, costOf, modelFor, type RenderKind } from "@/lib/board/render";
import { RenderError, dataUri, render, repaint, upscale } from "@/lib/render";
import { PER_DAY, credsFor, usageSummary, usedToday } from "@/lib/renderUsage";

const MAX_BYTES = 8 * 1024 * 1024;
const PICTURE = new Set(["image/png", "image/jpeg", "image/webp"]);
/** Pictures asked for and not yet made, per person, so requests running side by side can't pass the daily limit together. */
const pending = new Map<string, number>();

const fields = z.object({
  action: z.enum(["render", "vary", "edit", "upscale"]),
  prompt: z.string().trim().max(4000).default(""),
  style: z.enum(RENDER_STYLES.map((s) => s.id) as [string, ...string[]]).optional(),
  fidelity: z.enum(["exact", "balanced", "free"]).default("balanced"),
  count: z.coerce.number().int().min(1).max(4).default(1),
  aspect: z.string().regex(/^\d{1,2}:\d{1,2}$/).default("1:1"),
  model: z.enum(RENDER_MODELS.map((m) => m.id) as [string, ...string[]]).optional(),
  /** How big the pictures come out, with Magnific; the model's own size when left out or when it doesn't make that one. */
  size: z.enum(["1k", "2k", "4k"]).optional(),
  /** "1" when the last reference picture is a sheet of several (more references than the model reads at a time). */
  sheet: z.literal("1").optional(),
});

/**
 * What the panel needs: whether renders work for this person and through which service, whether they connected their own Magnific
 * account, how many pictures they have left today on the server's key, and their credits counter.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit || !r.user) return NextResponse.json({ enabled: false, provider: null, signedIn: false, left: 0, perDay: PER_DAY });
  const [creds, conn, used, usage] = await Promise.all([
    credsFor(r.user.id), db.magnificConnection.findUnique({ where: { userId: r.user.id }, select: { keyHint: true, createdAt: true } }),
    usedToday(r.user.id), usageSummary(r.user.id),
  ]);
  return NextResponse.json({
    enabled: !!creds, provider: creds?.provider ?? null, own: !!creds?.own, signedIn: true,
    connected: conn ? { hint: conn.keyHint, since: conn.createdAt.toISOString() } : null,
    left: creds?.own ? null : Math.max(0, PER_DAY - used), perDay: PER_DAY, usage,
  });
}

/**
 * Makes AI renders (and upscales, with Magnific). A form with the action, prompt, style, fidelity, count, aspect and, with Magnific, the
 * model and size (see RENDER_MODELS; one that can't do the action falls back to the default), and the pictures:
 * `image` (the selection as the board shows it, or the picture to change; a render may leave it out and start from the prompt and
 * references alone), optionally `reference` (pictures whose look to match, one field each, at most MAX_REFS),
 * `mask` (white where to repaint) and `marked` (the picture with the part to repaint highlighted, for Magnific, which has no masks).
 * Answers with the new pictures as data URIs (the board uploads them like any other picture) and the estimated cost.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit || !r.user) return NextResponse.json({ error: "Sign in with edit access to render on this board." }, { status: 403 });
  const userId = r.user.id;
  const creds = await credsFor(userId);
  if (!creds) return NextResponse.json({ error: "AI renders aren't set up yet. Connect your Magnific account, or ask an admin to add MAGNIFIC_API_KEY." }, { status: 503 });

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const parsed = fields.safeParse(Object.fromEntries(["action", "prompt", "style", "fidelity", "count", "aspect", "model", "size", "sheet"].flatMap((k) => {
    const v = form.get(k);
    return typeof v === "string" && v !== "" ? [[k, v]] : [];
  })));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const f = parsed.data;
  if (f.action === "upscale") f.count = 1;
  const kind: RenderKind = f.action === "vary" ? "variation" : f.action;
  const model = creds.provider === "magnific" && kind !== "upscale" ? modelFor(kind, f.model).id : undefined;

  const picture = async (name: string, file: FormDataEntryValue | null = form.get(name)) => {
    if (!(file instanceof File)) return undefined;
    if (!PICTURE.has(file.type)) throw new RenderError("Pictures must be PNG, JPEG or WebP.", 415);
    const max = f.action === "upscale" ? 2 * MAX_BYTES : MAX_BYTES;
    if (file.size > max) throw new RenderError(`That picture is too big (${max / 1024 / 1024} MB at most).`, 413);
    return dataUri(await file.arrayBuffer(), file.type);
  };

  let reserved = 0;
  try {
    const [image, mask, marked] = [await picture("image"), await picture("mask"), await picture("marked")];
    const refFiles = form.getAll("reference");
    if (refFiles.length > MAX_REFS) return NextResponse.json({ error: `At most ${MAX_REFS} reference pictures.` }, { status: 400 });
    const references = (await Promise.all(refFiles.map((v) => picture("reference", v)))).filter((x): x is string => !!x);
    if (!image && !(f.action === "render" && (f.prompt || references.length))) {
      return NextResponse.json({ error: "Nothing to render: select something on the board." }, { status: 400 });
    }
    if (f.action === "edit" && !f.prompt) return NextResponse.json({ error: "Say what to change." }, { status: 400 });
    if (!creds.own) {
      const used = (await usedToday(userId)) + (pending.get(userId) ?? 0);
      if (used + f.count > PER_DAY) {
        return NextResponse.json({ error: used >= PER_DAY ? `You've made ${PER_DAY} AI pictures today. Try again tomorrow, or connect your own Magnific account.`
          : `You have ${PER_DAY - used} AI pictures left today. Ask for fewer.` }, { status: 429 });
      }
      reserved = f.count;
      pending.set(userId, (pending.get(userId) ?? 0) + reserved);
    }
    const withReference = f.action === "render" && references.length > 0;
    const images = f.action === "upscale" ? await upscale({ image: image!, prompt: f.prompt }, creds)
      : f.action === "edit" ? await repaint({ image: image!, mask, marked, prompt: f.prompt, aspect: f.aspect, count: f.count, model, size: f.size }, creds)
      : await render({
        image, references: f.action === "render" ? references : [], aspect: f.aspect, count: f.count,
        prompt: f.prompt, style: f.style, fidelity: f.fidelity, variation: f.action === "vary", model, size: f.size, sheet: !!f.sheet && references.length > 0,
      }, creds);
    const each = costOf(creds.provider, kind, withReference, model, f.size);
    const cost = { credits: each.credits != null ? each.credits * images.length : null, cents: each.cents != null ? each.cents * images.length : null };
    await db.renderUse.create({
      data: { userId, boardId: id, kind, provider: creds.provider, images: images.length, credits: cost.credits, cents: cost.cents, own: !!creds.own },
    });
    return NextResponse.json({ images, cost, own: !!creds.own });
  } catch (e) {
    if (e instanceof RenderError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[render]", e);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  } finally {
    if (reserved) pending.set(userId, Math.max(0, (pending.get(userId) ?? 0) - reserved));
  }
}
