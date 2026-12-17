"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { slideContents } from "@/lib/board/slides";
import { SLIDE_THEMES, type SlideContent, type SlideLayoutId, type SlideThemeId } from "@/lib/board/slideLayouts";
import type { BoardElement } from "@/lib/board/types";
import { textItems } from "./AiPanel";
import { itemsToCopy } from "./clip";
import { rememberTheme, rememberedTheme } from "./SlidesPanel";
import { askAboutPdf, pdfReadNote, PdfAiStopped } from "./pdfAi";
import type { PdfAiInput } from "@/lib/board/pdfText";
import { tr, trn } from "@/lib/i18n";

export type DeckItem = { id: string; text: string; frame?: string };
type AiSlide = { layout: SlideLayoutId; title: string; subtitle: string; points: string[]; left: { heading: string; points: string[] }; right: { heading: string; points: string[] }; notes: string };
export type AiDeck = { title: string; slides: AiSlide[] };

const MAX_ITEMS = 300, MAX_CHARS = 60_000;

/**
 * The board's text for a presentation: what is selected (with everything inside selected frames), or else the whole board
 * without the slides made from layouts, each item with the name of the frame it sits in. Kept under the request limit.
 */
export function deckContext(selected: BoardElement[], all: BoardElement[]): { items: DeckItem[]; scope: "selection" | "board"; cut: boolean } {
  const fromSelection = selected.length ? itemsToCopy(selected.map((e) => e.id), all) : [];
  const scope = textItems(fromSelection).length ? "selection" : "board";
  const frames = all.filter((e) => e.type === "frame" && !e.privateOwner);
  const frameOf = new Map<string, string>();
  for (const f of frames) for (const e of slideContents(f, all)) if (!frameOf.has(e.id) && f.text) frameOf.set(e.id, f.text);
  let source = fromSelection;
  if (scope === "board") {
    // Slides made from layouts (by hand, from a template or by the AI before) are a presentation already, not material for one.
    const onSlides = new Set(frames.filter((f) => f.slide?.made).flatMap((f) => slideContents(f, all).map((e) => e.id)));
    source = all.filter((e) => !onSlides.has(e.id));
  }
  // Top to bottom, left to right, so the board reads in order.
  const place = new Map(source.map((e) => [e.id, e]));
  const list = textItems(source).sort((a, b) => { const p = place.get(a.id)!, q = place.get(b.id)!; return Math.abs(p.y - q.y) > 200 ? p.y - q.y : p.x - q.x; });
  const items: DeckItem[] = [];
  let n = 0;
  for (const i of list) {
    if (items.length >= MAX_ITEMS || n + i.text.length > MAX_CHARS) break;
    const text = i.text.slice(0, 4000);
    const frame = frameOf.get(i.id)?.slice(0, 200);
    items.push(frame ? { id: i.id, text, frame } : { id: i.id, text });
    n += text.length;
  }
  return { items, scope, cut: items.length < list.length };
}

/** The AI's slides as the layouts draw them. */
export function deckSlides(deck: AiDeck): SlideContent[] {
  return deck.slides.map((s) => ({
    layout: s.layout, title: s.title,
    ...(s.subtitle ? { subtitle: s.subtitle } : {}),
    ...(s.points.length ? { points: s.points } : {}),
    ...(s.left.heading || s.left.points.length ? { left: s.left } : {}),
    ...(s.right.heading || s.right.points.length ? { right: s.right } : {}),
    ...(s.notes ? { notes: s.notes } : {}),
  }));
}

const LENGTHS = [{ n: 5, name: "Short" }, { n: 8, name: "Medium" }, { n: 12, name: "Long" }] as const;

