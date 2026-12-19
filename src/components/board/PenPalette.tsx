"use client";

import { useState } from "react";
import { Brush, Eraser, Highlighter, PenLine, PenTool, Pencil, type LucideIcon } from "lucide-react";
import { ColorWheel } from "./ColorWheel";
import { PEN_TIPS, TIP_BY_ID, tipColor, type PenTip } from "@/lib/board/penTips";
import { SMOOTHING_LEVELS, type Smoothing } from "@/lib/board/smoothing";
import { darkInk } from "@/lib/board/darkMode";
import { useDarkMode } from "@/components/ThemeToggle";
import { tr } from "@/lib/i18n";

const SWATCHES = ["#111827", "#ffffff", "#0f8573", "#2563eb", "#7c3aed", "#db2777", "#dc2626", "#ea580c", "#ca8a04", "#16a34a"];
const TIP_ICONS: Record<PenTip, LucideIcon> = { pen: PenLine, pencil: Pencil, fineliner: PenTool, marker: Brush, highlighter: Highlighter };

/** Where the pen menu sits: below the header on phones, beside the left toolbar on wider screens. */
const PLACE = "m-pop absolute left-3 top-[4.25rem] z-10 sm:left-16 sm:top-1/2 sm:ml-2 sm:-translate-y-1/2 sm:[--m-x:-6px] sm:[--m-y:0px] sm:[--m-origin:left]";

/**
 * Side palette for the pen and highlighter: tips, the eraser, colors, a color wheel with eyedropper,
 * stroke widths, smoothing and stylus pressure. `tip` is "eraser" while the eraser is on (it has no colors, widths or smoothing).
 */
