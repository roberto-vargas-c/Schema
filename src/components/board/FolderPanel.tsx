"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  X, Crosshair, Download, Upload, Trash2, Search, ChevronLeft, ChevronRight, FileText, FileImage, FileVideo, FileSpreadsheet,
  Presentation, FileArchive, FileAudio, FileCode2, File as FileIcon, Box, DraftingCompass, Lock, Loader2, FolderOpen, Check, Pencil, LayoutGrid, List,
} from "lucide-react";
import { FOLDER_COLORS, type FolderElement, type FolderFile } from "@/lib/board/types";
import { baseLength, canPreview, extOf, FOLDER_VIEW_KEY, folderSummary, folderViewOf, formatBytes, isLight, kindOfFile, KIND_COLOR, renamedFile, shade, type FileKind, type FolderView } from "@/lib/board/folder";
import { tr } from "@/lib/i18n";

const ICON: Record<FileKind, typeof FileIcon> = {
  image: FileImage, video: FileVideo, pdf: FileText, doc: FileText, sheet: FileSpreadsheet, slides: Presentation, cad: DraftingCompass,
  model: Box, archive: FileArchive, audio: FileAudio, text: FileCode2, file: FileIcon,
};

const assetId = (url: string) => /^\/api\/assets\/([0-9a-f]+)/.exec(url)?.[1];
const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
};

/**
 * Side panel for a folder on the board: its files as tiles or as a list (the choice is kept in this browser), to preview (pictures and videos), download one by one or all as a .zip,
 * and, for editors, to add (drop or pick), rename and remove files, and rename and recolor the folder. Downloads follow the board's rule: editors only.
 */
