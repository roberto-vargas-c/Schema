"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ChevronDown, ChevronUp, X, type LucideIcon } from "lucide-react";
import { makeElement, type BoardElement } from "@/lib/board/types";
import type { BoardScale, Unit } from "@/lib/board/arch";
import { tr } from "@/lib/i18n";

/** What a plug-in panel gets from the board. */
export type PluginContext = {
  elements: BoardElement[];
  selected: BoardElement[];
  api: {
    add: (els: BoardElement[]) => void;
    updateMany: (p: { id: string; patch: Partial<BoardElement> }[]) => void;
    remove: (ids: string[]) => void;
  };
  center: () => { x: number; y: number };
  select: (ids: string[]) => void;
  /** Moves the view to show these elements. */
  focus: (els: BoardElement[]) => void;
  /** Moves the view only as far as needed to have these elements on screen (zooming out if they don't fit, never in). */
  reveal: (els: BoardElement[]) => void;
  /**
   * Shows els as a ghost under the pointer until a click puts them down (Esc cancels): the first one centered on the
   * pointer, the rest where they sit relative to it. They are sized to the zoom like other new items unless keepSize.
   */
  place: (els: BoardElement[], opts?: { keepSize?: boolean; onPlaced?: (placed: BoardElement[]) => void }) => void;
  toast: (msg: string) => void;
  upload: (blob: Blob, name: string) => Promise<string>;
  /** Downloads a picture by its link (a pasted <img> source); null when that fails or it isn't a picture. */
  fetchImage: (src: string) => Promise<File | null>;
  boardScale: BoardScale;
  unit: Unit;
  user: { id: string; name: string } | null;
  boardTitle: string;
  boardId: string;
  /** A picture of a part of the board, as the board shows it; null when nothing could be drawn. */
  exportImage: (rect: { x: number; y: number; width: number; height: number }, pixelsPerUnit: number, type?: "image/png" | "image/jpeg") => Promise<Blob | null>;
};

/** True below Tailwind's `sm` breakpoint, where the board switches to its phone layout. */
export function usePhone() {
  const [phone, setPhone] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 639.98px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639.98px)");
    const upd = () => setPhone(mq.matches);
    upd();
    mq.addEventListener("change", upd);
    return () => mq.removeEventListener("change", upd);
  }, []);
  return phone;
}

type SheetSize = "peek" | "half" | "full";
const SHEET_SIZES: SheetSize[] = ["peek", "half", "full"];

/**
 * The shell every plug-in panel shares. On a computer it is a card on the right. On a phone it is a sheet along the bottom
 * that starts at under half the screen, so the board stays in view: drag or tap its handle to make it taller, or drag it
 * down to leave only its title bar.
 */
export function PluginPanel({ icon: Icon, title, onClose, children }: { icon: LucideIcon; title: string; onClose: () => void; children: ReactNode }) {
  const phone = usePhone();
  const [size, setSize] = useState<SheetSize>("half");
  const drag = useRef<{ y: number; id: number } | null>(null);
  const step = (by: number) => setSize((s) => SHEET_SIZES[Math.max(0, Math.min(2, SHEET_SIZES.indexOf(s) + by))]);
  const onDown = (e: ReactPointerEvent) => {
    if (!phone || (e.target as HTMLElement).closest("button:not([data-sheet-handle])")) return;
    drag.current = { y: e.clientY, id: e.pointerId };
  };
  const onUp = (e: ReactPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId) return;
    const dy = e.clientY - d.y;
    if (Math.abs(dy) < 8) setSize((s) => (s === "half" ? "full" : "half")); // a tap
    else step(dy < 0 ? 1 : -1);
  };
  const sheetHeight = size === "peek" ? "max-sm:max-h-none" : size === "half" ? "max-sm:max-h-[45%]" : "max-sm:max-h-[calc(100%-4.5rem)]";
  const sizeLabel = size === "full" ? tr("Make the panel smaller") : tr("Make the panel taller");
  return (
    <aside data-plugin-sheet={phone ? size : undefined}
      className={`plugin-sheet m-panel absolute right-3 top-16 z-20 flex max-h-[calc(100%-5rem)] w-80 max-w-[calc(100vw-24px)] flex-col rounded-xl border border-slate-200 bg-white shadow-xl
        max-sm:inset-x-2 max-sm:bottom-[max(0.5rem,env(safe-area-inset-bottom))] max-sm:top-auto max-sm:w-auto max-sm:max-w-none max-sm:rounded-2xl ${sheetHeight}`}>
      <div className="flex touch-none items-center justify-between border-b border-slate-100 p-3 max-sm:relative max-sm:select-none max-sm:px-3 max-sm:pb-1.5 max-sm:pt-3"
        onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; }}>
        {phone && (
          <button data-sheet-handle aria-label={sizeLabel} title={sizeLabel}
            className="absolute left-1/2 top-0 flex h-3 w-16 -translate-x-1/2 items-end justify-center">
            <span className="block h-1 w-9 rounded-full bg-slate-300" />
          </button>
        )}
        <h2 className="flex min-w-0 items-center gap-2 font-semibold max-sm:text-sm"><Icon size={16} className="shrink-0 text-rose-700" /> <span className="truncate">{title}</span></h2>
        <div className="flex shrink-0 items-center">
          {phone && (
            <button className="btn-ghost p-1" title={size === "peek" ? tr("Show the panel") : tr("Hide the panel to see the board")}
              onClick={() => setSize(size === "peek" ? "half" : "peek")}>
              {size === "peek" ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
          )}
          <button className="btn-ghost p-1" title={tr("Close")} onClick={onClose}><X size={16} /></button>
        </div>
      </div>
      <div className={`space-y-4 overflow-y-auto overscroll-contain p-3 text-sm max-sm:space-y-3 max-sm:px-3 max-sm:pb-3 max-sm:pt-2 max-sm:text-[13px] ${size === "peek" ? "max-sm:hidden" : ""}`}>
        {children}
      </div>
    </aside>
  );
}

