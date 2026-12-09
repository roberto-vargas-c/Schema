// Movie links and how a movie card writes its details. Shared by the board (pasting a link, drawing a card) and the server.

import type { Movie } from "@/lib/board/types";

/** What a link names: an IMDb title, a TMDB movie, or a Letterboxd film (whose page says which movie it is). */
export type MovieRef = { imdb: string } | { tmdb: number } | { letterboxd: string } | { mubi: string };

/** The movie a link points at, or null when it isn't an IMDb, TMDB or Letterboxd movie page. */
export function movieRef(raw: string): MovieRef | null {
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
  if (host === "imdb.com" || host.endsWith(".imdb.com")) {
    const id = u.pathname.match(/^\/(?:[a-z]{2}\/)?title\/(tt\d{5,10})(?:\/|$)/i)?.[1];
    return id ? { imdb: id.toLowerCase() } : null;
  }
  if (host === "themoviedb.org") {
    const id = u.pathname.match(/^\/movie\/(\d{1,9})(?:[-/]|$)/)?.[1];
    return id ? { tmdb: Number(id) } : null;
  }
  if (host === "letterboxd.com") {
    // letterboxd.com/film/<slug>/, also as a member's page of it (letterboxd.com/<member>/film/<slug>/), and /tmdb/<id>
    const tm = u.pathname.match(/^\/tmdb\/(\d{1,9})\/?$/)?.[1];
    if (tm) return { tmdb: Number(tm) };
    const slug = u.pathname.match(/^\/(?:[\w.-]+\/)?film\/([a-z0-9-]+)(?:\/|$)/i)?.[1];
    return slug ? { letterboxd: slug.toLowerCase() } : null;
  }
  if (host === "mubi.com") {
    // mubi.com/films/<slug>, also with a language and country in front (mubi.com/en/de/films/<slug>)
    const slug = u.pathname.match(/^\/(?:[a-z]{2}\/){0,2}films\/([a-z0-9-]+)\/?$/i)?.[1];
    return slug ? { mubi: slug.toLowerCase() } : null;
  }
  if (host === "boxd.it") {
    const code = u.pathname.match(/^\/([A-Za-z0-9]{2,12})\/?$/)?.[1];
    return code ? { letterboxd: `boxd.it/${code}` } : null;
  }
  return null;
}

export type MovieSite = "imdb" | "letterboxd" | "tmdb";

/** The page a movie card opens: on the site asked for when the movie can be found there. */
export function movieUrl(m: Pick<Movie, "imdbId" | "tmdbId">, site: MovieSite): string {
  if (site === "imdb" && m.imdbId) return `https://www.imdb.com/title/${m.imdbId}/`;
  if (site === "letterboxd" && m.tmdbId) return `https://letterboxd.com/tmdb/${m.tmdbId}/`;
  if (m.tmdbId) return `https://www.themoviedb.org/movie/${m.tmdbId}`;
  return m.imdbId ? `https://www.imdb.com/title/${m.imdbId}/` : "https://www.themoviedb.org/";
}

