import "server-only";
import { db } from "@/lib/db";
import { open } from "@/lib/auth/secretBox";
import type { MovieKeySet } from "@/lib/movies";

/**
 * Whether this person searches with the server's own TMDB key (TMDB_API_KEY) instead of bringing one: only the accounts listed
 * in MOVIES_SERVER_KEY_EMAILS (comma-separated), and only while the server has a key. Everyone else uses their own.
 */
export function usesServerMovieKey(email: string | null | undefined): boolean {
  if (!email || !process.env.TMDB_API_KEY) return false;
  const list = (process.env.MOVIES_SERVER_KEY_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}

/**
 * The TMDB (and OMDb) keys a person's movie searches use: the ones they saved, else the server's when their account is allowed
 * it (see usesServerMovieKey); null when they have none.
 */
export async function movieKeysOf(user: { id: string; email: string }): Promise<MovieKeySet | null> {
  const k = await db.movieKeys.findUnique({ where: { userId: user.id } });
  if (k) {
    try {
      return { tmdb: open(k.tmdbEnc), omdb: k.omdbEnc ? open(k.omdbEnc) : null };
    } catch { /* unreadable: fall through */ }
  }
  return usesServerMovieKey(user.email) ? { tmdb: process.env.TMDB_API_KEY!, omdb: null } : null;
}
