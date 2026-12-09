// Movie search and details for the Movies plug-in.
//
// - TMDB (themoviedb.org) finds movies and gives the poster, release, director, cinematographer, languages, running time and
//   its own score. Every person uses their own TMDB key (an API key or a read access token from themoviedb.org → Settings →
//   API), saved sealed in MovieKeys. TMDB asks apps to credit it ("This product uses the TMDB API but is not endorsed or
//   certified by TMDB"), which the plug-in's panel does.
// - OMDb (omdbapi.com), optional, adds the IMDb, Rotten Tomatoes and Metacritic ratings and the awards: the person's own OMDb key
//   if they saved one, else the server's OMDB_API_KEY (omdbapi.com/apikey.aspx, 1,000 requests a day free).
// - Letterboxd and MUBI have no public API. Their film pages publish the average rating as schema.org data for search engines,
//   and those pages are read once per card like any link preview: Letterboxd's through letterboxd.com/tmdb/<id>, MUBI's at
//   the address it gives the title (checked against the title and year), or the page of a pasted Letterboxd or MUBI link.

import type { Movie, MovieRating } from "@/lib/board/types";
import { movieRef, type MovieRef } from "@/lib/movieLinks";
import { metaTag } from "@/lib/linkPreview";
import { fetchPublic } from "@/lib/safeFetch";

/** The keys one person's requests use. */
export type MovieKeySet = { tmdb: string; omdb?: string | null };

const TMDB = (process.env.TMDB_API_URL || "https://api.themoviedb.org/3").replace(/\/$/, "");
const IMG = "https://image.tmdb.org/t/p";

/** A poster on TMDB's image server (the only pictures the board copies for movie cards). */
export const isTmdbImage = (u: URL) => u.protocol === "https:" && u.hostname === "image.tmdb.org" && u.pathname.startsWith("/t/p/");

export type MovieHit = { tmdbId: number; title: string; year?: string; poster: string | null; overview?: string };
/** A site whose score didn't come back this time, and why (shown to the person, so they know it isn't the movie). */
export type MovieMissing = { source: "OMDb" | "Letterboxd" | "MUBI"; why: string };
export type MovieFull = { movie: Movie; poster: string | null; overview?: string; missing?: MovieMissing[] };

