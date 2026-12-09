"use client";

import { makeElement, type BoardElement, type EmbedElement, type Movie } from "@/lib/board/types";
import { movieCardSize, movieUrl, type MovieCardStyle, type MovieSite } from "@/lib/movieLinks";

/** What the server answers about one movie. */
export type MovieMissing = { source: "OMDb" | "Letterboxd" | "MUBI"; why: string };
export type MovieFull = { movie: Movie; poster: string | null; overview?: string; missing?: MovieMissing[] };

const SCORES: Record<MovieMissing["source"], string> = { OMDb: "IMDb and Rotten Tomatoes", Letterboxd: "Letterboxd", MUBI: "MUBI" };

/** One line on the scores that didn't come back, by site, with the reason the site gave: "" when every site answered. */
export function missingNote(fulls: (MovieFull | null | undefined)[]): string {
  const by = new Map<MovieMissing["source"], { n: number; why: Set<string> }>();
  for (const m of fulls.flatMap((f) => f?.missing ?? [])) {
    const b = by.get(m.source) ?? { n: 0, why: new Set<string>() };
    b.n++; b.why.add(m.why); by.set(m.source, b);
  }
  return [...by].map(([s, b]) => `${SCORES[s]} missing for ${b.n} (${s === "OMDb" ? "OMDb: " : ""}${[...b.why].join(", ")})`).join("; ");
}
export type MovieHit = { tmdbId: number; title: string; year?: string; poster: string | null; overview?: string };

const shareQ = (share?: string | null) => (share ? `&share=${encodeURIComponent(share)}` : "");

async function answer<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Movie search failed");
  return res.json();
}

export const searchMovies = (boardId: string, share: string | null | undefined, q: string, page = 1) =>
  fetch(`/api/boards/${boardId}/movies?q=${encodeURIComponent(q)}&page=${page}${shareQ(share)}`).then((r) => answer<{ items: MovieHit[]; hasNext: boolean }>(r));

/** Everything a card shows, for a link (IMDb, Letterboxd, MUBI, TMDB) or a TMDB id. */
export const loadMovie = (boardId: string, share: string | null | undefined, ref: { url: string } | { tmdb: number }) =>
  fetch(`/api/boards/${boardId}/movies?${"url" in ref ? `url=${encodeURIComponent(ref.url)}` : `tmdb=${ref.tmdb}`}${shareQ(share)}`).then((r) => answer<MovieFull>(r));

/** Copies a poster into the board's own files; null when that fails (the card then shows a placeholder). */
export async function copyPoster(boardId: string, share: string | null | undefined, url: string): Promise<string | null> {
  try {
    const r = await fetch(`/api/boards/${boardId}/movies?${shareQ(share).slice(1)}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url }),
    });
    return r.ok ? ((await r.json()) as { url: string }).url : null;
  } catch { return null; }
}

// The card style and the site cards open on are remembered on this device.
const STYLE_KEY = "schema.movies.style", SITE_KEY = "schema.movies.site";
export const getMovieStyle = (): MovieCardStyle => {
  const v = typeof localStorage !== "undefined" ? localStorage.getItem(STYLE_KEY) : null;
  // "poster" (a card without details) is no longer offered: those people get the full card.
  return v === "list" ? v : "details";
};
export const setMovieStyle = (s: MovieCardStyle) => { try { localStorage.setItem(STYLE_KEY, s); } catch { /* private mode */ } };
export const getMovieSite = (): MovieSite => {
  const v = typeof localStorage !== "undefined" ? localStorage.getItem(SITE_KEY) : null;
  return v === "letterboxd" || v === "tmdb" ? v : "imdb";
};
export const setMovieSite = (s: MovieSite) => { try { localStorage.setItem(SITE_KEY, s); } catch { /* private mode */ } };

/** The fields that make a link card a movie card. `url`: the link that was pasted, else the page on the chosen site. */
export function movieCardFields(full: MovieFull, o: { url?: string; site: MovieSite; style: MovieCardStyle; image?: string | null }) {
  const m = full.movie;
  const url = o.url ?? movieUrl(m, o.site);
  let site = "TMDB";
  try { site = new URL(url).hostname.replace(/^www\./, ""); } catch { /* keep */ }
  return {
    ...movieCardSize(m, o.style), url, site, title: m.year ? `${m.title} (${m.year})` : m.title,
    ...(full.overview && { description: full.overview }), ...(o.image && { image: o.image }),
    fill: "#ffffff", stroke: "#cbd5e1",
  } satisfies Partial<EmbedElement>;
}

export function movieElement(full: MovieFull, o: Parameters<typeof movieCardFields>[1]): EmbedElement {
  const el = makeElement("embed", 0, 0, movieCardFields(full, o) as Partial<BoardElement>) as EmbedElement;
  el.meta = { movie: full.movie };
  return el;
}

/** Lays cards out in rows of `cols` from (x, y), each row as tall as its tallest card. Returns their new places. */
export function gridPlaces(cards: { width: number; height: number }[], cols: number, x: number, y: number, gap = 24) {
  const out: { x: number; y: number }[] = [];
  const colW = Math.max(0, ...cards.map((c) => c.width));
  for (let i = 0; i < cards.length; i += cols) {
    const row = cards.slice(i, i + cols);
    row.forEach((_, j) => out.push({ x: x + j * (colW + gap), y }));
    y += Math.max(...row.map((c) => c.height)) + gap;
  }
  return out;
}