/**
 * A titled part of a plug-in panel. On a phone the secondary ones (divided) start folded to their title, so the panel stays
 * short; a tap opens them.
 */
export function Section({ title, hint, children, divided, unfolded }: {
  title: string; hint?: ReactNode; children?: ReactNode; divided?: boolean;
  /** A divided section that starts open on a phone too. */
  unfolded?: boolean;
}) {
  const phone = usePhone();
  const [open, setOpen] = useState(!divided || !!unfolded);
  const folded = phone && !open;
  return (
    <section className={`space-y-2 ${divided ? "border-t border-slate-100 pt-3" : ""}`}>
      {phone && divided
        ? <h3><button className="flex w-full items-center justify-between font-medium" aria-expanded={open} onClick={() => setOpen(!open)}>
          {title}<ChevronDown size={15} className={`text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
        </button></h3>
        : <h3 className="font-medium">{title}</h3>}
      {!folded && hint && <p className="text-xs text-slate-500 max-sm:text-[11.5px] max-sm:leading-snug">{hint}</p>}
      {!folded && children}
    </section>
  );
}

/** Small print at the foot of a panel, such as where its data comes from; folded behind a link on a phone. */
export function PanelNote({ label = tr("About the data"), children }: { label?: string; children: ReactNode }) {
  const phone = usePhone();
  const cls = "border-t border-slate-100 pt-3 text-[11px] leading-snug text-slate-400";
  if (!phone) return <p className={cls}>{children}</p>;
  return (
    <details className={cls}>
      <summary className="cursor-pointer select-none">{label}</summary>
      <p className="mt-1">{children}</p>
    </details>
  );
}

/** Bounding box of some elements; null for none. */
export function boxOf(els: BoardElement[]) {
  if (!els.length) return null;
  const x0 = Math.min(...els.map((e) => e.x)), y0 = Math.min(...els.map((e) => e.y));
  const x1 = Math.max(...els.map((e) => e.x + e.width)), y1 = Math.max(...els.map((e) => e.y + e.height));
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export const today = () => new Date().toISOString().slice(0, 10);

/**
 * Writes a plug-in's table (room schedule, finishes, decision log): updates the one on the board, else adds it below `near`
 * (or in the middle of the view). Returns the table's id.
 */
export function upsertTable(ctx: PluginContext, kind: "rooms" | "finishes" | "decisions", cells: string[][], width: number,
  near?: { x: number; y: number; width: number; height: number } | null, scale = 1): string {
  const existing0 = ctx.elements.find((e) => e.type === "table" && e.meta?.table === kind);
  // an existing table keeps the size it was given (or that someone resized it to)
  if (existing0) scale = existing0.width / width;
  width *= scale;
  const height = 34 * scale * cells.length;
  const existing = existing0;
  if (existing) {
    ctx.api.updateMany([{ id: existing.id, patch: { cells, height, header: true } as Partial<BoardElement> }]);
    return existing.id;
  }
  const c = ctx.center();
  const x = near ? near.x : c.x - width / 2, y = near ? near.y + near.height + 60 * scale : c.y - height / 2;
  const t = makeElement("table", x, y, { width, height, cells, header: true, fontSize: Math.round(14 * scale), meta: { table: kind } } as Partial<BoardElement>);
  ctx.api.add([t]);
  return t.id;
}