async function tmdb<T>(key: string, path: string, params: Record<string, string> = {}): Promise<T> {
  const u = new URL(TMDB + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const headers: Record<string, string> = { accept: "application/json" };
  // A v4 read access token (a JWT) goes in the header; a v3 API key in the query.
  if (key.startsWith("eyJ")) headers.authorization = `Bearer ${key}`;
  else u.searchParams.set("api_key", key);
  const res = await fetch(u, { headers, signal: AbortSignal.timeout(8000) });
  if (res.status === 404) throw new MovieNotFound();
  if (res.status === 401) throw new BadMovieKey();
  if (!res.ok) throw new Error(`TMDB answered ${res.status}`);
  return res.json() as Promise<T>;
}

export class MovieNotFound extends Error { constructor() { super("not found"); } }
/** TMDB turned the key down. */
export class BadMovieKey extends Error { constructor() { super("TMDB didn't accept the key"); } }

/** Whether TMDB accepts a key (an API key or a read access token). */
export async function tmdbKeyWorks(key: string): Promise<boolean> {
  try { await tmdb(key, "/configuration"); return true; } catch (e) { if (e instanceof BadMovieKey) return false; throw e; }
}

/** Whether OMDb accepts a key. */
export async function omdbKeyWorks(key: string): Promise<boolean> {
  const o = await omdb("tt0111161", key);
  return o?.Response === "True";
}

type RawHit = { id: number; title?: string; original_title?: string; release_date?: string; poster_path?: string | null; overview?: string };
const yearOf = (d?: string) => (d && /^\d{4}/.test(d) ? d.slice(0, 4) : undefined);

export function toHit(r: RawHit): MovieHit {
  return {
    tmdbId: r.id, title: r.title || r.original_title || "Untitled", year: yearOf(r.release_date),
    poster: r.poster_path ? `${IMG}/w185${r.poster_path}` : null,
    ...(r.overview && { overview: r.overview.slice(0, 300) }),
  };
}

/** "Perfect Days (2023)" searches for Perfect Days released in 2023. */
export function splitYear(q: string): { query: string; year?: string } {
  const m = q.trim().match(/^(.*\S)\s*\((\d{4})\)$/);
  return m ? { query: m[1], year: m[2] } : { query: q.trim() };
}

export async function searchMovies(key: string, q: string, page = 1): Promise<{ items: MovieHit[]; hasNext: boolean }> {
  const { query, year } = splitYear(q.slice(0, 120));
  if (!query) return { items: [], hasNext: false };
  const j = await tmdb<{ results?: RawHit[]; page?: number; total_pages?: number }>(key, "/search/movie", {
    query, include_adult: "false", language: "en-US", page: String(Math.max(1, Math.min(20, page))), ...(year && { primary_release_year: year }),
  });
  return { items: (j.results ?? []).map(toHit), hasNext: (j.page ?? 1) < (j.total_pages ?? 1) };
}

type RawDetails = RawHit & {
  imdb_id?: string | null; runtime?: number | null; vote_average?: number; vote_count?: number;
  genres?: { name: string }[]; spoken_languages?: { english_name?: string; name?: string; iso_639_1?: string }[]; original_language?: string;
  credits?: { crew?: { job?: string; name?: string }[] };
  release_dates?: { results?: { iso_3166_1: string; release_dates: { release_date: string; type: number }[] }[] };
};

/** Turns TMDB's answer (with credits and release dates) into a movie card's details. */
export function fromTmdb(d: RawDetails): MovieFull {
  const crew = d.credits?.crew ?? [];
  const names = (job: string) => Array.from(new Set(crew.filter((c) => c.job === job && c.name).map((c) => c.name!))).slice(0, 3);
  // TMDB's release date (the first in cinemas), with the country it was in when TMDB knows it; else the first release anywhere.
  let released = d.release_date || undefined, releasedIn: string | undefined;
  const all = (d.release_dates?.results ?? []).flatMap((r) => r.release_dates.map((x) => ({ day: x.release_date?.slice(0, 10), type: x.type, in: r.iso_3166_1 })));
  const same = all.filter((x) => x.day === released && x.type >= 2 && x.type <= 3);
  if (released && same.length) releasedIn = same.length === 1 ? same[0].in : undefined;
  else if (!released) {
    const first = all.filter((x) => x.day && x.type <= 3).sort((a, b) => a.day!.localeCompare(b.day!))[0];
    if (first) { released = first.day; releasedIn = first.in; }
  }
  const langs = d.spoken_languages ?? [];
  const original = langs.find((l) => l.iso_639_1 === d.original_language);
  const languages = Array.from(new Set([original, ...langs].filter(Boolean).map((l) => l!.english_name || l!.name || "").filter(Boolean)));
  const ratings: MovieRating[] = d.vote_average && (d.vote_count ?? 0) >= 10 ? [{ source: "TMDB", value: `${Math.round(d.vote_average * 10)}%` }] : [];
  const hit = toHit(d);
  return {
    movie: {
      title: hit.title, ...(hit.year && { year: hit.year }), tmdbId: d.id, ...(d.imdb_id && { imdbId: d.imdb_id }),
      ...(released && { released }), ...(releasedIn && { releasedIn }),
      directors: names("Director"), cinematography: names("Director of Photography"),
      ...(d.runtime && { runtime: d.runtime }), languages, genres: (d.genres ?? []).map((g) => g.name), ratings,
    },
    poster: d.poster_path ? `${IMG}/w500${d.poster_path}` : null,
    ...(hit.overview && { overview: hit.overview }),
  };
}

type RawOmdb = { Response?: string; imdbRating?: string; Ratings?: { Source: string; Value: string }[]; Awards?: string };

/** Adds OMDb's ratings and awards to a movie, in place. */
export function addOmdb(m: Movie, o: RawOmdb) {
  if (o.Response !== "True") return;
  const add = (source: MovieRating["source"], value?: string) => {
    if (!value || value === "N/A") return;
    m.ratings = [...m.ratings.filter((r) => r.source !== source), { source, value }];
  };
  for (const r of o.Ratings ?? []) {
    if (r.Source === "Internet Movie Database") add("IMDb", r.Value);
    else if (r.Source === "Rotten Tomatoes") add("Rotten Tomatoes", r.Value);
    else if (r.Source === "Metacritic") add("Metacritic", r.Value);
  }
  if (!m.ratings.some((r) => r.source === "IMDb") && o.imdbRating && o.imdbRating !== "N/A") add("IMDb", `${o.imdbRating}/10`);
  if (o.Awards && o.Awards !== "N/A") m.awards = o.Awards.replace(/\.$/, "");
  m.ratings.sort((a, b) => ORDER.indexOf(a.source) - ORDER.indexOf(b.source));
}
const ORDER: MovieRating["source"][] = ["IMDb", "Letterboxd", "MUBI", "Rotten Tomatoes", "Metacritic", "TMDB"];

async function omdb(imdbId: string, key: string | null | undefined): Promise<RawOmdb | null> {
  return key ? (await omdbAsk(imdbId, key)).o ?? null : null;
}

/** One OMDb answer, or why there was none: OMDb's own message ("Request limit reached!", "Invalid API key!"), or the HTTP status. */
async function omdbAsk(imdbId: string, key: string, retry = true): Promise<{ o?: RawOmdb; why?: string }> {
  let why: string;
  try {
    const u = new URL(process.env.OMDB_API_URL || "https://www.omdbapi.com/");
    u.searchParams.set("i", imdbId);
    u.searchParams.set("apikey", key);
    const res = await fetch(u, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(6000) });
    // OMDb answers a spent or wrong key with 401 and a JSON body that says which.
    const j = (await res.json().catch(() => null)) as (RawOmdb & { Error?: string }) | null;
    if (res.ok && j?.Response === "True") return { o: j };
    why = j?.Error || `HTTP ${res.status}`;
    if (j?.Error === "Incorrect IMDb ID." || j?.Error === "Movie not found!") return { why: "doesn't have this movie" };
    if (res.status < 500 || !retry) return { why };
  } catch { why = "couldn't be reached"; if (!retry) return { why }; }
  await new Promise((r) => setTimeout(r, 1000));
  return omdbAsk(imdbId, key, false);
}

