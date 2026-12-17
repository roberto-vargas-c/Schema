"use client";

import { useCallback, useEffect, useState } from "react";
import type { WheelMode } from "./Canvas";
import type { Smoothing } from "@/lib/board/smoothing";
import type { PerfMode } from "@/lib/board/performance";

export type GridStyle = "dots" | "lines" | "none";
/** How other people's cursors are drawn: the arrow, or a soft dot that glides and fades. */
export type CursorStyle = "classic" | "soothing";

/** Board view settings. Each person's choices are kept in their browser and apply to every board. */
export type BoardPrefs = {
  grid: GridStyle;
  showCursors: boolean;
  cursorStyle: CursorStyle;
  showComments: boolean;
  showDimensions: boolean;
  showUndoRedo: boolean;
  showConnectors: boolean;
  showAuthors: boolean;
  wheelMode: WheelMode;
  reduceMotion: boolean;
  /** A fast drag pan glides on after it is let go and slows down to a stop. */
  panGlide: boolean;
  /** Make new pictures and PDF pages lighter as the board fills up. */
  autoImageQuality: boolean;
  /** How much pen strokes are smoothed (set in the pen menu). */
  penSmoothing: Smoothing;
  /** A stylus's pressure changes the width of pen strokes (set in the pen menu). */
  penPressure: boolean;
  /** Eraser wipes only the ink under it ("precise") or whole strokes ("stroke"). */
  eraserMode: "precise" | "stroke";
  /** How smooth zooming is traded against the device's power and memory (see lib/board/performance). */
  perfMode: PerfMode;
};

export const DEFAULT_PREFS: BoardPrefs = {
  grid: "dots",
  showCursors: true,
  cursorStyle: "soothing",
  showComments: true,
  showDimensions: false,
  showUndoRedo: true,
  showConnectors: true,
  showAuthors: false,
  wheelMode: "auto",
  reduceMotion: false,
  panGlide: true,
  autoImageQuality: true,
  penSmoothing: "off",
  penPressure: true,
  eraserMode: "precise",
  perfMode: "auto",
};

const ALLOWED: Partial<Record<keyof BoardPrefs, readonly string[]>> = {
  grid: ["dots", "lines", "none"],
  cursorStyle: ["classic", "soothing"],
  wheelMode: ["auto", "zoom", "pan"],
  penSmoothing: ["off", "low", "medium", "high"],
  eraserMode: ["precise", "stroke"],
  perfMode: ["auto", "high", "balanced", "light", "lowest"],
};

// Stored one key per setting ("schema.showAuthors", "schema.wheelMode", …) so the two settings
// that already existed keep their saved values.
const keyFor = (k: keyof BoardPrefs) => `schema.${k}`;

function read(): BoardPrefs {
  const out = { ...DEFAULT_PREFS };
  try {
    out.reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch { /* ignore */ }
  for (const k of Object.keys(DEFAULT_PREFS) as (keyof BoardPrefs)[]) {
    let raw: string | null = null;
    try { raw = localStorage.getItem(keyFor(k)); } catch { /* private mode */ }
    if (raw == null) continue;
    if (typeof DEFAULT_PREFS[k] === "boolean") (out as Record<string, unknown>)[k] = raw === "1";
    else if (ALLOWED[k]?.includes(raw)) (out as Record<string, unknown>)[k] = raw;
  }
  return out;
}

export function useBoardPrefs() {
  const [prefs, setPrefs] = useState<BoardPrefs>(DEFAULT_PREFS);
  useEffect(() => {
    setPrefs(read());
    // Another tab changed a setting: follow it.
    const onStorage = (e: StorageEvent) => { if (e.key?.startsWith("schema.")) setPrefs(read()); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const setPref = useCallback(<K extends keyof BoardPrefs>(k: K, v: BoardPrefs[K]) => {
    setPrefs((p) => ({ ...p, [k]: v }));
    try { localStorage.setItem(keyFor(k), typeof v === "boolean" ? (v ? "1" : "0") : String(v)); } catch { /* private mode */ }
  }, []);
  return [prefs, setPref] as const;
}
