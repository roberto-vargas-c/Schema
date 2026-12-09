"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Pipette } from "lucide-react";
import { hexOf, hexText, type RGB } from "@/lib/board/palette";
import { tr } from "@/lib/i18n";

/** Pixels across the loupe, and how big each is drawn. */
const GRID = 11, CELL = 10;

/**
 * The board as drawn on screen around a point: GRID × GRID pixels on a canvas, its middle pixel the one under the point.
 * Reads the board's own canvases (pictures included) over its background color, so it picks what people see. Null when the
 * point isn't on the board or the browser won't let it be read.
 */
export function sampleBoard(clientX: number, clientY: number): { grid: HTMLCanvasElement; rgb: RGB } | null {
  const board = document.querySelector<HTMLElement>("[data-board-canvas]");
  if (!board) return null;
  const box = board.getBoundingClientRect();
  if (clientX < box.left || clientY < box.top || clientX >= box.right || clientY >= box.bottom) return null;
  const grid = document.createElement("canvas");
  grid.width = grid.height = GRID;
  const g = grid.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  g.imageSmoothingEnabled = false;
  g.fillStyle = getComputedStyle(board).backgroundColor || "#f8fafc";
  g.fillRect(0, 0, GRID, GRID);
  const half = (GRID - 1) / 2;
  for (const c of board.querySelectorAll("canvas")) {
    const r = c.getBoundingClientRect();
    if (!r.width || !r.height || !c.width || getComputedStyle(c).display === "none" || getComputedStyle(c).visibility === "hidden") continue;
    const kx = c.width / r.width, ky = c.height / r.height;
    // one screen pixel of the board is kx device pixels of this canvas
    const sx = (clientX - r.left - half) * kx, sy = (clientY - r.top - half) * ky;
    try { g.drawImage(c, sx, sy, GRID * kx, GRID * ky, 0, 0, GRID, GRID); } catch { /* a canvas that can't be drawn */ }
  }
  try {
    const d = g.getImageData(half, half, 1, 1).data;
    return { grid, rgb: [d[0], d[1], d[2]] };
  } catch { return null; } // a picture from a site that doesn't allow reading it back
}

/**
 * Eyedropper mode: the board stops panning and selecting, and a loupe shows the pixels under the pointer (above the finger on
 * a touch screen, so it isn't hidden). A click or a tap, or lifting the finger after dragging the loupe, picks the color under
 * its crosshair. It stays on for the next pick until Done or Esc.
 */
