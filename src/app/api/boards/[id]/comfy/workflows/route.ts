import { NextResponse } from "next/server";
import { z } from "zod";
import { boardAndAccess } from "@/lib/boardAccess";
import { COMFY_MAX_BYTES, ComfyFormatError, comfyGraph } from "@/lib/board/comfy";
import { comfyAddWorkflow } from "@/lib/comfy";

const Body = z.object({ name: z.string().trim().min(1).max(80), workflow: z.string().min(2).max(COMFY_MAX_BYTES) });

/**
 * Adds a ComfyUI workflow to the board's workspace: its name and the file ComfyUI exports with File → Export (API), as text.
 * Answers with what the workflow takes from the board (see comfyPorts).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit || !r.user) return NextResponse.json({ error: "Sign in with edit access to add a workflow." }, { status: 403 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That file is too big or isn't a ComfyUI workflow." }, { status: 400 });
  try {
    let json: unknown;
    try { json = JSON.parse(parsed.data.workflow); } catch { throw new ComfyFormatError("That file isn't a ComfyUI workflow."); }
    return NextResponse.json({ workflow: await comfyAddWorkflow(r.board.workspaceId, r.user.id, parsed.data.name, comfyGraph(json)) });
  } catch (e) {
    if (e instanceof ComfyFormatError) return NextResponse.json({ error: e.message }, { status: 422 });
    console.error("[comfy] add", e);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
