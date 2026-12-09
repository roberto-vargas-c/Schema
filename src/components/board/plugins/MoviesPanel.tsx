"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Clapperboard, KeyRound, LayoutGrid, RefreshCw, Rows3, Search } from "lucide-react";
import type { BoardElement, EmbedElement } from "@/lib/board/types";
import { mergeMovie, movieCardSize, movieRef, ratingScore, type MovieCardStyle, type MovieSite } from "@/lib/movieLinks";
import { PanelNote, PluginPanel, Section, boxOf, usePhone, type PluginContext } from "./shared";
import {
  copyPoster, getMovieSite, getMovieStyle, gridPlaces, loadMovie, missingNote, movieElement, searchMovies, setMovieSite, setMovieStyle,
  type MovieFull, type MovieHit,
} from "./movieCards";
import { tr, trj, trn } from "@/lib/i18n";

const STYLES: { id: MovieCardStyle; name: string }[] = [{ id: "details", name: "Card" }, { id: "list", name: "Row" }];
type Sort = "board" | "title" | "year" | "rating";

/** The links in some pasted text that name a movie (IMDb, Letterboxd, MUBI, TMDB), one per line or space. */
export const movieLinksIn = (text: string) => text.split(/\s+/).filter((w) => w && movieRef(w) && /[./]/.test(w));

type KeyStatus = { signedIn: boolean; tmdb: string | null; omdb: string | null; serverOmdb?: boolean; server?: boolean };
const TMDB_KEYS = "https://www.themoviedb.org/settings/api";
const OMDB_KEYS = "https://www.omdbapi.com/apikey.aspx";

/**
 * The person's own TMDB key (and optional OMDb key): every person searches with their own. Shows what's connected, with Change
 * and Disconnect, or the form to paste keys. `onChange` gets the new status after a save or a disconnect.
 */