export function FolderPanel({ el, canEdit, busy, onUpdate, onClose, onLocate, onAddFiles, onDownload, onDownloadAll, onOpenPdf }: {
  el: FolderElement;
  canEdit: boolean;
  /** What is being uploaded into this folder right now, if anything. */
  busy: string | null;
  onUpdate: (patch: Partial<FolderElement>) => void;
  onClose: () => void;
  onLocate: () => void;
  onAddFiles: (files: File[]) => void;
  onDownload: (f: FolderFile) => void;
  onDownloadAll: () => void;
  /** Reads a PDF full screen; missing when the person can't open the file (viewers). */
  onOpenPdf?: (f: FolderFile) => void;
}) {
  const files = useMemo(() => el.files ?? [], [el.files]);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<FolderView>(() => { try { return folderViewOf(localStorage.getItem(FOLDER_VIEW_KEY)); } catch { return "grid"; } });
  const chooseView = (v: FolderView) => {
    setView(v);
    try { localStorage.setItem(FOLDER_VIEW_KEY, v); } catch { /* private mode */ }
  };
  const [title, setTitle] = useState(el.title);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  /** The file being renamed and what has been typed so far. */
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const pick = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => setTitle(el.title), [el.title]);
  // Name a new folder first.
  useEffect(() => {
    if (canEdit && el.title === "New folder" && !files.length) setTimeout(() => titleRef.current?.select(), 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shown = query ? files.filter((f) => f.name.toLowerCase().includes(query.toLowerCase())) : files;
  const previewable = shown.filter(canPreview);
  const current = preview ? files.find((f) => f.id === preview) : undefined;
  const step = (d: number) => {
    const i = previewable.findIndex((f) => f.id === preview);
    if (i >= 0 && previewable.length) setPreview(previewable[(i + d + previewable.length) % previewable.length].id);
  };
  const onKey = (e: { key: string; target: EventTarget | null }) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    if (e.key === "Escape") { if (preview) setPreview(null); else onClose(); }
    else if (preview && e.key === "ArrowRight") step(1);
    else if (preview && e.key === "ArrowLeft") step(-1);
  };
  // Keys pressed inside the panel stop there (so the board ignores them); keys pressed elsewhere reach the window.
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const saveTitle = () => {
    const t = title.trim().slice(0, 80) || tr("Folder");
    if (t !== el.title) onUpdate({ title: t });
    setTitle(t);
  };
  // The box goes away on Enter and Esc, which can blur it too: only the first of those counts.
  const renameDone = useRef(true);
  const startRename = (f: FolderFile) => { renameDone.current = false; setRenaming({ id: f.id, name: f.name }); };
  const endRename = (save: boolean) => {
    if (renameDone.current) return;
    renameDone.current = true;
    const f = renaming && files.find((x) => x.id === renaming.id);
    setRenaming(null);
    if (!save || !f || !renaming) return;
    const name = renamedFile(f.name, renaming.name);
    if (name !== f.name) onUpdate({ files: files.map((x) => (x.id === f.id ? { ...x, name } : x)) });
  };
  const color = el.fill || FOLDER_COLORS[0];
  const open = (f: FolderFile) => (canPreview(f) ? setPreview(f.id) : onOpenPdf && kindOfFile(f) === "pdf" ? onOpenPdf(f) : canEdit ? onDownload(f) : undefined);
  const openTitle = (f: FolderFile) => (canPreview(f) || (onOpenPdf && kindOfFile(f) === "pdf") ? tr("Open {name}", { name: f.name }) : canEdit ? tr("Download {name}", { name: f.name }) : f.name);
  /** Download, rename and remove for one file; `cls` is the look of a button (it differs between tiles and rows). */
  const actions = (f: FolderFile, cls: string) => canEdit && (
    <>
      <button className={cls} title={tr("Download {name}", { name: f.name })} onClick={() => onDownload(f)}>
        <Download size={14} />
      </button>
      <button className={cls} title={tr("Rename")} aria-label={tr("Rename {name}", { name: f.name })} onClick={() => startRename(f)}>
        <Pencil size={14} />
      </button>
      {confirmDelete === f.id ? (
        <button className="rounded-md bg-red-600 px-2 py-1 text-xs font-medium text-white shadow" onClick={() => {
          onUpdate({ files: files.filter((x) => x.id !== f.id) }); setConfirmDelete(null);
        }} onBlur={() => setConfirmDelete(null)} autoFocus>{tr("Remove")}</button>
      ) : (
        <button className={`${cls} hover:text-red-600`} title={tr("Remove from the folder")} onClick={() => setConfirmDelete(f.id)}>
          <Trash2 size={14} />
        </button>
      )}
    </>
  );
  const renameBox = (f: FolderFile, cls: string) => renaming && (
    <input value={renaming.name} autoFocus maxLength={120} aria-label={tr("File name")}
      onFocus={(e) => e.currentTarget.setSelectionRange(0, baseLength(f.name))}
      onChange={(e) => setRenaming({ id: f.id, name: e.target.value })} onBlur={() => endRename(true)}
      onKeyDown={(e) => { if (e.key === "Enter") endRename(true); else if (e.key === "Escape") endRename(false); }}
      className={`${cls} rounded-md border border-brand-500 bg-white px-1 py-0.5 text-sm font-medium text-slate-800 outline-none ring-2 ring-brand-500/20`} />
  );

  return (
    <aside className="m-panel absolute bottom-3 left-3 right-3 top-16 z-30 flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl sm:left-auto sm:w-[min(560px,calc(100vw-24px))]"
      onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => { e.stopPropagation(); onKey(e); }} onWheel={(e) => e.stopPropagation()}
      onDragOver={(e) => { e.stopPropagation(); if (canEdit && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
      onDrop={(e) => {
        e.stopPropagation();
        setDragging(false);
        const fs = Array.from(e.dataTransfer.files);
        if (fs.length && canEdit) { e.preventDefault(); onAddFiles(fs); }
      }}>
      {/* Header: the folder's color as a band, its name, and what's inside. */}
      <div className="relative px-4 pb-3 pt-3" style={{ background: `linear-gradient(135deg, ${shade(color, 0.12)}, ${color})`, color: isLight(color) ? "#1f2937" : "#fff" }}>
        <div className="flex items-start gap-3">
          <FolderGlyph color={color} />
          <div className="min-w-0 flex-1">
            {canEdit ? (
              <input ref={titleRef} value={title} onChange={(e) => setTitle(e.target.value)} onBlur={saveTitle}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} aria-label={tr("Folder name")}
                className="w-full rounded-md bg-transparent px-1 py-0.5 text-lg font-semibold outline-none placeholder:opacity-60 hover:bg-black/5 focus:bg-black/10" />
            ) : (
              <div className="truncate px-1 py-0.5 text-lg font-semibold">{el.title || tr("Folder")}</div>
            )}
            <div className="px-1 text-xs opacity-80">{folderSummary(el)}</div>
          </div>
          <div className="flex items-center gap-0.5">
            <button className="rounded-md p-1.5 hover:bg-black/10" title={tr("Show on the board")} onClick={onLocate}><Crosshair size={16} /></button>
            <button className="rounded-md p-1.5 hover:bg-black/10" title={tr("Close (Esc)")} onClick={onClose}><X size={16} /></button>
          </div>
        </div>
        {canEdit && (
          <div className="mt-2 flex items-center gap-1.5 px-1" role="radiogroup" aria-label={tr("Folder color")}>
            {FOLDER_COLORS.map((c) => (
              <button key={c} role="radio" aria-checked={c === color} title={tr("Folder color")} onClick={() => onUpdate({ fill: c })}
                className="grid h-5 w-5 place-items-center rounded-full ring-2 ring-white/70 transition hover:scale-110" style={{ background: c }}>
                {c === color && <Check size={12} color={isLight(c) ? "#1f2937" : "#fff"} strokeWidth={3} />}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2">
        {canEdit && (
          <button className="btn-primary px-3 py-1.5" onClick={() => pick.current?.click()} disabled={!!busy}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}{" "}{tr("Add files")}
          </button>
        )}
        <button className="btn-ghost border border-slate-200 px-3 py-1.5 disabled:opacity-50" disabled={!canEdit || !files.length} onClick={onDownloadAll}
          title={canEdit ? tr("Download every file in one .zip") : tr("Only editors can download files from this board")}>
          <Download size={15} />{" "}{tr("Download all")}
        </button>
        {files.length > 0 && (
          <div className={`ml-auto flex flex-1 items-center justify-end gap-2 ${files.length > 6 ? "min-w-[200px]" : ""}`}>
            {files.length > 6 && (
              <label className="flex min-w-[120px] flex-1 items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1.5 text-sm sm:max-w-[200px]">
                <Search size={14} className="text-slate-400" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr("Find a file")} className="w-full bg-transparent outline-none" />
              </label>
            )}
            <div className="flex shrink-0 rounded-lg border border-slate-200 p-0.5" role="radiogroup" aria-label={tr("View")}>
              {([["grid", LayoutGrid, tr("Grid view")], ["list", List, tr("List view")]] as const).map(([v, Icon, label]) => (
                <button key={v} role="radio" aria-checked={view === v} title={label} aria-label={label} onClick={() => chooseView(v)}
                  className={`rounded-md p-1.5 ${view === v ? "bg-slate-200 text-slate-900" : "text-slate-500 hover:bg-slate-100"}`}>
                  <Icon size={15} />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {busy && <div className="border-b border-slate-100 bg-brand-50 px-4 py-1.5 text-xs text-brand-700">{busy}</div>}
      {!canEdit && files.length > 0 && (
        <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-4 py-1.5 text-xs text-slate-500">
          <Lock size={12} />{" "}{tr("You can look through this folder. Only editors of the board can download its files.")}
        </div>
      )}

      <div className="relative flex-1 overflow-y-auto p-3">
        {files.length === 0 ? (
          <button disabled={!canEdit} onClick={() => pick.current?.click()}
            className="flex h-full min-h-[220px] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-200 text-slate-500 enabled:hover:border-brand-500 enabled:hover:text-brand-700">
            <FolderOpen size={36} strokeWidth={1.5} />
            <span className="text-sm font-medium">{canEdit ? tr("Drop files here, or click to choose") : tr("This folder is empty")}</span>
            {canEdit && <span className="text-xs text-slate-400">{tr("Drawings, PDFs, pictures, models, spreadsheets… anything up to the board's file size limit")}</span>}
          </button>
        ) : view === "list" ? (
          <ul className="space-y-0.5">
            {shown.map((f) => {
              const kind = kindOfFile(f), Icon = ICON[kind], aid = assetId(f.url);
              const editing = canEdit && renaming?.id === f.id;
              const thumb = (
                <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-md" style={{ background: `${KIND_COLOR[kind]}14` }}>
                  {kind === "image" && aid && canPreview(f) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/assets/${aid}/thumb`} alt="" loading="lazy" className="h-full w-full object-cover"
                      onError={(e) => { const i = e.currentTarget; if (!i.dataset.full) { i.dataset.full = "1"; i.src = f.url; } }} />
                  ) : (
                    <Icon size={20} strokeWidth={1.5} color={KIND_COLOR[kind]} />
                  )}
                </div>
              );
              const ext = (extOf(f.name) || kind).toUpperCase();
              return (
                <li key={f.id} className="group flex items-center gap-1 rounded-lg px-1.5 hover:bg-slate-50">
                  {editing ? (
                    // The row is a button, so it can't hold the box: while renaming it steps aside.
                    <div className="flex min-w-0 flex-1 items-center gap-3 py-1.5">{thumb}{renameBox(f, "min-w-0 flex-1")}</div>
                  ) : (
                    <button className="flex min-w-0 flex-1 items-center gap-3 py-1.5 text-left" onClick={() => open(f)} title={openTitle(f)}>
                      {thumb}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-slate-800">{f.name}</div>
                        <div className="truncate text-xs text-slate-500">
                          <span className="font-semibold" style={{ color: KIND_COLOR[kind] }}>{ext}</span>
                          <span className="sm:hidden">{` · ${formatBytes(f.size)}`}{when(f.added) && ` · ${when(f.added)}`}</span>
                          {f.by && ` · ${f.by}`}
                        </div>
                      </div>
                      <span className="hidden w-16 shrink-0 text-right text-xs tabular-nums text-slate-500 sm:block">{formatBytes(f.size)}</span>
                      <span className="hidden w-14 shrink-0 text-right text-xs text-slate-500 sm:block">{when(f.added)}</span>
                    </button>
                  )}
                  {canEdit && (
                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                      {actions(f, "rounded-md p-1.5 text-slate-500 hover:bg-slate-200")}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {shown.map((f) => {
              const kind = kindOfFile(f), Icon = ICON[kind], aid = assetId(f.url);
              return (
                <li key={f.id} className="group relative overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-slate-300 hover:shadow-md">
                  <button className="block w-full text-left" onClick={() => open(f)} title={openTitle(f)}>
                    <div className="relative grid aspect-[4/3] place-items-center overflow-hidden" style={{ background: `${KIND_COLOR[kind]}14` }}>
                      {kind === "image" && aid && canPreview(f) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/api/assets/${aid}/thumb`} alt="" loading="lazy" className="h-full w-full object-cover"
                          onError={(e) => { const i = e.currentTarget; if (!i.dataset.full) { i.dataset.full = "1"; i.src = f.url; } }} />
                      ) : (
                        <Icon size={34} strokeWidth={1.5} color={KIND_COLOR[kind]} />
                      )}
                      <span className="absolute bottom-1.5 left-1.5 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white" style={{ background: KIND_COLOR[kind] }}>
                        {extOf(f.name) || kind}
                      </span>
                    </div>
                    <div className="px-2.5 pb-2 pt-1.5">
                      <div className="truncate text-sm font-medium text-slate-800" title={f.name}>{f.name}</div>
                      <div className="truncate text-xs text-slate-500">{formatBytes(f.size)}{when(f.added) && ` · ${when(f.added)}`}{f.by && ` · ${f.by}`}</div>
                    </div>
                  </button>
                  <div className="absolute right-1.5 top-1.5 flex gap-1 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                    {actions(f, "rounded-md bg-white/95 p-1.5 text-slate-700 shadow hover:bg-white")}
                  </div>
                  {/* Renaming: a box over the name (the tile itself is a button, so it can't hold one). */}
                  {canEdit && renaming?.id === f.id && renameBox(f, "absolute bottom-[21px] left-1.5 right-1.5")}
                </li>
              );
            })}
          </ul>
        )}
        {query && !shown.length && <p className="py-10 text-center text-sm text-slate-500">{tr("No file matches “{query}”.", { query })}</p>}
        {dragging && (
          <div className="pointer-events-none absolute inset-2 grid place-items-center rounded-xl border-2 border-dashed border-brand-500 bg-brand-50/90 text-brand-700">
            <div className="flex flex-col items-center gap-1"><Upload size={28} /><span className="text-sm font-medium">{tr("Drop to add to “")}{el.title || tr("Folder")}”</span></div>
          </div>
        )}
      </div>

      {current && (
        <div className="absolute inset-0 z-10 flex flex-col bg-slate-950 text-white">
          <div className="flex items-center gap-2 px-3 py-2">
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{current.name}</span>
            <span className="text-xs text-white/60">{formatBytes(current.size)}</span>
            {canEdit && <button className="rounded-md p-1.5 hover:bg-white/10" title={tr("Download")} onClick={() => onDownload(current)}><Download size={16} /></button>}
            <button className="rounded-md p-1.5 hover:bg-white/10" title={tr("Back to the folder (Esc)")} onClick={() => setPreview(null)}><X size={16} /></button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center p-3">
            {kindOfFile(current) === "video" ? (
              <video key={current.id} src={current.url} controls className="max-h-full max-w-full rounded-lg" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={current.id} src={current.url} alt={current.name} className="max-h-full max-w-full rounded-lg object-contain" />
            )}
            {previewable.length > 1 && (
              <>
                <button className="absolute left-2 rounded-full bg-white/10 p-2 hover:bg-white/20" title={tr("Previous (←)")} onClick={() => step(-1)}><ChevronLeft size={20} /></button>
                <button className="absolute right-2 rounded-full bg-white/10 p-2 hover:bg-white/20" title={tr("Next (→)")} onClick={() => step(1)}><ChevronRight size={20} /></button>
              </>
            )}
          </div>
        </div>
      )}
      <input ref={pick} type="file" multiple hidden onChange={(e) => { const fs = Array.from(e.target.files ?? []); if (fs.length) onAddFiles(fs); e.target.value = ""; }} />
    </aside>
  );
}

/** The folder's own little picture, in its color. */
function FolderGlyph({ color }: { color: string }) {
  return (
    <svg width="40" height="34" viewBox="0 0 40 34" aria-hidden className="mt-0.5 shrink-0 drop-shadow">
      <path d="M3 2h11l4 4h19a3 3 0 0 1 3 3v22a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3z" fill={shade(color, -0.22)} />
      <rect x="6" y="7" width="26" height="18" rx="2" fill="#fff" transform="rotate(-4 19 16)" />
      <path d="M0 13a3 3 0 0 1 3-3h34a3 3 0 0 1 3 3v18a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3z" fill={shade(color, 0.1)} stroke="#fff" strokeOpacity=".5" />
    </svg>
  );
}
