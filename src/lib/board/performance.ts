/**
 * Performance levels for the board: how often the board is redrawn sharp while zooming, how many pixels the canvas uses,
 * and how much is drawn around the view. Strong computers can redraw on every frame; tablets with little memory are
 * smoother when the canvas is lighter and the board is redrawn only once a gesture stops.
 */
export type PerfMode = "auto" | "high" | "balanced" | "light" | "lowest";
export type PerfLevel = Exclude<PerfMode, "auto">;

export type PerfProfile = {
  /**
   * While zooming, the canvas already drawn is scaled on screen at once; this is how often the board is drawn again sharp
   * in between, in milliseconds. 0: on every frame. Infinity: only once the gesture stops.
   */
  zoomRedrawMs: number;
  /** How long after the last zoom step the board is drawn sharp, in milliseconds. */
  settleMs: number;
  /** Most canvas pixels per screen pixel (the device's own ratio when lower). */
  maxPixelRatio: number;
  /** Items this far outside the view (a fraction of the screen's longest side) are drawn ahead, so they are ready to scroll in. */
  margin: number;
  /** Pictures are drawn from their small preview up to this many times the preview's size on screen. */
  previewStretch: number;
};

export const PERF_PROFILES: Record<PerfLevel, PerfProfile> = {
  high: { zoomRedrawMs: 0, settleMs: 80, maxPixelRatio: Infinity, margin: 0.5, previewStretch: 1 },
  balanced: { zoomRedrawMs: 220, settleMs: 120, maxPixelRatio: Infinity, margin: 0.5, previewStretch: 1 },
  light: { zoomRedrawMs: 600, settleMs: 140, maxPixelRatio: 1.5, margin: 0.25, previewStretch: 1.5 },
  lowest: { zoomRedrawMs: Infinity, settleMs: 160, maxPixelRatio: 1, margin: 0.1, previewStretch: 2 },
};

export const PERF_CHOICES: { id: PerfMode; label: string; hint: string }[] = [
  { id: "auto", label: "Automatic", hint: "Picks a level for this device and board size" },
  { id: "high", label: "Highest frame rate", hint: "Strong computers: sharp on every frame while zooming" },
  { id: "balanced", label: "Balanced", hint: "Sharp a few times a second while zooming" },
  { id: "light", label: "Light (tablets)", hint: "Lighter canvas, fewer redraws while zooming" },
  { id: "lowest", label: "Lightest (low memory)", hint: "Sharp once you stop zooming; uses the least memory" },
];

const ORDER: PerfLevel[] = ["high", "balanced", "light", "lowest"];
const stepDown = (l: PerfLevel, n: number): PerfLevel => ORDER[Math.min(ORDER.length - 1, ORDER.indexOf(l) + n)];

export type DeviceInfo = {
  /** navigator.deviceMemory in GB (Chrome and Edge only; undefined elsewhere, such as Safari on iPad). */
  memoryGb?: number;
  cores?: number;
  /** The main pointer is a finger (phones, tablets). */
  touchFirst: boolean;
};

/** The level that suits a device, before looking at the board. */
export function deviceLevel(d: DeviceInfo): PerfLevel {
  const mem = d.memoryGb, cores = d.cores ?? 4;
  if (mem !== undefined && mem <= 2) return "lowest";
  if (d.touchFirst) return mem !== undefined && mem <= 4 ? "lowest" : "light";
  if (mem !== undefined && mem <= 4) return "light";
  if ((mem === undefined || mem >= 8) && cores >= 8) return "high";
  return "balanced";
}

/**
 * The automatic level for a device and a board. Big boards step down at the same picture counts where "Lighter pictures
 * on big boards" starts making new pictures smaller (100 and 250), or when they hold very many items.
 */
export function autoLevel(d: DeviceInfo, board: { items: number; pictures: number }): PerfLevel {
  const heavy = (board.pictures > 250 || board.items > 5000 ? 2 : 0) || (board.pictures > 100 || board.items > 1500 ? 1 : 0);
  return stepDown(deviceLevel(d), heavy);
}

/** What this browser says about the device. */
export function readDevice(): DeviceInfo {
  if (typeof window === "undefined") return { touchFirst: false };
  const nav = navigator as Navigator & { deviceMemory?: number };
  let touchFirst = false;
  try { touchFirst = window.matchMedia("(pointer: coarse)").matches && !window.matchMedia("(any-pointer: fine)").matches; } catch { /* ignore */ }
  // iPads with a keyboard or Pencil can report a fine pointer: count a big touch screen without hover as a tablet.
  try { if (!touchFirst && nav.maxTouchPoints > 1 && !window.matchMedia("(hover: hover)").matches) touchFirst = true; } catch { /* ignore */ }
  return { memoryGb: typeof nav.deviceMemory === "number" ? nav.deviceMemory : undefined, cores: nav.hardwareConcurrency || undefined, touchFirst };
}

export const resolveLevel = (mode: PerfMode, d: DeviceInfo, board: { items: number; pictures: number }): PerfLevel =>
  mode === "auto" ? autoLevel(d, board) : mode;

export const levelLabel = (l: PerfLevel) => PERF_CHOICES.find((c) => c.id === l)!.label;
