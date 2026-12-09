"use client";

import { useEffect, useRef, useState } from "react";
import { Shapes } from "lucide-react";
import { useDarkMode } from "@/components/ThemeToggle";
import { BoardDrawing } from "@/components/BoardDrawing";
import type { BoardPreview } from "@/lib/board/preview";
import { tr } from "@/lib/i18n";

/** Previews already fetched on this page, by board and version (going back to the list doesn't fetch them again). */
const seen = new Map<string, BoardPreview | null>();

/**
 * The drawing on a board's card in the boards list. The preview is fetched once the card is near the screen, and the
 * browser keeps it until the board changes (`version` is when it last did). An empty board gets a placeholder. A board with a
 * cover shows that picture instead.
 */
export function BoardThumb({ boardId, version, cover, className = "" }: { boardId: string; version: number; cover?: string | null; className?: string }) {
  if (cover) return <BoardCoverImage src={cover} className={className} />;
  return <BoardDrawingThumb boardId={boardId} version={version} className={className} />;
}

/** A board's cover (src/lib/board/cover.ts), filling the card. */
function BoardCoverImage({ src, className }: { src: string; className: string }) {
  return (
    <div className={`relative overflow-hidden bg-slate-100 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" loading="lazy" decoding="async" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
    </div>
  );
}

function BoardDrawingThumb({ boardId, version, className }: { boardId: string; version: number; className: string }) {
  const key = `${boardId}:${version}`;
  const [preview, setPreview] = useState<BoardPreview | null | undefined>(() => seen.get(key));
  const ref = useRef<HTMLDivElement>(null);
  const dark = useDarkMode();

  useEffect(() => {
    if (preview !== undefined) return;
    const el = ref.current;
    if (!el) return;
    let stop = false;
    const load = () => {
      fetch(`/api/boards/${encodeURIComponent(boardId)}/preview?v=${version}`)
        .then((r) => (r.ok ? (r.json() as Promise<BoardPreview>) : null))
        .catch(() => null)
        .then((p) => { seen.set(key, p); if (!stop) setPreview(p); });
    };
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); load(); }
    }, { rootMargin: "400px" });
    io.observe(el);
    return () => { stop = true; io.disconnect(); };
  }, [boardId, version, key, preview]);

  const empty = preview && preview.elements.length === 0;
  return (
    <div ref={ref} className={`relative overflow-hidden bg-slate-50 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:16px_16px] ${className}`}>
      {preview && !empty && <BoardDrawing elements={preview.elements} dark={dark} className="absolute inset-0 h-full w-full p-3" />}
      {empty && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-slate-400">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-slate-200"><Shapes size={18} /></span>
          <span className="text-xs">{tr("Empty board")}</span>
        </div>
      )}
    </div>
  );
}
