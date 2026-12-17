"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Clock, Search, Upload, X } from "lucide-react";
import type { GifPage, GifResult } from "@/lib/gifSearch";
import { EMOJI_GROUPS, STICKER_PACKS, STICKER_BY_ID, stickerUrl } from "@/lib/board/stickers";
import { tr } from "@/lib/i18n";

/** A GIF's id is its URL: a board asset, or a searched GIF (with its size) that is copied to the board when placed. */
export type StickerPick = { kind: "sticker"; id: string } | { kind: "emoji"; id: string } | { kind: "gif"; id: string; width?: number; height?: number; title?: string; preview?: string };
export const STICKER_DRAG_TYPE = "application/x-schema-sticker";

const RECENT_KEY = "schema.recentStickers";
const readRecent = (): StickerPick[] => {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); } catch { return []; }
};
const writeRecent = (r: StickerPick[]) => { try { localStorage.setItem(RECENT_KEY, JSON.stringify(r)); } catch { /* private mode */ } };
const same = (a: StickerPick, b: StickerPick) => a.kind === b.kind && a.id === b.id;

type Tab = "all" | "stickers" | "emojis" | "gifs";

/** Sticker, emoji and GIF picker. Click to add at the center of the view, or drag onto the board. */
export function StickerPicker({ gifs, searchGifs, onPick, onUploadGif, onClose }: {
  /** Animated GIFs already on this board (their asset URLs). */
  gifs: string[];
  /** GIF search (trending for an empty query); absent when the server has no GIF search set up. */
  searchGifs?: (q: string, page: number) => Promise<GifPage>;
  onPick: (p: StickerPick) => void;
  onUploadGif: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>("all");
  const [recent, setRecent] = useState<StickerPick[]>([]);
  useEffect(() => setRecent(readRecent()), []);
  const scroller = useRef<HTMLDivElement>(null);

  const pick = (p: StickerPick) => {
    const next = [p, ...recent.filter((r) => !same(r, p))].slice(0, 16);
    setRecent(next); writeRecent(next);
    onPick(p);
  };
  const jump = (id: string) => scroller.current?.querySelector(`[data-section="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  const item = (p: StickerPick, key?: string) => {
    const k = key ?? `${p.kind}:${p.id}`;
    const common = {
      draggable: true,
      onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData(STICKER_DRAG_TYPE, JSON.stringify(p)); e.dataTransfer.effectAllowed = "copy"; },
      onClick: () => pick(p),
    };
    if (p.kind === "emoji") {
      return <button key={k} {...common} title={tr("Add emoji")} className="flex h-10 w-10 items-center justify-center rounded-lg text-[26px] leading-none hover:bg-slate-100">{p.id}</button>;
    }
    const src = p.kind === "sticker" ? stickerUrl(p.id) ?? "" : p.id;
    const label = p.kind === "sticker" ? STICKER_BY_ID.get(p.id)?.label : p.title || "GIF";
    return (
      <button key={k} {...common} title={label} className="flex aspect-square items-center justify-center rounded-xl p-1 transition hover:scale-105 hover:bg-slate-100">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={label ?? ""} className="max-h-full max-w-full object-contain" draggable={false} />
      </button>
    );
  };

  const showStickers = tab === "all" || tab === "stickers";
  const showEmojis = tab === "all" || tab === "emojis";
  const showGifs = tab === "all" || tab === "gifs";
  const visibleRecent = useMemo(() => recent.filter((r) =>
    (r.kind === "sticker" && showStickers && STICKER_BY_ID.has(r.id)) || (r.kind === "emoji" && showEmojis) || (r.kind === "gif" && showGifs && gifs.includes(r.id))), [recent, showStickers, showEmojis, showGifs, gifs]);

  return (
    <div className="card m-pop m-pop-tool absolute bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+3.75rem)] left-3 right-3 z-20 flex h-[min(420px,55vh)] flex-col overflow-hidden sm:bottom-auto sm:left-16 sm:right-auto sm:top-1/2 sm:ml-2 sm:h-[min(560px,80vh)] sm:w-[340px] sm:-translate-y-1/2" onPointerDown={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-1 border-b border-slate-100 px-3 pt-3 pb-2">
        {(["all", "stickers", "emojis", "gifs"] as Tab[]).map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === t ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100"}`}>
            {t === "all" ? tr("All") : t === "gifs" ? tr("GIFs") : t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
        <button className="btn-ghost ml-auto p-1.5" title={tr("Close")} onClick={onClose}><X size={16} /></button>
      </div>
      {showStickers && (
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-100 px-3 py-2">
          <button className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100" title={tr("Recent")} onClick={() => jump("recent")}><Clock size={18} /></button>
          {STICKER_PACKS.map((p) => (
            <button key={p.id} title={tr(p.name)} onClick={() => jump(p.id)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg p-0.5 hover:bg-slate-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={stickerUrl(p.stickers[0].id) ?? ""} alt={tr(p.name)} className="max-h-full" />
            </button>
          ))}
        </div>
      )}
      <div ref={scroller} className="flex-1 overflow-y-auto px-3 pb-4">
        <section data-section="recent">
          <div className="mt-3 mb-1 flex items-center justify-between">
            <h3 className="text-sm text-slate-500">{tr("Recent")}</h3>
            {recent.length > 0 && <button className="text-sm font-semibold text-slate-700 hover:underline" onClick={() => { setRecent([]); writeRecent([]); }}>{tr("Clear")}</button>}
          </div>
          {visibleRecent.length
            ? <div className="grid grid-cols-4 gap-1">{visibleRecent.map((r) => item(r, `recent:${r.kind}:${r.id}`))}</div>
            : <p className="py-2 text-xs text-slate-400">{tr("Stickers you use show up here.")}</p>}
        </section>
        {showStickers && STICKER_PACKS.map((p) => (
          <section key={p.id} data-section={p.id}>
            <h3 className="mt-4 mb-1 text-sm text-slate-500">{tr(p.name)}</h3>
            <div className="grid grid-cols-4 gap-1">{p.stickers.map((s) => item({ kind: "sticker", id: s.id }))}</div>
          </section>
        ))}
        {showGifs && (
          <section data-section="gifs">
            <div className="mt-4 mb-1 flex items-center justify-between">
              <h3 className="text-sm text-slate-500">{tr("GIFs on this board")}</h3>
              <button className="flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline" onClick={onUploadGif}><Upload size={14} />{" "}{tr("Upload GIF")}</button>
            </div>
            {gifs.length
              ? <div className="grid grid-cols-3 gap-1">{gifs.map((g) => item({ kind: "gif", id: g }))}</div>
              : <p className="py-2 text-xs text-slate-400">{tr("Upload a GIF or drop one on the board and it will play there.")}</p>}
            {searchGifs && (tab === "gifs"
              ? <GifSearch search={searchGifs} onPick={(g) => pick(searchPick(g))} onDragStart={(e, g) => { e.dataTransfer.setData(STICKER_DRAG_TYPE, JSON.stringify(searchPick(g))); e.dataTransfer.effectAllowed = "copy"; }} />
              : <button className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50" onClick={() => setTab("gifs")}><Search size={14} />{" "}{tr("Search GIFs")}</button>)}
          </section>
        )}
        {showEmojis && EMOJI_GROUPS.map((g) => (
          <section key={g.name}>
            <h3 className="mt-4 mb-1 text-sm text-slate-500">{tr(g.name)}</h3>
            <div className="grid grid-cols-7 gap-0.5">{g.emojis.map((e) => item({ kind: "emoji", id: e }))}</div>
          </section>
        ))}
      </div>
    </div>
  );
}

const searchPick = (g: GifResult): StickerPick => ({ kind: "gif", id: g.url, width: g.width, height: g.height, title: g.title, preview: g.preview });

/** Search box and results (trending until something is typed), loading more as the list scrolls to its end. */
function GifSearch({ search, onPick, onDragStart }: {
  search: (q: string, page: number) => Promise<GifPage>;
  onPick: (g: GifResult) => void;
  onDragStart: (e: React.DragEvent, g: GifResult) => void;
}) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<GifResult[]>([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);
  const more = useRef<HTMLDivElement>(null);

  const load = async (query: string, pg: number) => {
    const id = ++run.current;
    setLoading(true); setError(null);
    try {
      const r = await search(query, pg);
      if (id !== run.current) return;
      setItems((cur) => {
        const base = pg === 1 ? [] : cur;
        const seen = new Set(base.map((x) => x.id));
        return [...base, ...r.items.filter((x) => !seen.has(x.id))];
      });
      setPage(pg); setHasNext(r.hasNext);
    } catch (e) {
      if (id === run.current) setError(e instanceof Error ? e.message : tr("GIF search failed"));
    } finally {
      if (id === run.current) setLoading(false);
    }
  };
  // Searches a moment after typing stops.
  useEffect(() => {
    const t = setTimeout(() => void load(q, 1), q ? 300 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  useEffect(() => {
    const el = more.current;
    if (!el || !hasNext) return;
    const io = new IntersectionObserver((es) => { if (es[0].isIntersecting && !loading) void load(q, page + 1); });
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasNext, loading, page, q]);

  return (
    <div className="mt-4">
      <h3 className="mb-1 text-sm text-slate-500">{q.trim() ? tr("Search results") : tr("Trending GIFs")}</h3>
      <label className="mb-2 flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 focus-within:border-brand-500">
        <Search size={14} className="shrink-0 text-slate-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search GIFs")} aria-label={tr("Search GIFs")}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none" onKeyDown={(e) => e.stopPropagation()} />
        {q && <button title={tr("Clear")} className="text-slate-400 hover:text-slate-600" onClick={() => setQ("")}><X size={14} /></button>}
      </label>
      {error
        ? <p className="py-2 text-xs text-red-600">{error}</p>
        : !loading && !items.length && <p className="py-2 text-xs text-slate-400">{tr("No GIFs found")}{q.trim() ? " " + tr("for “{v0}”", { v0: q.trim() }) : ""}.</p>}
      <div className="columns-2 gap-1">
        {items.map((g) => (
          <button key={g.id} draggable title={g.title || "GIF"} onClick={() => onPick(g)} onDragStart={(e) => onDragStart(e, g)}
            className="mb-1 block w-full overflow-hidden rounded-lg bg-slate-100 transition hover:opacity-90"
            style={g.width && g.height ? { aspectRatio: `${g.width} / ${g.height}` } : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={g.preview} alt={g.title} loading="lazy" draggable={false} className="h-full w-full object-cover" />
          </button>
        ))}
      </div>
      <div ref={more} className="h-4" />
      {loading && <p className="py-2 text-center text-xs text-slate-400">{tr("Loading…")}</p>}
      <p className="pt-1 text-center text-[11px] text-slate-400">{tr("Powered by")}{" "}<a href="https://klipy.com" target="_blank" rel="noreferrer" className="hover:underline">KLIPY</a></p>
    </div>
  );
}
