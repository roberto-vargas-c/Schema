"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Clapperboard, LayoutGrid, Rows3, Search } from "lucide-react";
import type { BoardElement, EmbedElement } from "@/lib/board/types";
import { movieCardSize, movieRef, ratingScore, type MovieCardStyle, type MovieSite } from "@/lib/movieLinks";
import { PluginPanel, Section, boxOf, type PluginContext } from "./shared";
import {
  copyPoster, getMovieSite, getMovieStyle, gridPlaces, loadMovie, movieElement, searchMovies, setMovieSite, setMovieStyle,
  type MovieFull, type MovieHit,
} from "./movieCards";

const STYLES: { id: MovieCardStyle; name: string }[] = [
  { id: "poster", name: "Poster" }, { id: "details", name: "Details" }, { id: "list", name: "Row" },
];
type Sort = "board" | "title" | "year" | "rating";

/** The links in some pasted text that name a movie (IMDb, Letterboxd, MUBI, TMDB), one per line or space. */
export const movieLinksIn = (text: string) => text.split(/\s+/).filter((w) => w && movieRef(w) && /[./]/.test(w));

/** Runs `fn` over `items`, at most `n` at a time, keeping their order. */
async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

/**
 * Movies plug-in: search TMDB (or paste IMDb, Letterboxd or MUBI links), pick several, and put them on the board as cards with
 * the poster, ratings and details. Then lay the board's movies out as a grid or a list, sorted how you like.
 */
