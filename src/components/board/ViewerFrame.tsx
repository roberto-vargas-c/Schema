"use client";

import { useEffect, useRef } from "react";
import { Maximize2, Minimize2, X } from "lucide-react";
import { cssNum, worldToScreenStyle } from "./geometry";
import { tr } from "@/lib/i18n";

/** Where an item is on the board, for a viewer opened in place over it. */
export type FramePlace = { x: number; y: number; width: number; height: number; rotation?: number };

/**
 * The frame every viewer on the board opens in: 3D model files, Keystone's live models and embedded players. In place it
 * sits exactly over its item and follows the board as it moves; expanded it takes the screen. Switching between the two
 * keeps what is inside mounted, so a model isn't read again.
 *
 * It must be rendered inside the board's canvas (its `overlay`), which is what gives it the camera to follow.
 */
export function ViewerFrame({ title, subtitle, place, expanded, onExpanded, onClose, actions, dark, stay, children }: {
  title: string; subtitle?: string;
  /** The item it opens over; without one it is always expanded. */
  place?: FramePlace | null;
  expanded: boolean; onExpanded?: (expanded: boolean) => void; onClose: () => void;
  /** Buttons before expand and close. */
  actions?: React.ReactNode;
  dark?: boolean;
  /** Stays open through presses on the board (while the screenshot tool marks out an area around it). */
  stay?: boolean;
  children: React.ReactNode;
}) {
  const full = expanded || !place;
  const ref = useRef<HTMLDivElement>(null);
  // What happens inside stays inside: the board must not zoom, pan or pick items from wheel and touch meant for the viewer.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const stop = (e: Event) => e.stopPropagation();
    const wheel = (e: WheelEvent) => { e.stopPropagation(); if (e.ctrlKey) e.preventDefault(); };
    const types = ["pointerdown", "pointermove", "pointerup", "mousedown", "touchstart", "touchmove", "dblclick", "gesturestart", "gesturechange", "contextmenu"];
    types.forEach((t) => el.addEventListener(t, stop));
    el.addEventListener("wheel", wheel, { passive: false });
    return () => { types.forEach((t) => el.removeEventListener(t, stop)); el.removeEventListener("wheel", wheel); };
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (expanded && place && onExpanded) onExpanded(false); else onClose();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [expanded, place, onExpanded, onClose]);
  // In place, a press anywhere else on the board puts the item's picture back.
  useEffect(() => {
    if (full || stay) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (t instanceof HTMLCanvasElement && !ref.current?.contains(t)) onClose();
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [full, stay, onClose]);

  const btn = "flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 max-sm:h-9 max-sm:w-9";
  return (
    <div ref={ref} data-own-gestures data-viewer-frame={full ? "expanded" : "in-place"}
      className={full ? "fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 sm:p-6" : "absolute z-[7]"}
      style={full ? undefined : {
        ...worldToScreenStyle(place!.x, place!.y),
        width: `calc(${cssNum(place!.width)}px * var(--cam-s))`, height: `calc(${cssNum(place!.height)}px * var(--cam-s))`,
        transform: place!.rotation ? `rotate(${cssNum(place!.rotation)}deg)` : undefined, transformOrigin: "0 0",
      }}
      onClick={full ? (e) => { if (e.target === e.currentTarget) onClose(); } : undefined}>
      <div className={`flex min-h-0 flex-col overflow-hidden bg-white ${full
        ? "h-full w-full sm:max-h-[56rem] sm:max-w-7xl sm:rounded-xl sm:shadow-2xl"
        : "h-full w-full rounded-lg shadow-xl ring-2 ring-brand-500"}`}
        style={{ colorScheme: dark ? "dark" : "light" }}>
        <div className={`flex shrink-0 items-center gap-1 border-b border-slate-200 pl-3 pr-1.5 ${full ? "h-12 pt-[env(safe-area-inset-top)] max-sm:h-[calc(3rem+env(safe-area-inset-top))]" : "h-10"}`}>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-slate-800">{title}</div>
            {subtitle && full && <div className="truncate text-[11px] leading-tight text-slate-500">{subtitle}</div>}
          </div>
          {actions}
          {place && onExpanded && (
            <button className={btn} title={expanded ? tr("Back to the board") : tr("Full screen")} aria-label={expanded ? tr("Back to the board") : tr("Full screen")} onClick={() => onExpanded(!expanded)}>
              {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
          )}
          <button className={btn} title={tr("Close")} aria-label={tr("Close")} onClick={onClose}><X size={16} /></button>
        </div>
        <div className="relative min-h-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
