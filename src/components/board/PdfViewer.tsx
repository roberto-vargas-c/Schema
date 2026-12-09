"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, LayoutGrid, Maximize2, Minimize2, X } from "lucide-react";
import { tr } from "@/lib/i18n";

/**
 * Full-screen reader for a PDF: one page at a time, with the pages along the bottom. Pages come from `pageSrc` when they're
 * already rendered, otherwise from `render` (which may be missing: then the page says it isn't ready). Only the page being read
 * and its neighbours are loaded, so long documents open at once.
 */
export function PdfViewer({ title, sizes, start = 1, pageSrc, render, note, onClose, onDownload, onExpand, expandLabel }: {
  title: string;
  /** Each page's size (any unit: only the shape matters). */
  sizes: { w: number; h: number }[];
  start?: number;
  pageSrc: (page: number) => string | undefined;
  render?: (page: number) => Promise<string>;
  /** A line under the title, such as "first 300 of 412 pages". */
  note?: string;
  onClose: () => void;
  onDownload?: () => void;
  /** Lays the pages out on the board (or gathers them back). */
  onExpand?: () => void;
  expandLabel?: string;
}) {
  const count = sizes.length;
  const [page, setPage] = useState(Math.min(Math.max(1, start), count));
  const [rendered, setRendered] = useState<Record<number, string>>({});
  const [failed, setFailed] = useState<Record<number, boolean>>({});
  const [wide, setWide] = useState(false);
  const asked = useRef(new Set<number>());
  const strip = useRef<HTMLDivElement>(null);
  const srcOf = (n: number) => pageSrc(n) ?? rendered[n];

  // The page being read first, then the ones either side, so turning a page is instant.
  useEffect(() => {
    if (!render) return;
    for (const n of [page, page + 1, page - 1]) {
      if (n < 1 || n > count || srcOf(n) || asked.current.has(n)) continue;
      asked.current.add(n);
      render(n).then((src) => setRendered((r) => ({ ...r, [n]: src })), () => setFailed((f) => ({ ...f, [n]: true })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, count, render]);
  useEffect(() => {
    strip.current?.querySelector(`[data-page="${page}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [page]);

  const go = (n: number) => setPage(Math.min(count, Math.max(1, n)));
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      const k = e.key;
      if (k === "Escape") onClose();
      else if (k === "ArrowRight" || k === "PageDown" || (k === " " && !e.shiftKey)) go(page + 1);
      else if (k === "ArrowLeft" || k === "PageUp" || (k === " " && e.shiftKey)) go(page - 1);
      else if (k === "Home") go(1);
      else if (k === "End") go(count);
      else if (k.toLowerCase() === "f" && !e.metaKey && !e.ctrlKey) setWide((w) => !w);
      // Other keys don't reach the board underneath (Delete there would remove what's selected).
      else { e.stopImmediatePropagation(); return; }
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });

  const src = srcOf(page);
  const size = sizes[page - 1];
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white" role="dialog" aria-label={tr("{title}, page {page} of {count}", { title, page, count })}
      onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-2 px-3 py-2">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{title}</div>
          <div className="text-xs text-white/60">{tr("Page {page} of {count}", { page, count })}{note ? ` · ${note}` : ""}</div>
        </div>
        <button className="rounded-md p-1.5 hover:bg-white/10" title={wide ? tr("Fit the page (F)") : tr("Fit the width (F)")} onClick={() => setWide((w) => !w)}>
          {wide ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
        {onExpand && (
          <button className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm hover:bg-white/10" title={expandLabel} onClick={onExpand}>
            <LayoutGrid size={16} /><span className="hidden sm:inline">{expandLabel}</span>
          </button>
        )}
        {onDownload && <button className="rounded-md p-1.5 hover:bg-white/10" title={tr("Download the PDF")} onClick={onDownload}><Download size={16} /></button>}
        <button className="rounded-md p-1.5 hover:bg-white/10" title={tr("Close (Esc)")} onClick={onClose}><X size={18} /></button>
      </div>

      <div className={`relative flex min-h-0 flex-1 justify-center px-3 sm:px-14 ${wide ? "overflow-auto" : "items-center overflow-hidden"}`}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={page} src={src} alt={tr("Page {page}", { page })} draggable={false}
            className={`select-none rounded bg-white shadow-2xl ${wide ? "h-auto w-full max-w-[1400px] self-start" : "max-h-full max-w-full object-contain"}`} />
        ) : (
          <div className="grid max-h-full max-w-full place-items-center rounded bg-white/5 text-sm text-white/70"
            style={{ aspectRatio: `${size.w} / ${size.h}`, height: wide ? undefined : "100%", width: wide ? "100%" : undefined }}>
            {failed[page] || !render ? (
              <span className="px-6 text-center">{render ? tr("This page couldn't be shown.") : tr("This page isn't ready yet. It appears once an editor opens or expands the PDF.")}</span>
            ) : (
              <span className="flex items-center gap-2"><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />{" "}{tr("Page {page}…", { page })}</span>
            )}
          </div>
        )}
        {count > 1 && <>
          <button className="fixed left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-2 hover:bg-white/20 disabled:opacity-30" title={tr("Previous page (←)")}
            disabled={page <= 1} onClick={() => go(page - 1)}><ChevronLeft size={22} /></button>
          <button className="fixed right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-2 hover:bg-white/20 disabled:opacity-30" title={tr("Next page (→)")}
            disabled={page >= count} onClick={() => go(page + 1)}><ChevronRight size={22} /></button>
        </>}
      </div>

      {count > 1 && (
        <div ref={strip} className="flex gap-2 overflow-x-auto px-3 py-2" aria-label={tr("Pages")}>
          {sizes.map((s, i) => {
            const n = i + 1, t = srcOf(n);
            return (
              <button key={n} data-page={n} onClick={() => go(n)} title={tr("Page {n}", { n })}
                className={`relative h-16 shrink-0 overflow-hidden rounded border-2 bg-white/10 ${n === page ? "border-brand-400" : "border-transparent opacity-70 hover:opacity-100"}`}
                style={{ aspectRatio: `${s.w} / ${s.h}` }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {t && <img src={thumbOf(t)} alt="" loading="lazy" className="h-full w-full bg-white object-cover"
                  onError={(e) => { if (e.currentTarget.src !== new URL(t, location.href).href) e.currentTarget.src = t; }} />}
                <span className="absolute bottom-0 right-0 rounded-tl bg-slate-900/80 px-1 text-[10px] leading-4">{n}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** The board keeps a small copy of each uploaded picture; the page strip uses it rather than the full page. */
const thumbOf = (src: string) => src.replace(/^(\/api\/assets\/[0-9a-f]+)(\?.*)?$/, "$1/thumb");