export function PenPalette({ tip, setTip, color, setColor, width, setWidth, smoothing = "off", setSmoothing, pressure = true, setPressure, eraserMode = "precise", setEraserMode, boardColors = [] }: {
  tip: PenTip | "eraser"; setTip: (t: PenTip | "eraser") => void;
  color: string; setColor: (c: string) => void; width: number; setWidth: (w: number) => void;
  smoothing?: Smoothing; setSmoothing?: (s: Smoothing) => void;
  pressure?: boolean; setPressure?: (on: boolean) => void;
  eraserMode?: EraserMode; setEraserMode?: (m: EraserMode) => void;
  /** The board's swatch colors and colors picked lately (see boardColors.ts). */
  boardColors?: string[];
}) {
  const [wheel, setWheel] = useState(false);
  const erasing = tip === "eraser";
  const def = TIP_BY_ID[erasing ? "pen" : tip];
  const extra = boardColors.filter((c) => !SWATCHES.includes(c.toLowerCase())).slice(0, 6);
  const custom = !SWATCHES.includes(color.toLowerCase()) && !extra.includes(color.toLowerCase());
  // Scale the width dots so each tip's range fills the column.
  const k = Math.min(4, 22 / Math.max(...def.widths));
  // The ink as the board will show it (dark mode lifts dark ink so it reads on the dark board).
  const dark = useDarkMode();
  const ink = dark ? darkInk(tipColor(def.id, color)) : tipColor(def.id, color);
  return (
    <div className={`${PLACE} flex gap-2`} onPointerDown={(e) => e.stopPropagation()}>
      <div className="flex flex-col gap-1 self-start rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg sm:self-center">
        {PEN_TIPS.map((t) => {
          const Icon = TIP_ICONS[t.id];
          return (
            <button key={t.id} title={t.label} aria-label={t.label} aria-pressed={tip === t.id} onClick={() => setTip(t.id)}
              className={`flex h-9 w-9 items-center justify-center rounded-lg ${tip === t.id ? "bg-brand-600 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
              <Icon size={18} />
            </button>
          );
        })}
        <div className="mx-1 my-0.5 h-px bg-slate-100" />
        <button title={eraserMode === "precise" ? tr("Eraser (E): wipe away the ink under the eraser") : tr("Eraser (E): wipe over strokes to remove them")} aria-label={tr("Eraser")} aria-pressed={erasing} onClick={() => setTip("eraser")}
          className={`flex h-9 w-9 items-center justify-center rounded-lg ${erasing ? "bg-brand-600 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
          <Eraser size={18} />
        </button>
        {setSmoothing && !erasing && <>
          <div className="mx-1 my-0.5 h-px bg-slate-100" />
          <div className="text-center text-[10px] font-medium leading-none text-slate-500">{tr("Smooth")}</div>
          <div className="flex flex-col gap-0.5" role="radiogroup" aria-label={tr("Smoothing")}>
            {SMOOTHING_LEVELS.map((l) => (
              <button key={l.id} role="radio" aria-checked={smoothing === l.id} aria-label={tr("Smoothing: {label}", { label: l.label })}
                title={l.id === "off" ? tr("Smoothing off: the line follows your hand exactly") : tr("Smoothing: {label}. Softens the curves you draw", { label: l.label })}
                onClick={() => setSmoothing(l.id)}
                className={`flex h-7 w-9 items-center justify-center rounded-md ${smoothing === l.id ? "bg-brand-50 text-brand-700 ring-1 ring-brand-500" : "text-slate-600 hover:bg-slate-100"}`}>
                <svg width="20" height="13" viewBox="0 0 18 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d={SMOOTH_ICON[l.id]} />
                </svg>
              </button>
            ))}
          </div>
        </>}
        {setPressure && !erasing && def.pressure && <>
          <div className="mx-1 my-0.5 h-px bg-slate-100" />
          <button role="switch" aria-checked={pressure} aria-label={tr("Pen pressure")}
            title={pressure ? tr("Pressure on: with a stylus, pressing harder draws a thicker line") : tr("Pressure off: the line keeps an even width")}
            onClick={() => setPressure(!pressure)}
            className={`flex h-9 w-9 flex-col items-center justify-center gap-0.5 rounded-md ${pressure ? "bg-brand-50 text-brand-700 ring-1 ring-brand-500" : "text-slate-500 hover:bg-slate-100"}`}>
            <svg width="20" height="10" viewBox="0 0 20 10" fill="currentColor" aria-hidden>
              {pressure
                ? <path d="M1 6.5 C5 6.3 8 2.5 12 2.6 C15.5 2.7 17.5 4.6 19 5.2 C17.5 5.8 15.5 7.6 12 7.6 C8 7.5 5 6.9 1 6.5 Z" />
                : <rect x="1" y="4" width="18" height="2.2" rx="1.1" />}
            </svg>
            <span className="text-[8px] font-medium leading-none tracking-tight">{tr("Pressure")}</span>
          </button>
        </>}
      </div>
      {erasing && setEraserMode && (
        <div className="flex flex-col gap-1 self-start rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg sm:self-center"
          role="radiogroup" aria-label={tr("Eraser")}>
          {ERASER_MODES.map((m) => (
            <button key={m.id} role="radio" aria-checked={eraserMode === m.id} title={tr(m.title)} onClick={() => setEraserMode(m.id)}
              className={`rounded-lg px-2.5 py-1.5 text-left text-xs font-medium ${eraserMode === m.id ? "bg-brand-50 text-brand-700 ring-1 ring-brand-500" : "text-slate-700 hover:bg-slate-100"}`}>
              {tr(m.label)}
            </button>
          ))}
        </div>
      )}
      {!erasing && <div className="flex flex-col gap-1.5 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
        <div className="grid grid-cols-2 gap-1.5">
          {SWATCHES.map((c) => (
            <button key={c} title={c} onClick={() => setColor(c)}
              className={`h-6 w-6 rounded-full border border-slate-200 ${color.toLowerCase() === c ? "ring-2 ring-brand-500 ring-offset-1" : ""}`} style={{ background: c }} />
          ))}
          {extra.length > 0 && <div className="col-span-2 my-0.5 h-px bg-slate-100" title={tr("Board colors")} />}
          {extra.map((c) => (
            <button key={c} title={tr("Board color {v0}", { v0: c.toUpperCase() })} onClick={() => setColor(c)}
              className={`h-6 w-6 rounded-md border border-slate-200 ${color.toLowerCase() === c ? "ring-2 ring-brand-500 ring-offset-1" : ""}`} style={{ background: c }} />
          ))}
          <button title={tr("More colors")} onClick={() => setWheel((w) => !w)}
            className={`col-span-2 mx-auto h-6 w-6 rounded-full ${custom || wheel ? "ring-2 ring-brand-500 ring-offset-1" : ""}`}
            style={{ background: custom ? color : "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }} />
        </div>
        <div className="my-0.5 h-px bg-slate-100" />
        {def.widths.map((w) => {
          const d = Math.min(22, Math.max(2, w * k));
          return (
            <button key={w} title={tr("{w} px", { w })} onClick={() => setWidth(w)}
              className={`flex h-7 w-full items-center justify-center rounded-md ${width === w ? "bg-brand-50 ring-1 ring-brand-500" : "hover:bg-slate-100"}`}>
              <span className="block rounded-full" style={{
                width: d, height: d, background: ink === "#ffffff" && !dark ? "#cbd5e1" : ink, opacity: Math.max(0.5, def.opacity),
              }} />
            </button>
          );
        })}
      </div>}
      {wheel && !erasing && (
        <div className="card self-center p-3">
          <ColorWheel value={color} onChange={setColor} />
        </div>
      )}
    </div>
  );
}

export type EraserMode = "precise" | "stroke";
const ERASER_MODES: { id: EraserMode; label: string; title: string }[] = [
  { id: "precise", label: "Precise", title: "Wipe away only the ink under the eraser" },
  { id: "stroke", label: "Whole strokes", title: "Remove every stroke the eraser touches" },
];

/** A wave that gets less shaky from "off" to "high". */
const SMOOTH_ICON: Record<Smoothing, string> = {
  off: "M1 7 L3 3 L4 6 L6 2 L7 9 L9 5 L10 10 L12 6 L13 11 L15 4 L17 8",
  low: "M1 7 Q2.5 2 4 5 T7 6 Q8.5 11 10 8 T13 8 Q14.5 3 17 6",
  medium: "M1 8 Q3 1 6 5 Q8 9 10 8 Q13 6 14 4 Q15.5 2 17 5",
  high: "M1 9 C4 0 8 0 9 6 S14 12 17 3",
};

/**
 * The pen menu folded away (it closes when a stroke starts so it doesn't cover the drawing):
 * one button showing the current tip and color that opens it again.
 */
export function PenMenuButton({ tip, color, onOpen }: { tip: PenTip | "eraser"; color: string; onOpen: () => void }) {
  const Icon = tip === "eraser" ? Eraser : TIP_ICONS[tip];
  const dark = useDarkMode();
  const ink = tip === "eraser" ? null : dark ? darkInk(tipColor(tip, color)) : tipColor(tip, color);
  return (
    <div className={PLACE} onPointerDown={(e) => e.stopPropagation()}>
      <button title={tr("Pen options")} aria-label={tr("Pen options")} onClick={onOpen}
        className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-lg hover:bg-slate-100">
        <Icon size={18} />
        {ink && <span className="absolute bottom-1.5 right-1.5 h-2.5 w-2.5 rounded-full border border-white" style={{ background: ink }} />}
      </button>
    </div>
  );
}