/** Asks for a presentation made from the board: what to use, what it is for, how long and in which style. */
export function AiDeckDialog({ boardId, q, selected, all, pdf, onDeck, onClose }: {
  boardId: string; q: string; selected: BoardElement[]; all: BoardElement[];
  /** The PDF that is selected, if one is: the slides are made from it rather than from the board's notes. */
  pdf?: { name: string; pages: number; load: (onProgress: (msg: string) => void, stopped: () => boolean) => Promise<PdfAiInput> };
  /** `note` says how much of a PDF was read, when not all of it was. */
  onDeck: (deck: AiDeck, theme: SlideThemeId, note?: string) => void; onClose: () => void;
}) {
  const [fromPdf, setFromPdf] = useState(!!pdf);
  const [progress, setProgress] = useState("");
  const closed = useRef(false);
  useEffect(() => { closed.current = false; return () => { closed.current = true; }; }, []);
  const [brief, setBrief] = useState("");
  const [slides, setSlides] = useState<number>(8);
  const [theme, setTheme] = useState<SlideThemeId>("schema");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setTheme(rememberedTheme()), []);
  const ctx = useMemo(() => deckContext(selected, all), [selected, all]);

  const create = async () => {
    setBusy(true); setError(null);
    try {
      if (pdf && fromPdf) {
        const input = await pdf.load(setProgress, () => closed.current);
        setProgress("");
        const deck = await askAboutPdf<AiDeck>(boardId, q, "pdf-deck", input, { slides, brief: brief.trim() });
        rememberTheme(theme);
        onDeck(deck, theme, pdfReadNote(input));
        return;
      }
      const res = await fetch(`/api/boards/${boardId}/ai${q}`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "deck", items: ctx.items, slides, brief: brief.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data.error && tr(data.error)) ?? tr("Something went wrong"));
      rememberTheme(theme);
      onDeck(data as AiDeck, theme);
    } catch (e) {
      if (e instanceof PdfAiStopped) return;
      setError(e instanceof Error ? e.message : tr("Something went wrong"));
      setProgress("");
      setBusy(false);
    }
  };
  const usePdf = !!pdf && fromPdf;

  return (
    <div className="m-scrim fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={busy ? undefined : onClose}>
      <div role="dialog" aria-modal="true" aria-label={tr("Create a presentation with AI")} className="card w-full max-w-md space-y-4 p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-2">
          <h2 className="flex flex-1 items-center gap-2 text-lg font-semibold"><Sparkles size={18} className="text-violet-600" /> {tr("Create a presentation with AI")}</h2>
          <button className="btn-ghost p-1" onClick={onClose} disabled={busy} aria-label={tr("Close")}><X size={16} /></button>
        </div>
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
          {usePdf ? (pdf!.pages > 1
            ? tr("Claude reads the PDF “{name}” ({pages} pages) and turns it into slides.", { name: pdf!.name, pages: pdf!.pages })
            : tr("Claude reads the PDF “{name}” and turns it into slides.", { name: pdf!.name }))
            : ctx.items.length === 0 ? tr("There is no text to make a presentation from. Add notes or text to the board first.")
            : ctx.scope === "selection" ? trn(ctx.items.length, "Claude reads the {n} item with text you selected and turns it into slides.", "Claude reads the {n} items with text you selected and turns them into slides.")
              : trn(ctx.items.length, "Claude reads the {n} item with text on the board and turns it into slides. Select frames or items first to use only those.", "Claude reads the {n} items with text on the board and turns them into slides. Select frames or items first to use only those.")}
          {!usePdf && ctx.cut && " " + tr("That is as much as fits in one request; the rest is left out.")}
          {pdf && (
            <button className="ml-1 text-brand-700 underline underline-offset-2 disabled:opacity-50" disabled={busy} onClick={() => setFromPdf(!fromPdf)}>
              {fromPdf ? tr("Use the board's notes instead") : tr("Use the selected PDF instead")}
            </button>
          )}
        </p>
        <label className="block">
          <span className="label">{tr("What is it for? (optional)")}</span>
          <textarea className="input min-h-16 resize-y" maxLength={1000} value={brief} onChange={(e) => setBrief(e.target.value)} disabled={busy}
            placeholder={tr("e.g. A 10-minute update for the client, focused on decisions and next steps")} />
        </label>
        <div className="grid gap-3 sm:grid-cols-[2fr_3fr]">
          <div>
            <span className="label">{tr("Length")}</span>
            <div className="flex gap-0.5 rounded-lg bg-slate-100 p-0.5 text-sm">
              {LENGTHS.map((l) => (
                <button key={l.n} disabled={busy} aria-pressed={slides === l.n} title={trn(l.n, "About {n} slide", "About {n} slides")} onClick={() => setSlides(l.n)}
                  className={`flex-1 rounded-md py-1 ${slides === l.n ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}>{tr(l.name)}</button>
              ))}
            </div>
          </div>
          <div>
            <span className="label">{tr("Slide style")}</span>
            <div className="flex gap-0.5 rounded-lg bg-slate-100 p-0.5 text-sm">
              {SLIDE_THEMES.map((t) => (
                <button key={t.id} disabled={busy} aria-pressed={theme === t.id} onClick={() => setTheme(t.id)}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1 ${theme === t.id ? "bg-white font-medium shadow-sm" : "text-slate-600"}`}>
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: t.accent }} />{tr(t.name)}
                </button>
              ))}
            </div>
          </div>
        </div>
        {busy && progress && <p className="text-sm text-slate-500" aria-live="polite">{progress}</p>}
        {error && <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        <div className="flex items-center gap-3">
          <p className="flex-1 text-xs text-slate-400">{tr("The text is sent to Anthropic's Claude. The slides are added to the board as ordinary frames, and Undo removes them.")}</p>
          <button className="btn-primary shrink-0" disabled={busy || (!usePdf && !ctx.items.length)} onClick={create}><Sparkles size={15} /> {busy ? (progress ? tr("Reading the PDF…") : tr("Writing the slides…")) : tr("Create slides")}</button>
        </div>
      </div>
    </div>
  );
}
