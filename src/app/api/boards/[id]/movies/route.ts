import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { boardAndAccess } from "@/lib/boardAccess";
import { BadMovieKey, MovieNotFound, isTmdbImage, movieFor, searchMovies } from "@/lib/movies";
import { movieKeysOf } from "@/lib/movieKeys";
import { currentUser } from "@/lib/session";
import { DB_MAX_BYTES, mediaBucket } from "@/lib/media";
import { createDbAsset } from "@/lib/assetBytes";
import { fetchPublic, readLimited } from "@/lib/safeFetch";

const noKey = () => Response.json({ error: "Connect your TMDB key to search movies", needsKey: true }, { status: 412 });

// Movies plug-in. Editors of the board only, each with their own TMDB key (see /api/me/movie-keys).
//   ?q=Perfect Days&page=1   search (a title, optionally with its year in brackets)
//   ?url=<IMDb, Letterboxd or TMDB link>  or  ?tmdb=<id>   everything a movie card shows
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sp = new URL(req.url).searchParams;
  const r = await boardAndAccess(id, sp.get("share"));
  if (!r?.access.canEdit) return Response.json({ error: "Not allowed" }, { status: 403 });
  const user = await currentUser();
  const keys = user && (await movieKeysOf(user));
  if (!keys) return noKey();
  try {
    const tmdb = Number(sp.get("tmdb"));
    if (sp.has("url") || (Number.isInteger(tmdb) && tmdb > 0)) {
      const full = await movieFor(keys, sp.has("url") ? sp.get("url")! : { tmdb });
      // Never kept by the browser: "Update scores" has to ask the sites again, not get back the answer from an hour ago.
      return Response.json(full, { headers: { "cache-control": "no-store" } });
    }
    const page = await searchMovies(keys.tmdb, sp.get("q") ?? "", Number(sp.get("page") ?? 1) || 1);
    return Response.json(page, { headers: { "cache-control": "private, max-age=600" } });
  } catch (e) {
    if (e instanceof BadMovieKey) return Response.json({ error: "TMDB no longer accepts your key. Connect it again.", needsKey: true }, { status: 412 });
    if (e instanceof MovieNotFound) return Response.json({ error: "Couldn't find that movie" }, { status: 404 });
    return Response.json({ error: "Movie search isn't answering right now" }, { status: 502 });
  }
}

// Copies a poster from TMDB into the board's own files, server to server, so the card keeps it, viewers of a shared board see
// it and the board can be exported. Body: { url } on image.tmdb.org. Answers { url } of the board's copy.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await boardAndAccess(id, new URL(req.url).searchParams.get("share"));
  if (!r?.access.canEdit) return Response.json({ error: "Not allowed" }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
  let url: URL;
  try { url = new URL(typeof body?.url === "string" ? body.url : ""); } catch { return Response.json({ error: "Invalid link" }, { status: 400 }); }
  if (!isTmdbImage(url)) return Response.json({ error: "Only posters from movie search can be added this way" }, { status: 400 });
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    const { res } = await fetchPublic(url, { timeoutMs: 15000, headers: { accept: "image/jpeg,image/*;q=0.8" } });
    if (!res.ok) return Response.json({ error: `TMDB answered ${res.status}` }, { status: 502 });
    bytes = await readLimited(res, Math.min(DB_MAX_BYTES, 5 * 1024 * 1024));
  } catch {
    return Response.json({ error: "Couldn't download the poster" }, { status: 502 });
  }
  // The file is checked, not the header the CDN sent: JPEG, PNG or WebP.
  const b = bytes;
  const type = b[0] === 0xff && b[1] === 0xd8 ? "image/jpeg"
    : b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 ? "image/png"
      : String.fromCharCode(...b.subarray(8, 12)) === "WEBP" ? "image/webp" : null;
  if (!type) return Response.json({ error: "That wasn't a picture" }, { status: 415 });
  const aid = randomBytes(16).toString("hex");
  const bucket = mediaBucket();
  if (bucket) {
    await bucket.put(aid, bytes, { httpMetadata: { contentType: type } });
    await db.asset.create({ data: { id: aid, boardId: id, mimeType: type, storage: "r2", size: bytes.length }, select: { id: true } });
  } else {
    await createDbAsset(aid, id, type, bytes.length, bytes);
  }
  return Response.json({ url: `/api/assets/${aid}` });
}