function MovieKeys({ status, onChange, toast }: { status: KeyStatus; onChange: (s: KeyStatus) => void; toast: (m: string) => void }) {
  const [open, setOpen] = useState(!status.tmdb && !status.server);
  const [tmdb, setTmdb] = useState("");
  const [omdb, setOmdb] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!status.tmdb && !status.server) setOpen(true); }, [status.tmdb, status.server]);
  if (!status.signedIn) return <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{tr("Sign in with edit access to add movies.")}</p>;
  const save = async () => {
    setBusy(true); setError(null);
    try {
      const r = await fetch("/api/me/movie-keys", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...(tmdb.trim() && { tmdb: tmdb.trim() }), ...(omdb.trim() && { omdb: omdb.trim() }) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError((j.error && tr(j.error)) ?? tr("Couldn't save the key")); return; }
      onChange({ ...status, tmdb: j.tmdb, omdb: j.omdb });
      setTmdb(""); setOmdb(""); setOpen(false);
      toast(tr("Movie search connected with your key."));
    } finally { setBusy(false); }
  };
  const noOmdb = (!!status.tmdb || !!status.server) && !status.omdb && !status.serverOmdb;
  const disconnect = async () => {
    await fetch("/api/me/movie-keys", { method: "DELETE" }).catch(() => {});
    onChange({ ...status, tmdb: null, omdb: null });
    toast(tr("Your movie keys were removed."));
  };
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5 text-xs">
          <KeyRound size={14} className="shrink-0 text-slate-500" />
          {!status.tmdb && status.server
            ? <span className="leading-snug text-slate-600">{status.serverOmdb ? tr("Using the studio's TMDB and OMDb keys") : tr("Using the studio's TMDB key")}</span>
            : status.tmdb
            ? <span className="leading-snug">{tr("Your TMDB")}{" "}<span className="whitespace-nowrap text-slate-400">…{status.tmdb}</span>{status.omdb && <>{" "}{tr("· OMDb")}{" "}<span className="whitespace-nowrap text-slate-400">…{status.omdb}</span></>}</span>
            : <span className="text-slate-600">{tr("Connect your TMDB key to search movies")}</span>}
        </span>
        {!status.tmdb && status.server && !open && (
          <button className="btn-ghost shrink-0 px-1.5 py-1 text-xs" onClick={() => setOpen(true)}>{tr("Use my own")}</button>
        )}
        {status.tmdb && !open && (
          <span className="flex shrink-0 gap-1">
            <button className="btn-ghost px-1.5 py-1 text-xs" onClick={() => setOpen(true)}>{tr("Change")}</button>
            <button className="btn-ghost px-1.5 py-1 text-xs" onClick={disconnect}>{tr("Disconnect")}</button>
          </span>
        )}
      </div>
      {noOmdb && !open && (
        <div className="space-y-1.5 rounded-md bg-amber-50 p-2 text-[11px] text-amber-900">
          <p>
            <b>{tr("IMDb, Rotten Tomatoes and Metacritic scores and the awards need a free OMDb key.")}</b>{" "}
            {trj("Get one at {site} (choose FREE, then click the activation link it emails you) and paste it here. Then use {update} below for the cards already on the board.", {
              site: <a className="underline" href={OMDB_KEYS} target="_blank" rel="noreferrer">omdbapi.com</a>, update: <i>{tr("Update scores and details")}</i> })}
          </p>
          <div className="flex gap-1">
            <input className="input flex-1 py-1 font-mono text-xs" type="password" autoComplete="off" aria-label={"OMDb API key"}
              placeholder={"OMDb API key"} value={omdb} onChange={(e) => setOmdb(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && omdb.trim()) save(); }} />
            <button className="btn-primary px-2 py-1 text-xs" disabled={!omdb.trim() || busy} onClick={save}>{busy ? tr("Checking…") : tr("Add")}</button>
          </div>
          {error && <p className="text-red-700">{error}</p>}
        </div>
      )}
      {open && (
        <div className="space-y-1.5">
          <p className="text-[11px] text-slate-500">
            {trj("Each person uses their own free TMDB key. Sign in at TMDB, request one under {link}, and paste the API key or the read access token. It's stored encrypted and only used for your searches.", {
              link: <a className="underline" href={TMDB_KEYS} target="_blank" rel="noreferrer">Settings → API</a> })}
          </p>
          <input className="input py-1.5 font-mono text-xs" type="password" autoComplete="off" aria-label={"TMDB API key"}
            placeholder={status.tmdb ? tr("TMDB key (keep …{tmdb})", { tmdb: status.tmdb }) : tr("TMDB API key or read access token")}
            value={tmdb} onChange={(e) => setTmdb(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (tmdb.trim() || omdb.trim())) save(); }} />
          <p className="text-[11px] text-slate-500">
            {trj("Optional: your own {link} adds the IMDb, Rotten Tomatoes and Metacritic ratings and the awards", { link: <a className="underline" href={OMDB_KEYS} target="_blank" rel="noreferrer">{tr("OMDb key")}</a> })}{status.serverOmdb ? " " + tr("(the studio's is used without one)") : ""}.
          </p>
          <input className="input py-1.5 font-mono text-xs" type="password" autoComplete="off" aria-label={"OMDb API key"}
            placeholder={status.omdb ? tr("OMDb key (keep …{omdb})", { omdb: status.omdb }) : tr("OMDb API key (optional)")}
            value={omdb} onChange={(e) => setOmdb(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (tmdb.trim() || omdb.trim())) save(); }} />
          {error && <p className="text-[11px] text-red-700">{error}</p>}
          <div className="flex gap-1">
            <button className="btn-primary flex-1 py-1 text-xs" disabled={(!tmdb.trim() && !omdb.trim()) || (!status.tmdb && !tmdb.trim()) || busy} onClick={save}>
              {busy ? tr("Checking…") : tr("Save")}
            </button>
            {(status.tmdb || status.server) && <button className="btn-ghost py-1 text-xs" onClick={() => { setOpen(false); setError(null); }}>{tr("Cancel")}</button>}
          </div>
        </div>
      )}
    </div>
  );
}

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
  const phone = usePhone();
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
  const [keys, setKeys] = useState<KeyStatus | null>(null);
  const ready = !!keys?.tmdb || !!keys?.server;
  useEffect(() => { setStyle0(getMovieStyle()); setSite0(getMovieSite()); }, []);
  useEffect(() => {
    fetch("/api/me/movie-keys").then((r) => r.json()).then(setKeys).catch(() => setKeys({ signedIn: true, tmdb: null, omdb: null }));
  }, []);
  const setStyle = (s: MovieCardStyle) => { setStyle0(s); setMovieStyle(s); };
  const setSite = (s: MovieSite) => { setSite0(s); setMovieSite(s); };

  // Search as you type (a short pause first). Links aren't searched: they're added as they are.
  useEffect(() => {
    const found = movieLinksIn(q);
    setLinks(found);
    const text = q.trim();
    if (!ready || found.length || text.length < 2) { setHits([]); setError(null); return; }
    const n = ++seq.current;
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const r = await searchMovies(ctx.boardId, share, text);
        if (n === seq.current) { setHits(r.items); setError(r.items.length ? null : tr("No movies found")); }
      } catch (e) {
        if (n === seq.current) { setHits([]); setError(e instanceof Error ? e.message : tr("Movie search failed")); }
      } finally { if (n === seq.current) setSearching(false); }
    }, 350);
    return () => clearTimeout(t);
  }, [q, ctx.boardId, share, ready]);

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
    setBusy(refs.length > 1 ? tr("Getting {count} movies…", { count: refs.length }) : tr("Getting the movie…"));
    try {
      const got = await pool(refs, 4, async (ref) => {
        const full: MovieFull | null = await loadMovie(ctx.boardId, share, ref).catch(() => null);
        const image = full?.poster ? await copyPoster(ctx.boardId, share, full.poster) : null;
        setBusy(tr("Getting movies… {v0}/{length}", { v0: ++done, length: refs.length }));
        return full && { full, el: movieElement(full, { url: "url" in ref ? ref.url : undefined, site, style, image }) };
      });
      const els = got.flatMap((g) => (g ? [g.el] : []));
      const note = missingNote(got.map((g) => g?.full));
      const missed = refs.length - els.length;
      if (!els.length) { ctx.toast(tr("Couldn't find those movies")); return; }
      const places = gridPlaces(els, style === "list" ? 1 : Math.min(cols, els.length), 0, 0);
      els.forEach((e, i) => { e.x = places[i].x; e.y = places[i].y; });
      // Once the board has movies, new ones come at the same size, so they line up with the list already there.
      ctx.place(els, { keepSize: all.length > 0, onPlaced: () => ctx.toast(trn(els.length, "{n} movie added", "{n} movies added") + (missed ? tr("; {missed} couldn't be found", { missed }) : "") + "." + (note ? ` ${note}.` : "")) });
      setPicked(new Map());
      if (links.length) setQ("");
      // On a phone the panel covers the board: close it so the cards can be dragged into place.
      if (window.matchMedia("(max-width: 639px)").matches) onClose();
    } finally { setBusy(null); }
  };

  // Fetches every movie's scores and details again (after adding an OMDb key, or when they're old) and grows cards that
  // were too short to show their details.
  const [refreshing, setRefreshing] = useState<string | null>(null);
  const refresh = async () => {
    const list = target.filter((e) => e.meta?.movie?.tmdbId);
    if (!list.length) return;
    let done = 0;
    setRefreshing(tr("Updating… 0/{length}", { length: list.length }));
    try {
      // Two at a time: each movie also reads its Letterboxd and MUBI pages, and those sites turn away bursts.
      const got = await pool(list, 2, async (e) => {
        const full = await loadMovie(ctx.boardId, share, { tmdb: e.meta!.movie!.tmdbId! }).catch(() => null);
        setRefreshing(tr("Updating… {v0}/{length}", { v0: ++done, length: list.length }));
        return full && { e, full };
      });
      const patches = got.filter((x): x is NonNullable<typeof x> => !!x).map(({ e, full }) => {
        const movie = mergeMovie(e.meta!.movie!, full.movie);
        const wide = e.width > e.height * 1.15;
        const want = movieCardSize(movie, wide ? "list" : "details");
        // Upright cards keep their width and get the height their details need (never shorter than they are).
        const size = wide ? {} : { height: Math.max(e.height, Math.round(want.height * (e.width / want.width))) };
        return { id: e.id, patch: { ...size, meta: { ...e.meta, movie } } as Partial<BoardElement> };
      });
      if (patches.length) ctx.api.updateMany(patches);
      const note = missingNote(got.map((g) => g?.full));
      ctx.toast(patches.length ? trn(patches.length, "Updated {n} movie.", "Updated {n} movies.") + (note ? ` ${note}.` : "") : tr("Couldn't update the movies"));
    } finally { setRefreshing(null); }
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
    const sizes = order.map((e) => movieCardSize(m(e), layout === "list" ? "list" : "details"));
    const places = gridPlaces(sizes, layout === "list" ? 1 : cols, box.x, box.y);
    const patches = order.map((e, i) => ({ id: e.id, patch: { ...places[i], ...sizes[i] } as Partial<BoardElement> }));
    ctx.api.updateMany(patches);
    ctx.focus(order.map((e, i) => ({ ...e, ...patches[i].patch }) as BoardElement));
    ctx.toast(trn(order.length, "{n} movie arranged as a {layout}.", "{n} movies arranged as a {layout}.", { layout: tr(layout) }));
  };

  return (
    <PluginPanel icon={Clapperboard} title={tr("Movies")} onClose={onClose}>
      {keys && <MovieKeys status={keys} onChange={setKeys} toast={ctx.toast} />}
      {ready && <Section title={tr("Add movies")} hint={tr("Search by title (add the year in brackets to narrow it), or paste IMDb, Letterboxd or MUBI links, one or many.")}>
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input py-1.5 pl-7" type="search" placeholder={tr("Perfect Days (2023)")} aria-label={tr("Search movies or paste links")}
            value={q} onChange={(e) => setQ(e.target.value)} autoFocus={!phone} />
        </div>
        {links.length > 0 && <p className="text-xs text-slate-600">{trn(links.length, "{n} movie link ready to add.", "{n} movie links ready to add.")}</p>}
        {searching && !hits.length && <p className="text-xs text-slate-500">{tr("Searching…")}</p>}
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
                      <span className="block text-xs text-slate-500">{h.year ?? tr("Year unknown")}</span>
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
          <span className="w-14 shrink-0 text-xs text-slate-500">{tr("Card")}</span>
          <div className="flex flex-1 rounded-md border border-slate-200 p-0.5">
            {STYLES.map((s) => (
              <button key={s.id} onClick={() => setStyle(s.id)}
                className={`flex-1 rounded px-2 py-1 text-xs ${style === s.id ? "bg-slate-900 text-white" : "hover:bg-slate-100"}`}>{s.name}</button>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2">
          <span className="w-14 shrink-0 text-xs text-slate-500">{tr("Opens")}</span>
          <select className="input flex-1 py-1" value={site} onChange={(e) => setSite(e.target.value as MovieSite)} aria-label={tr("Cards open on")}>
            <option value="imdb">{"IMDb"}</option>
            <option value="letterboxd">{tr("Letterboxd")}</option>
            <option value="tmdb">TMDB</option>
          </select>
        </label>
        <button className="btn-primary w-full" disabled={!count || !!busy} onClick={add}>
          {busy ?? (count ? trn(count, "Add {n} movie", "Add {n} movies") : tr("Pick movies to add"))}
        </button>
        {picked.size > 0 && !links.length && (
          <button className="w-full text-xs text-slate-500 hover:underline" onClick={() => setPicked(new Map())}>{tr("Clear the {size} picked", { size: picked.size })}</button>
        )}
      </Section>}

      <Section title={tr("Arrange")} divided={ready}
        hint={all.length ? (sel.length ? trn(target.length, "{n} selected movie.", "{n} selected movies.") : trn(target.length, "{n} movie on the board. Select some to arrange only those.", "{n} movies on the board. Select some to arrange only those.")) : tr("No movies on the board yet.")}>
        <div className="flex items-center gap-2">
          <label className="flex flex-1 items-center gap-2">
            <span className="text-xs text-slate-500">{tr("Sort")}</span>
            <select className="input flex-1 py-1" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={tr("Sort by")}>
              <option value="board">{tr("As they are")}</option>
              <option value="title">{tr("Title")}</option>
              <option value="year">{tr("Release date")}</option>
              <option value="rating">{tr("Rating")}</option>
            </select>
          </label>
          <label className="flex items-center gap-1">
            <span className="text-xs text-slate-500">{tr("Columns")}</span>
            <input className="input w-14 py-1" type="number" min={1} max={12} value={cols} aria-label={tr("Columns")}
              onChange={(e) => setCols(Math.max(1, Math.min(12, Number(e.target.value) || 1)))} />
          </label>
        </div>
        <div className="flex gap-2">
          <button className="btn-outline flex-1" disabled={!target.length} onClick={() => arrange("grid")}><LayoutGrid size={15} />{" "}{tr("Grid")}</button>
          <button className="btn-outline flex-1" disabled={!target.length} onClick={() => arrange("list")}><Rows3 size={15} />{" "}{tr("List")}</button>
        </div>
        <button className="btn-outline w-full" disabled={!target.length || !ready || !!refreshing} onClick={refresh}>
          <RefreshCw size={15} /> {refreshing ?? tr("Update scores and details")}
        </button>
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

      <PanelNote>
        {tr("Movie data and posters from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB. Ratings from IMDb, Rotten Tomatoes and Metacritic through OMDb, and from the Letterboxd and MUBI pages.")}
      </PanelNote>
    </PluginPanel>
  );
}
