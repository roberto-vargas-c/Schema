"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImageIcon, ImagePlus, Loader2, Shapes, Upload, X } from "lucide-react";
import { COVER_MAX_PX, type CoverPicture } from "@/lib/board/cover";
import { tr } from "@/lib/i18n";

const q = (share?: string | null) => (share ? `?share=${encodeURIComponent(share)}` : "");

/** Draws a picture (a file, or an address on this site) at most COVER_MAX_PX on its longest side, as a JPEG. */
async function coverBlob(from: Blob | string): Promise<Blob> {
  const blob = typeof from === "string" ? await fetch(from).then((r) => { if (!r.ok) throw new Error("load"); return r.blob(); }) : from;
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) throw new Error("decode");
    const k = Math.min(1, COVER_MAX_PX / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    const ctx = canvas.getContext("2d")!;
    // See-through pictures get a white ground, as on the board.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), "image/jpeg", 0.85));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Makes a card-sized copy of the picture, uploads it to the board and sets it as the cover. Answers the cover's address. */
async function saveCover(boardId: string, from: Blob | string, share?: string | null): Promise<string> {
  const blob = await coverBlob(from);
  const up = await fetch(`/api/boards/${encodeURIComponent(boardId)}/assets${q(share)}`, { method: "POST", headers: { "content-type": "image/jpeg" }, body: blob });
  if (!up.ok) throw new Error((await up.json().catch(() => null))?.error ?? "upload");
  const { url } = (await up.json()) as { url: string };
  await putCover(boardId, url, share);
  return url;
}

async function putCover(boardId: string, src: string | null, share?: string | null) {
  const r = await fetch(`/api/boards/${encodeURIComponent(boardId)}/cover${q(share)}`, {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ src }),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? "save");
}

/** A picture's small preview, or the picture itself when it has none yet. */
function Thumb({ src, className }: { src: string; className?: string }) {
  const [full, setFull] = useState(false);
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={full ? src : `${src}/thumb`} onError={() => setFull(true)} alt="" loading="lazy" decoding="async" draggable={false} className={className} />;
}

/**
 * Picks a board's cover: one of the pictures on the board, or an uploaded one; or goes back to the drawing of the board. Without
 * `pictures` (the boards list), the board's saved pictures are fetched; the open board passes its own, which are up to the moment.
 */
export function BoardCoverDialog({ boardId, title, share, pictures: given, onClose, onSaved }: {
  boardId: string; title?: string; share?: string | null; pictures?: CoverPicture[];
  onClose: () => void; onSaved: (cover: string | null) => void;
}) {
  const [cover, setCover] = useState<string | null | undefined>(undefined);
  const [pictures, setPictures] = useState<CoverPicture[] | null>(given ?? null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const fetchPictures = !given;
  useEffect(() => {
    let stop = false;
    fetch(`/api/boards/${encodeURIComponent(boardId)}/cover${q(share)}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ cover: string | null; pictures: CoverPicture[] }>) : Promise.reject(new Error())))
      .then((d) => { if (stop) return; setCover(d.cover); if (fetchPictures) setPictures(d.pictures); })
      .catch(() => { if (stop) return; setCover(null); if (fetchPictures) setPictures([]); setError(tr("Couldn't load this board's pictures.")); });
    return () => { stop = true; };
  }, [boardId, share, fetchPictures]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [busy, onClose]);

  const run = async (key: string, work: () => Promise<string | null>) => {
    setBusy(key); setError(null);
    try {
      const c = await work();
      onSaved(c);
      onClose();
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      setError(m && !["load", "decode", "encode", "upload", "save"].includes(m) ? m
        : m === "decode" ? tr("That picture couldn't be read. Try a JPEG, PNG or WebP.")
        : tr("Couldn't set the cover. Try again."));
      setBusy(null);
    }
  };

  return (
    <div className="m-scrim fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center sm:p-4" onClick={() => { if (!busy) onClose(); }}>
      <div role="dialog" aria-label={tr("Board cover")} className="card flex max-h-[85dvh] w-full max-w-2xl flex-col rounded-b-none p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-b-xl sm:p-5"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold">{tr("Board cover")}</h2>
            <p className="truncate text-sm text-slate-500">{title ? tr("The picture on “{title}” in the boards list", { title }) : tr("The picture on this board's card in the boards list")}</p>
          </div>
          <button className="btn-ghost p-1" onClick={onClose} disabled={!!busy} title={tr("Close")}><X size={18} /></button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void run("upload", () => saveCover(boardId, f, share));
          }} />
          <button className="btn-primary gap-2" disabled={!!busy} onClick={() => file.current?.click()}>
            {busy === "upload" ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}{" "}{tr("Upload a picture")}
          </button>
          {cover && (
            <button className="btn-ghost gap-2" disabled={!!busy} onClick={() => void run("clear", async () => { await putCover(boardId, null, share); return null; })}>
              {busy === "clear" ? <Loader2 size={16} className="animate-spin" /> : <Shapes size={16} />}{" "}{tr("Show the board drawing")}
            </button>
          )}
          {cover && (
            <span className="ml-auto flex items-center gap-2 text-xs text-slate-500">
              {tr("Now")}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cover} alt={tr("Current cover")} className="h-9 w-16 rounded object-cover ring-1 ring-slate-200" />
            </span>
          )}
        </div>
        {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}

        <h3 className="mt-5 text-sm font-medium text-slate-600">{tr("Pictures on this board")}</h3>
        <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
          {pictures === null ? (
            <div className="flex h-32 items-center justify-center text-slate-400"><Loader2 size={20} className="animate-spin" /></div>
          ) : pictures.length === 0 ? (
            <div className="flex h-32 flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-200 text-sm text-slate-500">
              <ImageIcon size={20} className="text-slate-400" />
              {tr("No pictures on this board yet. Upload one instead.")}
            </div>
          ) : (
            <ul className="grid grid-cols-3 gap-2 pb-1 sm:grid-cols-4">
              {pictures.map((p) => (
                <li key={p.src}>
                  <button title={tr("Use as cover")} disabled={!!busy}
                    className="group relative block aspect-[2/1] w-full overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200 hover:ring-2 hover:ring-brand-500 focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-60"
                    onClick={() => void run(p.src, () => saveCover(boardId, p.src, share))}>
                    <Thumb src={p.src} className="h-full w-full object-cover" />
                    {busy === p.src && <span className="absolute inset-0 flex items-center justify-center bg-white/60"><Loader2 size={18} className="animate-spin text-slate-700" /></span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

/** The cover button on a board's card in the boards list: shows on hover, always on touch screens. */
export function BoardCoverButton({ boardId, title, hasCover }: { boardId: string; title: string; hasCover: boolean }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <button title={hasCover ? tr("Change cover") : tr("Set a cover picture")} aria-label={tr("Cover of {title}", { title })}
        className="absolute right-2 top-2 z-10 flex items-center gap-1.5 rounded-lg bg-white/90 px-2 py-1 text-xs font-medium text-slate-700 shadow-sm ring-1 ring-slate-200 backdrop-blur transition-opacity hover:bg-white focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 [@media(hover:none)]:opacity-100"
        onClick={() => setOpen(true)}>
        <ImagePlus size={14} />{" "}{tr("Cover")}
      </button>
      {open && <BoardCoverDialog boardId={boardId} title={title} onClose={() => setOpen(false)} onSaved={() => router.refresh()} />}
    </>
  );
}
