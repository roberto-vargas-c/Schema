import type { BoardElement, ImageElement } from "./types";
import { tableDesign } from "./tableStyles";

/**
 * Dark mode for the board. Nothing here changes what is saved: the board keeps its light colors, and these functions only
 * change how an item is drawn while dark mode is on (on the canvas and in the template previews), so a board made in one mode
 * reads well in the other and downloads stay as drawn in light mode.
 *
 * The rule is the same everywhere: white and pale fills (frames, boxes, bands, table cells) turn into a dark surface of the
 * same hue, and dark lines and text are lifted to a light tone of the same hue, so they stay readable on it. Stickies, photos
 * and strong colors are left as they are.
 */

/** The board's own background in dark mode, and the surface white frames and boxes turn into. */
export const DARK_BOARD = "#12171e";
export const DARK_SURFACE = "#1c232d";

/** Colors the board draws itself (tables, cards, documents, link cards), for each mode. */
export const SURFACE = {
  light: { paper: "#ffffff", header: "#f1f5f9", line: "#e2e8f0", rule: "#cbd5e1", ink: "#0f172a", muted: "#475569", faint: "#94a3b8" },
  dark: { paper: DARK_SURFACE, header: "#262f3b", line: "#323c49", rule: "#445061", ink: "#e2e8f0", muted: "#aeb9c7", faint: "#7f8b9c" },
};

type HSL = { h: number; s: number; l: number };

function parse(c: string | undefined): [number, number, number] | null {
  if (!c) return null;
  let m = /^#([0-9a-f]{6})$/i.exec(c);
  if (m) { const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  m = /^#([0-9a-f]{3})$/i.exec(c);
  if (m) return [...m[1]].map((d) => parseInt(d + d, 16)) as [number, number, number];
  return null;
}

function toHsl([r, g, b]: [number, number, number]): HSL {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}

function toHex({ h, s, l }: HSL): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
function luminance([r, g, b]: [number, number, number]) {
  const ch = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}
const SURFACE_LUM = luminance(parse(DARK_SURFACE)!);
/** Contrast ratio against the dark surface (4.5 is the WCAG minimum for text). */
const contrast = (rgb: [number, number, number]) => (luminance(rgb) + 0.05) / (SURFACE_LUM + 0.05);
/** How colorful a color is, 0 (grey) to 1, independent of how light it is. */
const chroma = (rgb: [number, number, number]) => (Math.max(...rgb) - Math.min(...rgb)) / 255;

/** True for a white or pale color, the kind that glares on a dark board. */
export function isPale(c: string | undefined): boolean {
  const rgb = parse(c);
  return !!rgb && pale(rgb);
}
/** Whites, pastels and light tints (Tailwind's 50 to 300, and bright yellows); strong colors are not pale. */
const pale = (rgb: [number, number, number]) => toHsl(rgb).l >= 0.7 || luminance(rgb) >= 0.6;

/**
 * A line or text color as drawn in dark mode: a color that would be hard to read on the dark surface is lifted to a light
 * tone of the same hue (near-black turns near-white, slate turns pale slate, dark teal turns light teal). Others are kept.
 */
export function darkInk(c: string): string {
  const rgb = parse(c);
  if (!rgb) return c;
  if (contrast(rgb) >= 4.5) return c;
  const hsl = toHsl(rgb);
  // Near-black and greys turn over to the matching light grey.
  if (chroma(rgb) < 0.2) return toHex({ ...hsl, l: Math.min(0.92, Math.max(0.62, 1 - hsl.l * 0.85)) });
  // A color keeps its hue and strength and is only made light enough to read.
  let l = hsl.l, out = c;
  while (l < 0.9) {
    l += 0.02;
    out = toHex({ ...hsl, l });
    if (contrast(parse(out)!) >= 4.5) break;
  }
  return out;
}

/** A fill as drawn in dark mode: white and pale fills turn into a dark surface of the same hue. Others are kept. */
export function darkFill(c: string): string {
  const rgb = parse(c);
  if (!rgb) return c;
  if (!pale(rgb)) return c;
  const lum = luminance(rgb);
  const hsl = toHsl(rgb);
  // White becomes the dark surface; a tint sits a little lighter, so bands stay apart from the frame behind them.
  // Greys take the slate tint of the dark surface, so a white frame matches the rest of the dark interface.
  const l = 0.14 + (1 - lum) * 0.25;
  return toHex(chroma(rgb) < 0.05 ? { h: 215, s: 0.23, l } : { h: hsl.h, s: Math.min(hsl.s, 0.38), l });
}

/** An outline as drawn in dark mode: pale outlines become a quiet dark line, dark ones are lifted like ink. */
export function darkOutline(c: string): string {
  const rgb = parse(c);
  if (!rgb) return c;
  if (pale(rgb)) { const hsl = toHsl(rgb); return toHex({ h: hsl.h, s: Math.min(hsl.s, 0.3), l: 0.34 }); }
  return darkInk(c);
}

/** Items whose `stroke` is their ink (lines and text), so it is lifted on a dark board. */
const INK = new Set(["text", "pen", "dimension", "area", "cloud", "connector", "symbol"]);
/** Items with a filled body and an outline. Stickies keep their paper colors, like real notes. */
const FILLED = new Set(["frame", "rect", "ellipse", "diamond", "shape", "topic"]);

/** An item as it is drawn in dark mode. Returns the item itself when nothing changes, so unchanged items aren't redrawn. */
export function forDark(el: BoardElement): BoardElement {
  if (el.type === "image") {
    const img = el as ImageElement;
    return img.darkSrc ? ({ ...img, src: img.darkSrc } as BoardElement) : el;
  }
  let fill = el.fill, stroke = el.stroke, textColor = el.textColor;
  if (INK.has(el.type)) {
    stroke = darkInk(el.stroke);
    // Text with a background (from Miro, say) gets a dark one, so its lifted ink stays readable; a connector's caption ink is lifted too.
    if (el.type === "text" && el.fill && el.fill !== "transparent") fill = darkFill(el.fill);
    if (el.type === "connector" && el.textColor) textColor = darkInk(el.textColor);
  } else if (FILLED.has(el.type)) {
    fill = darkFill(el.fill);
    // A band's outline matches its fill; keep it matching.
    stroke = el.stroke === el.fill ? fill : darkOutline(el.stroke);
  } else if (el.type === "table" || el.type === "card" || el.type === "doc" || el.type === "embed") {
    // Drawn on the dark surface by ElementNode; only the outline (a card's accent stays) needs to follow.
    // A table look with its own dark paper keeps its lines too.
    if (el.type !== "card" && !(el.type === "table" && tableDesign((el as { style?: string }).style).fixed)) stroke = darkOutline(el.stroke);
  }
  // Words given a color of their own are lifted wherever what is behind them turned dark. A sticky note and a folder keep
  // their colors, and so does a shape whose fill stayed as it is, so words chosen to suit them still do.
  if (el.textColor && el.type !== "connector" && el.type !== "sticky" && el.type !== "folder"
    && (!FILLED.has(el.type) || el.type === "frame" || fill !== el.fill || !parse(el.fill) || (el.type === "topic" && (el as { level?: number }).level !== 0))) {
    textColor = darkInk(el.textColor);
  }
  return fill === el.fill && stroke === el.stroke && textColor === el.textColor ? el : { ...el, fill, stroke, textColor };
}
