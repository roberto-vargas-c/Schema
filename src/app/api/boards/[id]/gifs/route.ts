import { boardAndAccess } from "@/lib/boardAccess";
import { gifSearchEnabled, searchGifs } from "@/lib/gifSearch";

// GIF search for the sticker picker (trending when there's no query). Editors of the board only, so the key's
// quota is spent on people adding to a board. The picked GIF is then copied to the board's own files through /fetch.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sp = new URL(req.url).searchParams;
  const r = await boardAndAccess(id, sp.get("share"));
  if (!r?.access.canEdit) return Response.json({ error: "Not allowed" }, { status: 403 });
  if (!gifSearchEnabled()) return Response.json({ error: "GIF search isn't set up on this server. An admin needs to add KLIPY_API_KEY." }, { status: 503 });
  try {
    const page = await searchGifs(sp.get("q") ?? "", Number(sp.get("page") ?? 1));
    return Response.json(page, { headers: { "cache-control": "private, max-age=300" } });
  } catch {
    return Response.json({ error: "GIF search isn't answering right now" }, { status: 502 });
  }
}
