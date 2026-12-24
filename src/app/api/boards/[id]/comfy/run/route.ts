import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { boardAndAccess } from "@/lib/boardAccess";
import { comfyPorts, fillWorkflow, type ComfyGraph } from "@/lib/board/comfy";
import { ComfyError, comfyCredsFor, comfySubmit, comfyUpload } from "@/lib/comfy";
import { PER_DAY, usedToday } from "@/lib/renderUsage";

const MAX_BYTES = 8 * 1024 * 1024;
const PICTURE = new Set(["image/png", "image/jpeg", "image/webp"]);
const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const Texts = z.record(z.string().max(40), z.string().max(8000));

/**
 * Starts a run of one of the workspace's ComfyUI workflows on Comfy Cloud. A form with `workflow` (its id), `texts` (JSON: the
 * words for its text ports, by port key), `keepSeed` ("1" to leave its seeds as they are) and one picture per picture port, in
 * a field named `picture:<port key>`. Answers with the job to ask after (see the run's own route); nothing waits here.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit || !r.user) return NextResponse.json({ error: "Sign in with edit access to run a workflow on this board." }, { status: 403 });
  const userId = r.user.id;
  const creds = await comfyCredsFor(userId);
  if (!creds) return NextResponse.json({ error: "ComfyUI workflows aren't set up yet. Connect your Comfy Cloud account first." }, { status: 503 });
  const form = await req.formData().catch(() => null);
  const wid = form?.get("workflow");
  let texts: Record<string, string> = {};
  try { texts = Texts.parse(JSON.parse(String(form?.get("texts") ?? "{}"))); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  if (!form || typeof wid !== "string") return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const w = await db.comfyWorkflow.findFirst({ where: { id: wid, workspaceId: r.board.workspaceId }, select: { graph: true } });
  if (!w) return NextResponse.json({ error: "This workflow was removed from the workspace. Pick another one." }, { status: 404 });
  if (!creds.own && (await usedToday(userId)) >= PER_DAY) {
    return NextResponse.json({ error: `You've used today's ${PER_DAY} AI runs. Try again tomorrow, or connect your own Comfy Cloud account.` }, { status: 429 });
  }
  try {
    const graph = JSON.parse(w.graph) as ComfyGraph;
    const pictures: Record<string, unknown> = {};
    for (const p of comfyPorts(graph).ports.filter((p) => p.kind === "picture")) {
      const file = form.get(`picture:${p.key}`);
      if (!(file instanceof File)) continue;
      if (!PICTURE.has(file.type)) throw new ComfyError("Pictures must be PNG, JPEG or WebP.", 415);
      if (file.size > MAX_BYTES) throw new ComfyError(`That picture is too big (${MAX_BYTES / 1024 / 1024} MB at most).`, 413);
      pictures[p.key] = await comfyUpload(creds, file, `schema-${p.key.replace(/\W/g, "-")}-${Date.now().toString(36)}.${EXT[file.type]}`);
    }
    const seed = form.get("keepSeed") === "1" ? undefined : Math.floor(Math.random() * 2 ** 48);
    const run = await comfySubmit(creds, fillWorkflow(graph, { pictures, texts, seed }));
    await db.renderUse.create({ data: { userId, boardId: id, kind: "workflow", provider: "comfy", images: 1, credits: null, cents: null, own: !!creds.own } });
    return NextResponse.json({ run, own: !!creds.own });
  } catch (e) {
    if (e instanceof ComfyError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[comfy] run", e);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