/** OMDb with the person's own key, falling back to the server's when theirs is spent or refused. */
async function omdbFor(imdbId: string, own: string | null | undefined): Promise<{ o?: RawOmdb; why?: string }> {
  const server = process.env.OMDB_API_KEY;
  if (!own && !server) return { why: "no OMDb key is set up" };
  const first = await omdbAsk(imdbId, (own || server)!);
  if (first.o || !own || !server || own === server || first.why === "doesn't have this movie") return first;
  const backup = await omdbAsk(imdbId, server);
  return backup.o ? backup : { why: first.why };
}

/** A page's schema.org rating (the JSON-LD it publishes for search engines), as "4.3/5". */
export function aggregateRating(html: string): string | undefined {
  const m = html.match(/"aggregateRating"\s*:\s*\{([^{}]*)\}/)?.[1];
  if (!m) return undefined;
  const num = (k: string) => Number(m.match(new RegExp(`"${k}"\\s*:\\s*"?([\\d.]+)`))?.[1]);
  const v = num("ratingValue"), best = num("bestRating") || 5;
  return Number.isFinite(v) && v > 0 ? `${v.toFixed(1)}/${best}` : undefined;
}

/** What a Letterboxd film page says about itself: its TMDB id, title and year, and Letterboxd's average rating. */
export function parseLetterboxd(html: string): { tmdbId?: number; title?: string; year?: string; rating?: string } {
  const tmdbId = Number(html.match(/data-tmdb-id\s*=\s*["'](\d{1,9})["']/)?.[1] ?? html.match(/themoviedb\.org\/movie\/(\d{1,9})/)?.[1]);
  const t = metaTag(html, "og:title")?.match(/^(.*?)(?:\s*\((\d{4})\))?$/);
  const avg = metaTag(html, "twitter:data2")?.match(/^([\d.]+) out of 5$/)?.[1];
  const rating = avg ? `${Number(avg).toFixed(1)}/5` : aggregateRating(html);
  return {
    ...(Number.isFinite(tmdbId) && tmdbId > 0 && { tmdbId }),
    ...(t?.[1] && { title: t[1] }), ...(t?.[2] && { year: t[2] }),
    ...(rating && { rating }),
  };
}

/** What a MUBI film page says: its title and year ("Perfect Days (2023) | MUBI"), and MUBI's average rating out of 5. */
export function parseMubi(html: string): { title?: string; year?: string; rating?: string } {
  const t = metaTag(html, "og:title")?.replace(/\s*\|\s*MUBI$/i, "").match(/^(.*?)(?:\s*\((\d{4})\))?$/);
  const rating = aggregateRating(html);
  return { ...(t?.[1] && { title: t[1] }), ...(t?.[2] && { year: t[2] }), ...(rating && { rating }) };
}

/** The slug MUBI gives a film: "Perfect Days" → perfect-days, "Amélie" → amelie. */
export const mubiSlug = (title: string) =>
  title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, "and").replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const UA = "Mozilla/5.0 (compatible; SchemaLinkPreview/1.0)";

/** A public page, read like a link preview: its HTML, or null when it isn't there. */
async function page(url: string): Promise<string | null> {
  return (await pageOr(url)).html ?? null;
}

/** A page's HTML, or why there was none: "not found" for a 404, else how the site turned us away. */
async function pageOr(url: string, retry = true): Promise<{ html?: string; why?: string }> {
  let why: string;
  try {
    const { res } = await fetchPublic(new URL(url), { timeoutMs: 8000, headers: { "user-agent": UA, accept: "text/html" } });
    if (res.ok) return { html: (await res.text()).slice(0, 600_000) };
    res.body?.cancel().catch(() => {});
    // A page that isn't there is an answer; being turned away (too many requests, a bot check, a hiccup) is worth one more try.
    if (res.status === 404) return { why: "not found" };
    why = res.status === 429 ? "too many requests" : res.status === 403 ? "turned the request away (403)" : `HTTP ${res.status}`;
    if (!retry) return { why };
  } catch { why = "couldn't be reached"; if (!retry) return { why }; }
  await new Promise((r) => setTimeout(r, 1500));
  return pageOr(url, false);
}

const letterboxdPage = async (where: string) => (await letterboxdOr(where)).p ?? null;
const letterboxdOr = async (where: string) => {
  const url = where.startsWith("boxd.it/") ? `https://${where}` : /^\d+$/.test(where) ? `https://letterboxd.com/tmdb/${where}/` : `https://letterboxd.com/film/${where}/`;
  const { html, why } = await pageOr(url);
  return html ? { p: parseLetterboxd(html) } : { why };
};

/**
 * MUBI's rating for a movie: from its page when the link was MUBI's, else from the page at the slug MUBI would give it (the
 * title, then the title and year), kept only when that page is the same title and year.
 */
async function mubiRating(m: Movie, slug?: string): Promise<{ rating?: string; why?: string }> {
  const tries = slug ? [slug] : [mubiSlug(m.title), m.year && `${mubiSlug(m.title)}-${m.year}`].filter((x): x is string => !!x);
  let why: string | undefined;
  for (const s of tries) {
    const got = await pageOr(`https://mubi.com/en/films/${s}`);
    if (!got.html) { if (got.why !== "not found") why = got.why; continue; }
    const p = parseMubi(got.html);
    if (slug) return { rating: p.rating };
    const same = p.title && mubiSlug(p.title) === mubiSlug(m.title) && (!m.year || !p.year || Math.abs(Number(p.year) - Number(m.year)) <= 1);
    if (same) return { rating: p.rating };
  }
  // Not on MUBI is an answer; being turned away isn't.
  return { why };
}

/** Everything a card shows about the movie a link (or a TMDB id) names. Throws MovieNotFound when there is none. */
export async function movieFor(keys: MovieKeySet, ref: MovieRef | string): Promise<MovieFull> {
  const r = typeof ref === "string" ? movieRef(ref) : ref;
  if (!r) throw new MovieNotFound();
  let tmdbId: number | undefined, letterboxd: string | undefined, mubiPage: string | undefined, lbWhy: string | undefined;
  if ("tmdb" in r) tmdbId = r.tmdb;
  else if ("imdb" in r) {
    const j = await tmdb<{ movie_results?: { id: number }[] }>(keys.tmdb, `/find/${r.imdb}`, { external_source: "imdb_id" });
    tmdbId = j.movie_results?.[0]?.id;
  } else if ("mubi" in r) {
    mubiPage = r.mubi;
    const html = await page(`https://mubi.com/en/films/${r.mubi}`);
    const p = html ? parseMubi(html) : null;
    if (p?.title) tmdbId = (await searchMovies(keys.tmdb, p.year ? `${p.title} (${p.year})` : p.title)).items[0]?.tmdbId;
  } else {
    const got = await letterboxdOr(r.letterboxd);
    const p = got.p;
    letterboxd = p?.rating ?? "";
    lbWhy = got.why;
    tmdbId = p?.tmdbId;
    if (!tmdbId && p?.title) tmdbId = (await searchMovies(keys.tmdb, p.year ? `${p.title} (${p.year})` : p.title)).items[0]?.tmdbId;
  }
  if (!tmdbId) throw new MovieNotFound();
  const full = fromTmdb(await tmdb<RawDetails>(keys.tmdb, `/movie/${tmdbId}`, { language: "en-US", append_to_response: "credits,release_dates" }));
  const m = full.movie;
  // The other sites at once: OMDb for IMDb, Rotten Tomatoes and Metacritic, and the Letterboxd and MUBI pages.
  const [om, lb, mubi] = await Promise.all([
    m.imdbId ? omdbFor(m.imdbId, keys.omdb) : { o: undefined, why: "doesn't have this movie" },
    letterboxd !== undefined ? { rating: letterboxd, why: lbWhy } : letterboxdOr(String(tmdbId)).then((g) => ({ rating: g.p?.rating, why: g.why })),
    mubiRating(m, mubiPage),
  ]);
  const missing: MovieMissing[] = [];
  if (om.o) addOmdb(m, om.o);
  else if (om.why && om.why !== "doesn't have this movie") missing.push({ source: "OMDb", why: om.why });
  if (lb.rating) m.ratings.push({ source: "Letterboxd", value: lb.rating });
  else if (lb.why && lb.why !== "not found") missing.push({ source: "Letterboxd", why: lb.why });
  if (mubi.rating) m.ratings.push({ source: "MUBI", value: mubi.rating });
  else if (mubi.why) missing.push({ source: "MUBI", why: mubi.why });
  if (missing.length) full.missing = missing;
  // TMDB's own score only when no other site has one.
  if (m.ratings.some((x) => x.source !== "TMDB")) m.ratings = m.ratings.filter((x) => x.source !== "TMDB");
  m.ratings.sort((a, b) => ORDER.indexOf(a.source) - ORDER.indexOf(b.source));
  return full;
}
