import { NextResponse } from "next/server";
import { appBoard } from "@/lib/appBoard";
import { RENDER_STYLES } from "@/lib/board/render";
import { PER_DAY, credsFor, usedToday } from "@/lib/renderUsage";
import { runRender } from "@/lib/renderRun";

/** For the Rhino plug-in's render panel: whether AI renders work for this person, how many they have left today, and the looks to pick from. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await appBoard(req, id);
  if (r.error) return r.error;
  const [creds, used] = await Promise.all([credsFor(r.caller.user.id), usedToday(r.caller.user.id)]);
  return NextResponse.json({
    enabled: !!creds, own: !!creds?.own, left: creds?.own ? null : Math.max(0, PER_DAY - used), perDay: PER_DAY,
    styles: RENDER_STYLES.map((s) => ({ id: s.id, name: s.name })),
  }, { headers: { "cache-control": "no-store" } });
}

/**
 * For the Rhino plug-in: an AI render of a viewport, made for a board the person can edit and counted like the renders
 * they make on the board (the same daily limit, or their own Magnific account). The same form as the board's own render
 * route (see runRender): "action" (render), "image" (the viewport), "prompt", "style", "fidelity", "aspect"…
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await appBoard(req, id);
  if (r.error) return r.error;
  return runRender(req, r.caller.user.id, id);
}
