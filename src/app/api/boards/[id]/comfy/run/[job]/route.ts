import { NextResponse } from "next/server";
import { boardAndAccess } from "@/lib/boardAccess";
import { ComfyError, comfyCredsFor, comfyJob } from "@/lib/comfy";

async function answer(req: Request, params: Promise<{ id: string; job: string }>, cancel: boolean) {
  const { id, job } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit || !r.user) return NextResponse.json({ error: "Sign in with edit access to run a workflow on this board." }, { status: 403 });
  const creds = await comfyCredsFor(r.user.id);
  if (!creds) return NextResponse.json({ error: "ComfyUI workflows aren't set up yet. Connect your Comfy Cloud account first." }, { status: 503 });
  try {
    const run = await comfyJob(creds, job, cancel);
    return run ? NextResponse.json({ run }) : NextResponse.json({ error: "Comfy Cloud no longer knows this run." }, { status: 404 });
  } catch (e) {
    if (e instanceof ComfyError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[comfy] job", e);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}

/** How a run is doing: waiting, running (and how far), or done with the pictures it made. The board asks every few seconds. */
export const GET = (req: Request, { params }: { params: Promise<{ id: string; job: string }> }) => answer(req, params, false);
/** Stops a run. */
export const DELETE = (req: Request, { params }: { params: Promise<{ id: string; job: string }> }) => answer(req, params, true);
