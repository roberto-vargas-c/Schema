import { NextResponse } from "next/server";
import { z } from "zod";
import { boardAndAccess } from "@/lib/boardAccess";
import { RenderError, downloadStock, searchStock } from "@/lib/render";
import { credsFor } from "@/lib/renderUsage";
import { recordUse } from "@/lib/usage";

/** Stock pictures each person may take an hour on the server's Magnific key (their own connected account has no limit here). */
const PER_HOUR = Number(process.env.STOCK_DOWNLOADS_PER_HOUR ?? 60);
const recent = new Map<string, number[]>();
function allow(userId: string) {
  const now = Date.now();
  const list = (recent.get(userId) ?? []).filter((t) => now - t < 3600_000);
  if (list.length >= PER_HOUR) { recent.set(userId, list); return false; }
  list.push(now);
  recent.set(userId, list);
  return true;
}

async function editor(req: Request, id: string) {
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit || !r.user) return { error: NextResponse.json({ error: "Sign in with edit access to use stock pictures on this board." }, { status: 403 }) };
  const creds = await credsFor(r.user.id);
  if (creds?.provider !== "magnific") return { error: NextResponse.json({ error: "Stock pictures need Magnific. Connect your Magnific account in the AI render panel." }, { status: 503 }) };
  return { userId: r.user.id, creds };
}
const failed = (e: unknown) => {
  if (e instanceof RenderError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error("[stock]", e);
  return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
};

/** Stock photos for a search phrase (`q`), for the Color swatches plug-in: { pictures: [{ id, title, preview, author, page }] }, and `tried` (see searchStock) when there are none. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const who = await editor(req, id);
  if ("error" in who) return who.error;
  const q = z.string().trim().min(2).max(120).safeParse(new URL(req.url).searchParams.get("q"));
  if (!q.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  try {
    const { pictures, tried } = await searchStock(q.data, who.creds);
    // with nothing found, what was asked and what came back goes along, for the browser's console
    return NextResponse.json(pictures.length ? { pictures } : { pictures, tried });
  } catch (e) { return failed(e); }
}

/**
 * Downloads one stock photo ({ id }) through Magnific and answers with it as a data URI ({ image }); the board crops it or cuts
 * its object out and uploads the result like any other picture. Nothing is stored here.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const who = await editor(req, id);
  if ("error" in who) return who.error;
  const body = z.object({ id: z.number().int().positive() }).safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  if (!who.creds.own && !allow(who.userId)) return NextResponse.json({ error: `You've taken ${PER_HOUR} stock pictures in the last hour. Try again later, or connect your own Magnific account.` }, { status: 429 });
  await recordUse("stock.download", who.userId);
  try {
    return NextResponse.json({ image: await downloadStock(body.data.id, who.creds) });
  } catch (e) { return failed(e); }
}
