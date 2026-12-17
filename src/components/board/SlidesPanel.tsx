"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, CircleMinus, Copy, Eye, EyeOff, GripVertical, Play, Plus, Presentation, Sparkles, Trash2, X } from "lucide-react";
import { BoardDrawing } from "@/components/BoardDrawing";
import { NOTES_MAX, playable, slidePicture, type Deck } from "@/lib/board/slides";
import { SAMPLE, SLIDE_LAYOUTS, SLIDE_THEMES, slideElements, slideTheme, type SlideLayoutId, type SlideThemeId } from "@/lib/board/slideLayouts";
import { localizeElements } from "@/lib/i18n/content";
import type { BoardElement } from "@/lib/board/types";
import { tr, trn } from "@/lib/i18n";

const THEME_KEY = "schema-slide-theme";
/** The slide theme this browser used last. */
export function rememberedTheme(): SlideThemeId {
  try { return slideTheme(localStorage.getItem(THEME_KEY) ?? undefined).id; } catch { return "schema"; }
}
export function rememberTheme(id: SlideThemeId) {
  try { localStorage.setItem(THEME_KEY, id); } catch { /* private mode */ }
}

/** A small picture of one slide. Drawn again only when something on the slide changes. */
const SlideThumb = memo(function SlideThumb({ frame, elements, dark }: { frame: BoardElement; elements: BoardElement[]; dark: boolean }) {
  const last = useRef<BoardElement[]>([]);
  const els = useMemo(() => {
    const next = slidePicture(frame, elements);
    const same = next.length === last.current.length && next.every((e, i) => e === last.current[i]);
    if (!same) last.current = next;
    return last.current;
  }, [frame, elements]);
  return <BoardDrawing elements={els} dark={dark} area={frame} className="h-full w-full" />;
});

const layoutCache = new Map<string, BoardElement[]>();
function layoutPicture(layout: SlideLayoutId, theme: SlideThemeId) {
  const key = `${layout}|${theme}|${document.documentElement.lang}`;
  let els = layoutCache.get(key);
  if (!els) { els = localizeElements(slideElements(SAMPLE[layout], slideTheme(theme)), tr); layoutCache.set(key, els); }
  return els;
}

/**
 * The presentation's edit mode: the slides in order, each with a picture. Pick one to go to it on the board, drag it (or use
 * the arrows) to reorder, hide it, duplicate it, take it out of the presentation or delete it, and write its speaker notes.
 * New slides come from the layouts; frames that are on the board but not in the presentation are listed below, ready to add.
 */
