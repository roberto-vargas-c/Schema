"use client";

import { useRef } from "react";
import type { VideoElement } from "@/lib/board/types";
import { tr } from "@/lib/i18n";

export type Trim = NonNullable<VideoElement["trim"]>;
/** Shortest part of a video that can be kept, in seconds. */
export const MIN_TRIM = 0.5;

/** Where the shown part of a video starts and ends, in seconds; the whole video when it isn't trimmed. */
export function trimRange(el: Pick<VideoElement, "trim">, duration: number): { start: number; end: number } {
  const d = Number.isFinite(duration) && duration > 0 ? duration : Infinity;
  const start = Math.min(Math.max(0, el.trim?.start ?? 0), d);
  const end = Math.max(start, Math.min(el.trim?.end ?? d, d));
  return { start, end };
}

/** 0:07.4 */
export function formatTenths(t: number) {
  const s = Math.max(0, t);
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
}

/** A timeline with a start and an end handle around the kept part and a playhead to look at any frame.
 *  Moving a handle shows its frame, so the cut can be placed by eye. */
export function TrimBar({ duration, start, end, time, onChange, onSeek }: {
  duration: number; start: number; end: number; time: number;
  onChange: (start: number, end: number) => void; onSeek: (t: number) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<"start" | "end" | "head" | null>(null);
  const at = (clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    if (!r || !r.width) return 0;
    return Math.min(duration, Math.max(0, ((clientX - r.left) / r.width) * duration));
  };
  const move = (clientX: number) => {
    const t = at(clientX);
    if (drag.current === "start") { const s = Math.min(t, end - MIN_TRIM); onChange(Math.max(0, s), end); onSeek(Math.max(0, s)); }
    else if (drag.current === "end") { const e = Math.max(t, start + MIN_TRIM); onChange(start, Math.min(duration, e)); onSeek(Math.min(duration, e)); }
    else if (drag.current === "head") onSeek(Math.min(end, Math.max(start, t)));
  };
  const down = (which: "start" | "end" | "head") => (e: React.PointerEvent) => {
    e.stopPropagation();
    track.current?.setPointerCapture(e.pointerId);
    drag.current = which;
    if (which === "head") move(e.clientX);
  };
  const pct = (t: number) => `${(t / duration) * 100}%`;
  const handle = "absolute top-1/2 z-10 h-9 w-4 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded-md border-2 border-brand-600 bg-white shadow pointer-coarse:w-6";

  return (
    <div className="space-y-1">
      <div ref={track} className="relative mx-3 h-9 touch-none select-none" onPointerDown={down("head")}
        onPointerMove={(e) => drag.current && move(e.clientX)} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
        <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-slate-200" />
        <div className="absolute top-1/2 h-2 -translate-y-1/2 bg-brand-500" style={{ left: pct(start), width: pct(end - start) }} />
        <div className="pointer-events-none absolute top-0 h-full w-0.5 -translate-x-1/2 bg-slate-800" style={{ left: pct(time) }} />
        <div role="slider" aria-label={tr("Start")} aria-valuemin={0} aria-valuemax={duration} aria-valuenow={start} title={tr("Drag to set where the video starts")}
          className={handle} style={{ left: pct(start) }} onPointerDown={down("start")} />
        <div role="slider" aria-label={tr("End")} aria-valuemin={0} aria-valuemax={duration} aria-valuenow={end} title={tr("Drag to set where the video ends")}
          className={handle} style={{ left: pct(end) }} onPointerDown={down("end")} />
      </div>
      <div className="flex justify-between text-xs tabular-nums text-slate-500">
        <span>{tr("Start {v0}", { v0: formatTenths(start) })}</span>
        <span>{tr("{v0} kept", { v0: formatTenths(end - start) })}</span>
        <span>{tr("End {v0}", { v0: formatTenths(end) })}</span>
      </div>
    </div>
  );
}
