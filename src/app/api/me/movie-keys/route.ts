import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { seal } from "@/lib/auth/secretBox";
import { omdbKeyWorks, tmdbKeyWorks } from "@/lib/movies";
import { usesServerMovieKey } from "@/lib/movieKeys";

// The Movies plug-in's keys: every person searches TMDB with their own key (and can add their own OMDb key for the IMDb, Rotten
// Tomatoes and Metacritic ratings). TMDB and OMDb have no sign-in flow for apps, only API keys, so these are keys the person
// pasted, checked with the service, then sealed.

const KEY = /^[\w.-]+$/;
const Body = z.object({
  tmdb: z.string().trim().min(16, "That doesn't look like a TMDB API key").max(400).regex(KEY, "That doesn't look like a TMDB API key").optional(),
  omdb: z.string().trim().max(40).regex(/^[\w-]*$/, "That doesn't look like an OMDb API key").optional(),
});

/** Whether this person has keys saved, and the last 4 characters of each. */
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ signedIn: false, tmdb: null, omdb: null });
  // `server`: this account may search with the server's TMDB key when it has saved none of its own.
  const k = await db.movieKeys.findUnique({ where: { userId: user.id }, select: { tmdbHint: true, omdbHint: true } });
  return NextResponse.json({
    signedIn: true, tmdb: k?.tmdbHint ?? null, omdb: k?.omdbHint ?? null, serverOmdb: !!process.env.OMDB_API_KEY, server: usesServerMovieKey(user.email),
  });
}

/** Saves the TMDB key and/or the OMDb key (an empty OMDb key removes it). */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Paste your API key" }, { status: 400 });
  const { tmdb, omdb } = parsed.data;
  const existing = await db.movieKeys.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (!tmdb && !existing) return NextResponse.json({ error: "Paste your TMDB API key first" }, { status: 400 });
  try {
    if (tmdb && !(await tmdbKeyWorks(tmdb))) {
      return NextResponse.json({ error: "TMDB didn't accept that key. Copy the API key or the read access token again from themoviedb.org → Settings → API." }, { status: 400 });
    }
    if (omdb && !(await omdbKeyWorks(omdb))) {
      return NextResponse.json({ error: "OMDb didn't accept that key. It works once you click the activation link OMDb emailed you." }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: "Couldn't check the key right now. Try again in a minute." }, { status: 502 });
  }
  const data: { tmdbEnc?: string; tmdbHint?: string; omdbEnc?: string | null; omdbHint?: string | null } = {};
  if (tmdb) { data.tmdbEnc = seal(tmdb); data.tmdbHint = tmdb.slice(-4); }
  if (omdb !== undefined) { data.omdbEnc = omdb ? seal(omdb) : null; data.omdbHint = omdb ? omdb.slice(-4) : null; }
  const select = { tmdbHint: true, omdbHint: true } as const;
  const k = existing
    ? await db.movieKeys.update({ where: { userId: user.id }, data, select })
    : await db.movieKeys.create({ data: { userId: user.id, tmdbEnc: data.tmdbEnc!, tmdbHint: data.tmdbHint!, omdbEnc: data.omdbEnc ?? null, omdbHint: data.omdbHint ?? null }, select });
  return NextResponse.json({ ok: true, tmdb: k.tmdbHint, omdb: k.omdbHint });
}

/** Forgets both keys. */
export async function DELETE() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  await db.movieKeys.deleteMany({ where: { userId: user.id } });
  return NextResponse.json({ ok: true });
}