export function SlidesPanel({
  deck, elements, selection, dark, canEdit, ai, onGo, onMove, onHide, onNotes, onAdd, onDuplicate, onRemove, onDelete, onInclude, onOnly, onPresent, onAi, onClose,
}: {
  deck: Deck; elements: BoardElement[]; selection: string[]; dark: boolean; canEdit: boolean;
  /** Whether "Create with AI" is offered. */
  ai: boolean;
  onGo: (frame: BoardElement) => void;
  onMove: (from: number, to: number) => void;
  onHide: (id: string, hidden: boolean) => void;
  onNotes: (id: string, notes: string) => void;
  /** Adds a slide of this layout after the slide at `after` (at the end when undefined). */
  onAdd: (layout: SlideLayoutId, theme: SlideThemeId, after?: number) => void;
  onDuplicate: (frame: BoardElement, index: number) => void;
  onRemove: (id: string) => void;
  onDelete: (frame: BoardElement) => void;
  /** Makes a frame of the board a slide. */
  onInclude: (frame: BoardElement) => void;
  /** Keeps only these frames as the slides. */
  onOnly: (ids: string[]) => void;
  onPresent: (fromId?: string) => void;
  onAi: () => void;
  onClose: () => void;
}) {
  const [active, setActive] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [theme, setTheme] = useState<SlideThemeId>("schema");
  const [drag, setDrag] = useState<{ from: number; over: number | null } | null>(null);
  const [notes, setNotes] = useState("");
  useEffect(() => setTheme(rememberedTheme()), []);

  const slides = deck.slides;
  // A slide picked on the board is the one the panel works on.
  const picked = selection.length === 1 ? slides.find((s) => s.id === selection[0])?.id : undefined;
  useEffect(() => { if (picked) setActive(picked); }, [picked]);
  const index = slides.findIndex((s) => s.id === active);
  const current = index >= 0 ? slides[index] : null;
  const saved = current?.slide?.notes ?? "";
  useEffect(() => setNotes(saved), [current?.id, saved]);
  const shown = playable(deck).length;
  const selectedFrames = useMemo(() => {
    const ids = new Set(selection);
    return slides.filter((s) => ids.has(s.id)).map((s) => s.id);
  }, [selection, slides]);

  const go = (f: BoardElement) => { setActive(f.id); onGo(f); };
  const tool = (title: string, Icon: typeof Eye, onClick: () => void, o: { disabled?: boolean; danger?: boolean } = {}) => (
    <button type="button" title={title} aria-label={title} disabled={o.disabled} onClick={onClick}
      className={`rounded-md p-1.5 disabled:opacity-30 ${o.danger ? "text-rose-600 hover:bg-rose-50" : "text-slate-600 hover:bg-slate-100"}`}><Icon size={16} /></button>
  );

  return (
    <aside data-slides-panel className="m-panel absolute right-3 top-16 z-20 flex h-[calc(100%-5rem)] w-80 max-w-[calc(100vw-24px)] flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
      <div className="flex items-center gap-2 border-b border-slate-100 p-2 pl-3">
        <h2 className="flex flex-1 items-center gap-2 font-semibold"><Presentation size={16} className="text-brand-600" /> {tr("Slides")}
          <span className="text-xs font-normal text-slate-500">{shown === slides.length ? slides.length : tr("{shown} of {total} shown", { shown, total: slides.length })}</span>
        </h2>
        <button className="btn-primary px-2.5 py-1" disabled={!shown} onClick={() => onPresent(current && !current.slide?.hidden ? current.id : undefined)}
          title={current && !current.slide?.hidden ? tr("Present from this slide") : tr("Present from the first slide")}>
          <Play size={14} /> {tr("Present")}
        </button>
        <button className="btn-ghost p-1" onClick={onClose} aria-label={tr("Close")}><X size={16} /></button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2 text-sm">
        {!slides.length && (
          <div className="space-y-2 px-2 py-6 text-center text-slate-600">
            <p className="font-medium text-slate-800">{tr("No slides yet")}</p>
            <p>{canEdit ? tr("Add a slide below, or draw frames on the board: each frame can be a slide.") : tr("This board has no frames to present.")}</p>
          </div>
        )}
        {!deck.picked && slides.length > 0 && canEdit && (
          <div className="mb-2 space-y-2 rounded-lg bg-brand-50 p-2.5 text-slate-700">
            <p>{trn(slides.length, "Present plays the board's {n} frame. Reorder, hide or take out slides here and only your slides will play.",
              "Present plays all {n} frames of the board, in reading order. Reorder, hide or take out slides here and only your slides will play.")}</p>
            {selectedFrames.length > 0 && selectedFrames.length < slides.length
              ? <button className="btn-outline w-full py-1" onClick={() => onOnly(selectedFrames)}>{trn(selectedFrames.length, "Use only the selected frame", "Use only the {n} selected frames")}</button>
              : slides.length > 1 && <p className="text-xs text-slate-500">{tr("To keep just a few, select those frames on the board first.")}</p>}
          </div>
        )}
        <ol className="space-y-1">
          {slides.map((f, i) => {
            const on = f.id === active, hidden = !!f.slide?.hidden;
            return (
              <li key={f.id} data-slide-row={i + 1}
                className={`relative rounded-lg ${on ? "bg-slate-100 ring-1 ring-brand-500" : "hover:bg-slate-50"} ${drag?.from === i ? "opacity-40" : ""}`}
                draggable={canEdit}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", f.id); setDrag({ from: i, over: null }); }}
                onDragOver={(e) => { if (!drag) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); const over = e.clientY < r.top + r.height / 2 ? i : i + 1; if (over !== drag.over) setDrag({ ...drag, over }); }}
                onDragEnd={() => setDrag(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  if (drag && drag.over !== null) { const to = drag.over > drag.from ? drag.over - 1 : drag.over; if (to !== drag.from) onMove(drag.from, to); }
                  setDrag(null);
                }}>
                {drag && drag.over === i && <div className="absolute inset-x-1 -top-1 h-0.5 rounded bg-brand-600" />}
                {drag && drag.over === i + 1 && i === slides.length - 1 && <div className="absolute inset-x-1 -bottom-1 h-0.5 rounded bg-brand-600" />}
                <div className="flex cursor-pointer items-center gap-2 p-1.5" onClick={() => go(f)}>
                  <span className="flex w-6 shrink-0 flex-col items-center text-xs tabular-nums text-slate-500">
                    {i + 1}
                    {canEdit && <GripVertical size={13} className="mt-0.5 hidden cursor-grab text-slate-300 sm:block" />}
                  </span>
                  <span className={`relative block aspect-video w-28 shrink-0 overflow-hidden rounded border border-slate-200 bg-white ${hidden ? "opacity-40" : ""}`}>
                    <SlideThumb frame={f} elements={elements} dark={dark} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`line-clamp-2 break-words ${hidden ? "text-slate-400" : "text-slate-800"}`}>{f.text || tr("Frame")}</span>
                    {hidden && <span className="mt-0.5 flex items-center gap-1 text-xs text-slate-400"><EyeOff size={12} /> {tr("Hidden")}</span>}
                    {!hidden && f.slide?.notes && <span className="mt-0.5 block text-xs text-slate-400">{tr("Has notes")}</span>}
                  </span>
                </div>
                {on && canEdit && (
                  <div className="space-y-1.5 px-1.5 pb-1.5">
                    <div className="flex items-center gap-0.5">
                      {tool(tr("Move up"), ArrowUp, () => onMove(i, i - 1), { disabled: i === 0 })}
                      {tool(tr("Move down"), ArrowDown, () => onMove(i, i + 1), { disabled: i === slides.length - 1 })}
                      {tool(hidden ? tr("Show this slide when presenting") : tr("Skip this slide when presenting"), hidden ? Eye : EyeOff, () => onHide(f.id, !hidden))}
                      {tool(tr("Duplicate slide"), Copy, () => onDuplicate(f, i))}
                      <span className="flex-1" />
                      {tool(tr("Take out of the presentation (the frame stays on the board)"), CircleMinus, () => { setActive(null); onRemove(f.id); })}
                      {tool(tr("Delete the slide and what is on it"), Trash2, () => { setActive(null); onDelete(f); }, { danger: true })}
                    </div>
                    <textarea className="input min-h-16 resize-y py-1.5 text-sm" maxLength={NOTES_MAX} value={notes} placeholder={tr("Speaker notes: only you see them while presenting")}
                      aria-label={tr("Speaker notes")} onChange={(e) => setNotes(e.target.value)} onBlur={() => { if (notes !== saved) onNotes(f.id, notes); }} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>

        {deck.others.length > 0 && (
          <section className="mt-3 border-t border-slate-100 pt-2">
            <div className="px-1 pb-1 text-xs font-medium uppercase tracking-wide text-slate-400">{tr("Not in the presentation")}</div>
            <ul className="space-y-1">
              {deck.others.map((f) => (
                <li key={f.id} className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-slate-50">
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => onGo(f)}>
                    <span className="block aspect-video w-16 shrink-0 overflow-hidden rounded border border-slate-200 bg-white opacity-70"><SlideThumb frame={f} elements={elements} dark={dark} /></span>
                    <span className="min-w-0 flex-1 truncate text-slate-600">{f.text || tr("Frame")}</span>
                  </button>
                  {canEdit && <button className="btn-outline px-2 py-0.5 text-xs" onClick={() => onInclude(f)}><Plus size={12} /> {tr("Add")}</button>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {canEdit && (
        <div className="relative flex gap-2 border-t border-slate-100 p-2">
          <button className="btn-outline flex-1 whitespace-nowrap px-2 py-1.5" aria-expanded={adding} onClick={() => setAdding((o) => !o)}><Plus size={15} /> {tr("Add slide")}</button>
          {ai && <button className="btn-outline flex-1 whitespace-nowrap px-2 py-1.5 text-violet-700" onClick={onAi} title={tr("Summarize the board, or what you selected, into a presentation")}><Sparkles size={15} /> {tr("Create with AI")}</button>}
          {adding && (
            <div className="card m-pop m-pop-up absolute bottom-full left-2 right-2 mb-1 max-h-[70vh] space-y-2 overflow-y-auto p-2 shadow-xl" role="dialog" aria-label={tr("Add slide")}>
              <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 text-xs" role="tablist" aria-label={tr("Slide style")}>
                {SLIDE_THEMES.map((t) => (
                  <button key={t.id} role="tab" aria-selected={theme === t.id} onClick={() => { setTheme(t.id); rememberTheme(t.id); }}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1 ${theme === t.id ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}>
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: t.accent }} />{tr(t.name)}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {SLIDE_LAYOUTS.map((l) => (
                  <button key={l.id} className="rounded-lg p-1 text-left hover:bg-slate-100" onClick={() => { setAdding(false); onAdd(l.id, theme, index >= 0 ? index : undefined); }}>
                    <span className="block aspect-video overflow-hidden rounded border border-slate-200 bg-white">
                      <BoardDrawing elements={layoutPicture(l.id, theme)} dark={dark} area={{ x: 0, y: 0, width: 1600, height: 900 }} className="h-full w-full" />
                    </span>
                    <span className="mt-1 block truncate text-xs text-slate-700">{tr(l.name)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
