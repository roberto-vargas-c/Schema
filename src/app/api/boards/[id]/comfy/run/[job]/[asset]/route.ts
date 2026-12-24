import { NextResponse } from "next/server";
import { boardAndAccess } from "@/lib/boardAccess";
import { ComfyError, comfyCredsFor, comfyJob, comfyOutput } from "@/lib/comfy";

/** A picture a finished run made, passed on from Comfy Cloud so the board can keep it as one of its own files. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; job: string; asset: string }> }) {
  const { id, job, asset } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit || !r.user) return NextResponse.json({ error: "Sign in with edit access to run a workflow on this board." }, { status: 403 });
  const creds = await comfyCredsFor(r.user.id);
  if (!creds) return NextResponse.json({ error: "ComfyUI workflows aren't set up yet. Connect your Comfy Cloud account first." }, { status: 503 });
  try {
    // only what that run made: the account's other files stay out of reach
    const pic = (await comfyJob(creds, job))?.pictures?.find((p) => p.id === asset);
    if (!pic) return NextResponse.json({ error: "No such picture." }, { status: 404 });
    const res = await comfyOutput(creds, asset);
    const type = (res.headers.get("content-type") ?? "").split(";")[0];
    return new Response(res.body, { headers: { "content-type": type.startsWith("image/") ? type : pic.type.startsWith("image/") ? pic.type : "image/png", "cache-control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ComfyError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[comfy] output", e);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
