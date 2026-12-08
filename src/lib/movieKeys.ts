import "server-only";
import { db } from "@/lib/db";
import { open } from "@/lib/auth/secretBox";
import type { MovieKeySet } from "@/lib/movies";

/** The TMDB (and OMDb) keys a person saved for the Movies plug-in; null when they haven't saved a TMDB key. */
export async function movieKeysOf(userId: string): Promise<MovieKeySet | null> {
  const k = await db.movieKeys.findUnique({ where: { userId } });
  if (!k) return null;
  try {
    return { tmdb: open(k.tmdbEnc), omdb: k.omdbEnc ? open(k.omdbEnc) : null };
  } catch { return null; }
}