export function EyedropperLayer({ onPick, onDone }: { onPick: (hex: string) => void; onDone: () => void }) {
  const loupe = useRef<HTMLCanvasElement>(null);
  const [at, setAt] = useState<{ x: number; y: number; touch: boolean; hex: string } | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const onBoard = (e: Event) => !!(e.target as Element | null)?.closest?.("[data-board-canvas]");
    let down: number | null = null;
    const show = (x: number, y: number, touch: boolean) => {
      const s = sampleBoard(x, y);
      if (!s) { setAt(null); return null; }
      const c = loupe.current?.getContext("2d");
      if (c) {
        c.imageSmoothingEnabled = false;
        c.clearRect(0, 0, GRID * CELL, GRID * CELL);
        c.drawImage(s.grid, 0, 0, GRID * CELL, GRID * CELL);
        // the pixel that will be picked
        const m = ((GRID - 1) / 2) * CELL;
        c.lineWidth = 2; c.strokeStyle = "#ffffff"; c.strokeRect(m - 1, m - 1, CELL + 2, CELL + 2);
        c.lineWidth = 1; c.strokeStyle = "#0f172a"; c.strokeRect(m - 2.5, m - 2.5, CELL + 5, CELL + 5);
      }
      const hex = hexOf(s.rgb);
      setAt({ x, y, touch, hex });
      return hex;
    };
    const stop = (e: Event) => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); };
    const onDown = (e: PointerEvent) => {
      if (!onBoard(e) || (down !== null && e.pointerId !== down)) { if (onBoard(e)) stop(e); return; }
      stop(e);
      down = e.pointerId;
      show(e.clientX, e.clientY, e.pointerType !== "mouse");
    };
    const onMove = (e: PointerEvent) => {
      if (down === null) {
        if (e.pointerType === "mouse") { if (onBoard(e)) show(e.clientX, e.clientY, false); else setAt(null); }
        return;
      }
      if (e.pointerId !== down) return;
      stop(e);
      show(e.clientX, e.clientY, e.pointerType !== "mouse");
    };
    const onUp = (e: PointerEvent) => {
      if (down === null || e.pointerId !== down) { if (onBoard(e)) stop(e); return; }
      stop(e);
      down = null;
      const hex = show(e.clientX, e.clientY, e.pointerType !== "mouse");
      if (hex) pick.current(hex);
      if (e.pointerType !== "mouse") setAt(null);
    };
    const onCancel = () => { down = null; setAt(null); };
    // The board also listens to mouse and touch events; none of them may reach it while picking.
    const block = (e: Event) => { if (onBoard(e)) stop(e); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); done.current(); } };
    const opts = { capture: true, passive: false } as const;
    window.addEventListener("pointerdown", onDown, opts);
    window.addEventListener("pointermove", onMove, opts);
    window.addEventListener("pointerup", onUp, opts);
    window.addEventListener("pointercancel", onCancel, opts);
    const blocked = ["mousedown", "mouseup", "click", "dblclick", "touchstart", "touchmove", "touchend", "contextmenu"] as const;
    for (const t of blocked) window.addEventListener(t, block, opts);
    window.addEventListener("keydown", onKey, true);
    const board = document.querySelector<HTMLElement>("[data-board-canvas]");
    const cursor = board?.style.cursor ?? "";
    if (board) board.style.cursor = "crosshair";
    return () => {
      window.removeEventListener("pointerdown", onDown, opts);
      window.removeEventListener("pointermove", onMove, opts);
      window.removeEventListener("pointerup", onUp, opts);
      window.removeEventListener("pointercancel", onCancel, opts);
      for (const t of blocked) window.removeEventListener(t, block, opts);
      window.removeEventListener("keydown", onKey, true);
      if (board) board.style.cursor = cursor;
    };
  }, []);

  // Above and to the right of a mouse pointer; well above a finger.
  const size = GRID * CELL;
  const pos = at ? (at.touch ? { left: at.x - size / 2, top: at.y - size - 90 } : { left: at.x + 18, top: at.y - size - 18 }) : null;
  return createPortal(
    <>
      <div className="pointer-events-none fixed left-1/2 top-3 z-[60] flex -translate-x-1/2 items-center gap-2 rounded-full bg-slate-900/90 py-1.5 pl-3 pr-1.5 text-sm text-white shadow-lg max-sm:top-[max(0.75rem,env(safe-area-inset-top))]">
        <Pipette size={15} aria-hidden />
        <span className="max-sm:hidden">{tr("Click anywhere on the board to pick its color")}</span>
        <span className="whitespace-nowrap sm:hidden">{tr("Drag to pick a color")}</span>
        <button className="pointer-events-auto rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-900 hover:bg-slate-100"
          onClick={() => done.current()}>{tr("Done")}</button>
      </div>
      <div className="pointer-events-none fixed z-[60]" style={{ ...(pos ?? { left: -9999, top: -9999 }), width: size }} aria-hidden={!at}>
        {at?.touch && (
          <div className="mb-1 text-center">
            <span className="rounded bg-slate-900/90 px-1.5 py-0.5 font-mono text-[11px] text-white">{hexText(at.hex)}</span>
          </div>
        )}
        <canvas ref={loupe} width={size} height={size}
          className="block rounded-full border-4 shadow-xl ring-1 ring-black/20" style={{ borderColor: at?.hex ?? "#fff", imageRendering: "pixelated" }} />
        {at && !at.touch && (
          <div className="mt-1 text-center">
            <span className="rounded bg-slate-900/90 px-1.5 py-0.5 font-mono text-[11px] text-white">{hexText(at.hex)}</span>
          </div>
        )}
      </div>
    </>,
    document.body,
  );
}