export function MoviesPanel({ ctx, share, onClose }: { ctx: PluginContext; share?: string | null; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<MovieHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Map<number, MovieHit>>(new Map());
  const [links, setLinks] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [style, setStyle0] = useState<MovieCardStyle>("details");
  const [site, setSite0] = useState<MovieSite>("imdb");
  const [cols, setCols] = useState(5);
  const [sort, setSort] = useState<Sort>("board");
  const seq = useRef(0);
  useEffect(() => { setStyle0(getMovieStyle()); setSite0(getMovieSite()); }, []);
  const setStyle = (s: MovieCardStyle) => { setStyle0(s); setMovieStyle(s); };
  const setSite = (s: MovieSite) => { setSite0(s); setMovieSite(s); };

  // Search as you type (a short pause first). Links aren't searched: they're added as they are.
  useEffect(() => {
    const found = movieLinksIn(q);
    setLinks(found);
    const text = q.trim();
    if (found.length || text.length < 2) { setHits([]); setError(null); return; }
    const n = ++seq.current;
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const r = await searchMovies(ctx.boardId, share, text);
        if (n === seq.current) { setHits(r.items); setError(r.items.length ? null : "No movies found"); }
      } catch (e) {
        if (n === seq.current) { setHits([]); setError(e instanceof Error ? e.message : "Movie search failed"); }
      } finally { if (n === seq.current) setSearching(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [q, ctx.boardId, share]);

  const toggle = (h: MovieHit) => setPicked((m) => { const n = new Map(m); if (n.has(h.tmdbId)) n.delete(h.tmdbId); else n.set(h.tmdbId, h); return n; });
  const count = links.length || picked.size;

  // The board's movies: the selected ones when some are selected, else all of them.
  const all = ctx.elements.filter((e): e is EmbedElement => e.type === "embed" && !!e.meta?.movie);
  const sel = all.filter((e) => ctx.selected.some((s) => s.id === e.id));
  const target = sel.length ? sel : all;

  const add = async () => {
    const refs: ({ url: string } | { tmdb: number })[] = links.length ? links.map((url) => ({ url })) : [...picked.keys()].map((tmdb) => ({ tmdb }));
    if (!refs.length) return;
    let done = 0;
    setBusy(`Getting ${refs.length > 1 ? `${refs.length} movies` : "the movie"}…`);
    try {
      const got = await pool(refs, 4, async (ref) => {
        const full: MovieFull | null = await loadMovie(ctx.boardId, share, ref).catch(() => null);
        const image = full?.poster ? await copyPoster(ctx.boardId, share, full.poster) : null;
        setBusy(`Getting movies… ${++done}/${refs.length}`);
        return full && movieElement(full, { url: "url" in ref ? ref.url : undefined, site, style, image });
      });
      const els = got.filter((e): e is EmbedElement => !!e);
      const missed = refs.length - els.length;
      if (!els.length) { ctx.toast("Couldn't find those movies"); return; }
      const places = gridPlaces(els, style === "list" ? 1 : Math.min(cols, els.length), 0, 0);
      els.forEach((e, i) => { e.x = places[i].x; e.y = places[i].y; });
      // Once the board has movies, new ones come at the same size, so they line up with the list already there.
      ctx.place(els, { keepSize: all.length > 0, onPlaced: () => ctx.toast(`${els.length} movie${els.length > 1 ? "s" : ""} added${missed ? `; ${missed} couldn't be found` : ""}.`) });
      setPicked(new Map());
      if (links.length) setQ("");
      // On a phone the panel covers the board: close it so the cards can be dragged into place.
      if (window.matchMedia("(max-width: 639px)").matches) onClose();
    } finally { setBusy(null); }
  };

  const arrange = (layout: "grid" | "list") => {
    const box = boxOf(target);
    if (!box) return;
    const order = [...target];
    const m = (e: BoardElement) => e.meta!.movie!;
    if (sort === "title") order.sort((a, b) => m(a).title.localeCompare(m(b).title));
    else if (sort === "year") order.sort((a, b) => (m(a).released ?? m(a).year ?? "").localeCompare(m(b).released ?? m(b).year ?? ""));
    else if (sort === "rating") order.sort((a, b) => ratingScore(m(b)) - ratingScore(m(a)));
    else order.sort((a, b) => a.y - b.y || a.x - b.x);
    const sizes = order.map((e) => movieCardSize(m(e), layout === "list" ? "list" : style === "list" ? "details" : style));
    const places = gridPlaces(sizes, layout === "list" ? 1 : cols, box.x, box.y);
    const patches = order.map((e, i) => ({ id: e.id, patch: { ...places[i], ...sizes[i] } as Partial<BoardElement> }));
    ctx.api.updateMany(patches);
    ctx.focus(order.map((e, i) => ({ ...e, ...patches[i].patch }) as BoardElement));
    ctx.toast(`${order.length} movie${order.length > 1 ? "s" : ""} arranged as a ${layout}.`);
  };

  return (
    <PluginPanel icon={Clapperboard} title="Movies" onClose={onClose}>
      <Section title="Add movies" hint="Search by title (add the year in brackets to narrow it), or paste IMDb, Letterboxd or MUBI links, one or many.">
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input py-1.5 pl-7" type="search" placeholder="Perfect Days (2023)" aria-label="Search movies or paste links"
            value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        </div>
        {links.length > 0 && <p className="text-xs text-slate-600">{links.length} movie link{links.length > 1 ? "s" : ""} ready to add.</p>}
        {searching && !hits.length && <p className="text-xs text-slate-500">Searching…</p>}
        {error && <p className="text-xs text-rose-700">{error}</p>}
        {hits.length > 0 && (
          <ul className="max-h-72 space-y-1 overflow-y-auto pr-1">
            {hits.map((h) => {
              const on = picked.has(h.tmdbId);
              return (
                <li key={h.tmdbId}>
                  <button onClick={() => toggle(h)} aria-pressed={on}
                    className={`flex w-full items-center gap-2 rounded-md border p-1 text-left ${on ? "border-rose-400 bg-rose-50" : "border-transparent hover:bg-slate-50"}`}>
                    {h.poster
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={h.poster} alt="" loading="lazy" className="h-14 w-10 shrink-0 rounded object-cover" />
                      : <span className="flex h-14 w-10 shrink-0 items-center justify-center rounded bg-slate-100">🎬</span>}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{h.title}</span>
                      <span className="block text-xs text-slate-500">{h.year ?? "Year unknown"}</span>
                    </span>
                    <span className={`mr-1 flex h-5 w-5 shrink-0 items-center justify-center rounded border ${on ? "border-rose-700 bg-rose-700 text-white" : "border-slate-300"}`}>
                      {on && <Check size={13} />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex items-center gap-2">
          <span className="w-14 shrink-0 text-xs text-slate-500">Card</span>
          <div className="flex flex-1 rounded-md border border-slate-200 p-0.5">
            {STYLES.map((s) => (
              <button key={s.id} onClick={() => setStyle(s.id)}
                className={`flex-1 rounded px-2 py-1 text-xs ${style === s.id ? "bg-slate-900 text-white" : "hover:bg-slate-100"}`}>{s.name}</button>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2">
          <span className="w-14 shrink-0 text-xs text-slate-500">Opens</span>
          <select className="input flex-1 py-1" value={site} onChange={(e) => setSite(e.target.value as MovieSite)} aria-label="Cards open on">
            <option value="imdb">IMDb</option>
            <option value="letterboxd">Letterboxd</option>
            <option value="tmdb">TMDB</option>
          </select>
        </label>
        <button className="btn-primary w-full" disabled={!count || !!busy} onClick={add}>
          {busy ?? (count ? `Add ${count} movie${count > 1 ? "s" : ""}` : "Pick movies to add")}
        </button>
        {picked.size > 0 && !links.length && (
          <button className="w-full text-xs text-slate-500 hover:underline" onClick={() => setPicked(new Map())}>Clear the {picked.size} picked</button>
        )}
      </Section>

      <Section title="Arrange" divided
        hint={all.length ? `${target.length} ${sel.length ? "selected " : ""}movie${target.length > 1 ? "s" : ""}${sel.length ? "" : " on the board"}. Select some to arrange only those.` : "No movies on the board yet."}>
        <div className="flex items-center gap-2">
          <label className="flex flex-1 items-center gap-2">
            <span className="text-xs text-slate-500">Sort</span>
            <select className="input flex-1 py-1" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by">
              <option value="board">As they are</option>
              <option value="title">Title</option>
              <option value="year">Release date</option>
              <option value="rating">Rating</option>
            </select>
          </label>
          <label className="flex items-center gap-1">
            <span className="text-xs text-slate-500">Columns</span>
            <input className="input w-14 py-1" type="number" min={1} max={12} value={cols} aria-label="Columns"
              onChange={(e) => setCols(Math.max(1, Math.min(12, Number(e.target.value) || 1)))} />
          </label>
        </div>
        <div className="flex gap-2">
          <button className="btn-outline flex-1" disabled={!target.length} onClick={() => arrange("grid")}><LayoutGrid size={15} /> Grid</button>
          <button className="btn-outline flex-1" disabled={!target.length} onClick={() => arrange("list")}><Rows3 size={15} /> List</button>
        </div>
        {all.length > 0 && (
          <ul className="max-h-36 space-y-0.5 overflow-y-auto">
            {all.map((e) => (
              <li key={e.id}>
                <button className="w-full truncate rounded px-2 py-1 text-left text-xs hover:bg-slate-100" onClick={() => { ctx.select([e.id]); ctx.focus([e]); }}>
                  {e.meta!.movie!.title}{e.meta!.movie!.year ? ` (${e.meta!.movie!.year})` : ""}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <p className="border-t border-slate-100 pt-3 text-[11px] leading-snug text-slate-400">
        Movie data and posters from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB. Ratings from IMDb,
        Rotten Tomatoes and Metacritic through OMDb, and from the Letterboxd and MUBI pages.
      </p>
    </PluginPanel>
  );
}