/** "2h 4m", "58m". */
export function formatRuntime(min?: number) {
  if (!min || min <= 0) return "";
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h${m ? ` ${m}m` : ""}` : `${m}m`;
}

const regionName = (code: string) => {
  try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code.toUpperCase()) ?? code; } catch { return code; }
};

/** "December 21, 2023 (Germany)". */
export function formatReleased(m: Pick<Movie, "released" | "releasedIn">) {
  if (!m.released) return "";
  const d = new Date(`${m.released}T12:00:00Z`);
  const day = isNaN(d.getTime()) ? m.released : d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
  return m.releasedIn ? `${day} (${regionName(m.releasedIn)})` : day;
}

/** The rows of a movie card's details, label and value, leaving out what isn't known. */
export function movieDetails(m: Movie): [string, string][] {
  const rows: [string, string][] = [
    ["Release date", formatReleased(m)],
    [m.directors.length > 1 ? "Directors" : "Director", m.directors.join(", ")],
    ["Cinematography", m.cinematography.join(", ")],
    ["Awards", m.awards ?? ""],
    [m.languages.length > 1 ? "Languages" : "Language", m.languages.join(", ")],
    ["Running time", formatRuntime(m.runtime)],
    ["Genre", m.genres.slice(0, 3).join(", ")],
  ];
  return rows.filter(([, v]) => !!v);
}

/** A rating as a number from 0 to 10, for sorting (IMDb first, then the others). */
export function ratingScore(m: Movie): number {
  const order: Movie["ratings"][number]["source"][] = ["IMDb", "Letterboxd", "MUBI", "TMDB", "Metacritic", "Rotten Tomatoes"];
  for (const s of order) {
    const r = m.ratings.find((x) => x.source === s);
    if (!r) continue;
    const pct = r.value.match(/^(\d+)%$/);
    if (pct) return Number(pct[1]) / 10;
    const frac = r.value.match(/^([\d.]+)\s*\/\s*(\d+)$/);
    if (frac) return (Number(frac[1]) / Number(frac[2])) * 10;
  }
  return -1;
}

// ── Card layout ── shared by the card on the board and the plug-in that sizes new cards, so a new card fits its details.

export type MovieCardStyle = "poster" | "details" | "list";
export const MOVIE_PAD = 10;
const TITLE_H = 40, CHIP_H = 20, CHIP_GAP = 5, LINE = 15, ROW_GAP = 6;

/** The short name a rating chip shows. */
export const RATING_LABEL: Record<Movie["ratings"][number]["source"], string> = {
  IMDb: "IMDb", Letterboxd: "Letterboxd", MUBI: "MUBI", "Rotten Tomatoes": "RT", Metacritic: "Metacritic", TMDB: "TMDB",
};

/** A chip per rating, wrapped into as many rows as the column `width` needs. */
export function ratingChips(m: Movie, width: number) {
  let x = 0, row = 0;
  const chips = m.ratings.map((r) => {
    const label = RATING_LABEL[r.source];
    const w = Math.ceil(textWidth(label, "bold 11px Arial, sans-serif") + textWidth(r.value, "11px Arial, sans-serif") + 20);
    if (x > 0 && x + w > width) { x = 0; row++; }
    const c = { r, label, x, y: row * (CHIP_H + CHIP_GAP), w };
    x += w + CHIP_GAP;
    return c;
  });
  return { chips, height: chips.length ? (row + 1) * (CHIP_H + CHIP_GAP) + 1 : 0 };
}

let measureCtx: CanvasRenderingContext2D | null | undefined;
/** The width of a piece of text (12 px unless said): measured in the browser, estimated elsewhere. */
function textWidth(t: string, font = "12px Arial, sans-serif") {
  if (measureCtx === undefined) measureCtx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  if (!measureCtx) return t.length * (font.startsWith("12px") ? 6.3 : 6.4);
  measureCtx.font = font;
  return measureCtx.measureText(t).width;
}

/** How many lines a detail's value takes in a column `w` wide, wrapped at words as the card wraps it (at most 2, awards 3). */
export function rowLines(value: string, w: number, label: string) {
  const max = label === "Awards" ? 3 : 2, space = textWidth(" ");
  let lines = 1, x = 0;
  for (const word of value.split(/\s+/)) {
    const ww = textWidth(word);
    if (x > 0 && x + space + ww > w) { lines++; x = ww; } else x += (x > 0 ? space : 0) + ww;
  }
  return Math.min(max, lines);
}

export type MovieCardLayout = {
  landscape: boolean;
  poster: { x: number; y: number; width: number; height: number };
  /** The column for the title, ratings and details. */
  text: { x: number; y: number; width: number };
  labelW: number;
  /** The details that fit, each with its y and number of lines. */
  rows: { label: string; value: string; y: number; lines: number }[];
  ratingsY: number;
};

/** Where everything goes on a movie card of this size: poster on top when it's upright, on the left when it's wide. */
export function movieCardLayout(m: Movie, width: number, height: number): MovieCardLayout {
  const P = MOVIE_PAD;
  const landscape = width > height * 1.15;
  let poster, text;
  if (landscape) {
    const ph = height - 2 * P, pw = Math.min(ph / 1.5, width * 0.45);
    poster = { x: P, y: P, width: pw, height: ph };
    text = { x: P + pw + 14, y: P + 4, width: Math.max(0, width - pw - 14 - 2 * P) };
  } else {
    const pw = width - 2 * P, ph = Math.min(pw * 1.5, Math.max(0, height - 2 * P - TITLE_H));
    poster = { x: P, y: P, width: pw, height: ph };
    text = { x: P + 2, y: P + ph + 8, width: Math.max(0, pw - 4) };
  }
  const ratingsY = text.y + TITLE_H;
  const labelW = Math.min(112, text.width * 0.42);
  const rows: MovieCardLayout["rows"] = [];
  let y = ratingsY + ratingChips(m, text.width).height + 6;
  for (const [label, value] of movieDetails(m)) {
    const lines = rowLines(value, text.width - labelW, label);
    const h = lines * LINE + ROW_GAP;
    if (y + h > height - P + 2) break;
    rows.push({ label, value, y, lines });
    y += h;
  }
  return { landscape, poster, text, labelW, rows, ratingsY };
}

/** The size of a new card in a style: a poster with its title and ratings, the poster with every detail, or a wide row. */
export function movieCardSize(m: Movie, style: MovieCardStyle): { width: number; height: number } {
  if (style === "list") return { width: 620, height: 330 };
  const width = style === "poster" ? 200 : 260;
  const pw = width - 2 * MOVIE_PAD, ph = pw * 1.5;
  let height = MOVIE_PAD + ph + 8 + TITLE_H + ratingChips(m, pw - 4).height + MOVIE_PAD;
  if (style === "details") {
    const labelW = Math.min(112, (pw - 4) * 0.42);
    height += 6 + movieDetails(m).reduce((s, [l, v]) => s + rowLines(v, pw - 4 - labelW, l) * LINE + ROW_GAP, 0);
  }
  return { width, height: Math.ceil(height) };
}


const RATING_ORDER: Movie["ratings"][number]["source"][] = ["IMDb", "Letterboxd", "MUBI", "Rotten Tomatoes", "Metacritic", "TMDB"];

/**
 * A card's movie after fetching it again: the new values, but never fewer than before. A site that didn't answer this time
 * (rate limits, a slow page, a missing key) keeps the score it had; a detail that came back empty keeps its old value.
 */
export function mergeMovie(old: Movie, fresh: Movie): Movie {
  const pick = <T>(a: T[] | undefined, b: T[] | undefined) => (a?.length ? a : b ?? []);
  let ratings = [...fresh.ratings, ...old.ratings.filter((r) => !fresh.ratings.some((f) => f.source === r.source))];
  // TMDB's own score only when no other site has one.
  if (ratings.some((r) => r.source !== "TMDB")) ratings = ratings.filter((r) => r.source !== "TMDB");
  ratings.sort((a, b) => RATING_ORDER.indexOf(a.source) - RATING_ORDER.indexOf(b.source));
  return {
    ...old, ...Object.fromEntries(Object.entries(fresh).filter(([, v]) => v !== undefined && v !== null && v !== "")),
    directors: pick(fresh.directors, old.directors), cinematography: pick(fresh.cinematography, old.cinematography),
    languages: pick(fresh.languages, old.languages), genres: pick(fresh.genres, old.genres),
    ratings,
  } as Movie;
}
