// Color swatches: the dominant colors of a picture, swatches that show a color's HEX and RGB values, and the board's colors
// that the color pickers offer. Kept free of React and the DOM so it can be tested with node --test.
import { makeElement, type BoardElement } from "./types";

export type RGB = [number, number, number];
/** A color found in a picture, and the share of the picture's pixels that are closest to it (0–1). */
export type PaletteColor = { hex: string; rgb: RGB; share: number };

const clamp255 = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

/** "#a1b2c3" for an RGB color. */
export const hexOf = ([r, g, b]: RGB) => `#${[r, g, b].map((v) => clamp255(v).toString(16).padStart(2, "0")).join("")}`;

/** The RGB of "#a1b2c3", "a1b2c3" or "#abc"; null when it isn't one. */
export function rgbOf(hex: string): RGB | null {
  let m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (m) { const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  m = /^#?([0-9a-f]{3})$/i.exec(hex.trim());
  if (m) return [...m[1]].map((d) => parseInt(d + d, 16)) as RGB;
  return null;
}

/** How the swatches write a color: "#A1B2C3" and "rgb(161, 178, 195)", the forms people paste into other tools. */
export const hexText = (hex: string) => hex.toUpperCase();
export const rgbText = ([r, g, b]: RGB) => `rgb(${r}, ${g}, ${b})`;

// ── Perceptual distance ──
// Colors are grouped in CIELAB, where equal distances look about equally different, so a palette does not spend three
// swatches on shades of white that anyone would call the same.
type Lab = [number, number, number];
const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
export function labOf([r, g, b]: RGB): Lab {
  const R = lin(r), G = lin(g), B = lin(b);
  const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
const dist2 = (a: Lab, b: Lab) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
/** Colors closer than this (ΔE 1976) count as the same swatch. */
const SAME = 9;

/**
 * The `count` dominant colors of a picture, given its pixels as RGBA bytes (a canvas's ImageData), most common first.
 * Pixels that are mostly transparent are left out. The picture should be small already (a few hundred pixels a side):
 * every pixel is looked at a few times. It is deterministic: the same picture always gives the same palette.
 *
 * It runs k-means in CIELAB, seeded with the most common colors that are far enough apart (so small but striking accents, a
 * red door on a grey facade, still get a swatch), then drops colors that ended up too close to a more common one.
 */
export function extractPalette(rgba: ArrayLike<number>, count = 6): PaletteColor[] {
  count = Math.max(1, Math.min(12, Math.round(count)));
  // Bucket the pixels to 5 bits a channel: far fewer points to cluster, and the counts tell which colors are common.
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  let total = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const k = buckets.get(key);
    if (k) { k.n++; k.r += r; k.g += g; k.b += b; } else buckets.set(key, { n: 1, r, g, b });
    total++;
  }
  if (!total) return [];
  const pts = [...buckets.values()].map((k) => {
    const rgb: RGB = [k.r / k.n, k.g / k.n, k.b / k.n];
    return { n: k.n, rgb, lab: labOf(rgb) };
  }).sort((a, b) => b.n - a.n);

  // Seeds: the most common colors, each at least a clear step from the ones already taken; looser if there aren't enough.
  const seeds: Lab[] = [];
  for (const gap of [25, 15, 8, 0]) {
    for (const p of pts) {
      if (seeds.length >= count) break;
      if (seeds.every((s) => dist2(s, p.lab) > gap * gap)) seeds.push(p.lab);
    }
    if (seeds.length >= count) break;
  }

  let centers = seeds.map((lab) => ({ lab, rgb: [0, 0, 0] as RGB, n: 0 }));
  for (let iter = 0; iter < 12; iter++) {
    const acc = centers.map(() => ({ n: 0, l: 0, a: 0, b: 0, r: 0, g: 0, bl: 0 }));
    for (const p of pts) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < centers.length; c++) { const d = dist2(centers[c].lab, p.lab); if (d < bd) { bd = d; best = c; } }
      const a = acc[best];
      a.n += p.n; a.l += p.lab[0] * p.n; a.a += p.lab[1] * p.n; a.b += p.lab[2] * p.n;
      a.r += p.rgb[0] * p.n; a.g += p.rgb[1] * p.n; a.bl += p.rgb[2] * p.n;
    }
    let moved = 0;
    centers = centers.map((c, i) => {
      const a = acc[i];
      if (!a.n) return { ...c, n: 0 };
      const lab: Lab = [a.l / a.n, a.a / a.n, a.b / a.n];
      moved = Math.max(moved, dist2(lab, c.lab));
      return { lab, rgb: [a.r / a.n, a.g / a.n, a.bl / a.n] as RGB, n: a.n };
    });
    if (moved < 0.25) break;
  }

  const out: { lab: Lab; rgb: RGB; n: number }[] = [];
  for (const c of centers.filter((c) => c.n > 0).sort((a, b) => b.n - a.n)) {
    const near = out.find((o) => dist2(o.lab, c.lab) < SAME * SAME);
    if (near) near.n += c.n;
    else out.push({ ...c });
  }
  return out.sort((a, b) => b.n - a.n).map((c) => {
    const rgb = c.rgb.map(clamp255) as RGB;
    return { hex: hexOf(rgb), rgb, share: c.n / total };
  });
}

// ── Swatches on the board ──

/** A swatch's label: its HEX on the first line and its RGB on the second. */
export const swatchText = (hex: string) => {
  const rgb = rgbOf(hex) ?? [0, 0, 0];
  return `${hexText(hexOf(rgb))}\nRGB ${rgb.join(",")}`;
};

/** What changes on a swatch when its color does: its fill, its label and what it knows. */
export function swatchPatch(hex: string): Partial<BoardElement> {
  const rgb = rgbOf(hex);
  if (!rgb) return { fill: hex };
  const h = hexOf(rgb);
  return { fill: h, text: swatchText(h), meta: { swatch: { hex: h, rgb } } };
}

/** A swatch's label size: its longest line ("RGB 255,255,255") fits inside the 10 units of padding the board gives labels. */
export const swatchFontSize = (width: number) => Math.max(4, Math.round(Math.min(width * 0.09, (width - 22) / (15 * 0.62)) * 10) / 10);

/**
 * A strip of swatches, one a color, left to right from (0, 0): each a paint chip `width` wide, its color on top and its HEX
 * and RGB written along its bottom. They share a group id so the strip moves as one. `of` is the picture it came from.
 */
export function swatchStrip(colors: string[], width = 120, opts: { of?: string; groupId?: string; z?: number } = {}): BoardElement[] {
  const h = Math.round(width * 1.3);
  const gap = Math.round(width * 0.06);
  const z = opts.z ?? Date.now();
  return colors.map((c, i) => {
    const p = swatchPatch(c);
    const sw = p.meta!.swatch!;
    return makeElement("rect", i * (width + gap), 0, {
      width, height: h, fill: sw.hex, stroke: "#cbd5e1", weight: 1, text: p.text, fontSize: swatchFontSize(width),
      font: "mono", align: "left", valign: "bottom", z: z + i,
      ...(colors.length > 1 && opts.groupId ? { groupId: opts.groupId } : {}),
      meta: { swatch: { ...sw, ...(opts.of ? { of: opts.of } : {}) } },
    });
  });
}

/** The swatches' colors on a board, newest first, each once. */
export function swatchColors(elements: BoardElement[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const e of [...elements].filter((e) => e.meta?.swatch).sort((a, b) => b.z - a.z)) {
    const h = (rgbOf(e.fill) ? hexOf(rgbOf(e.fill)!) : e.meta!.swatch!.hex).toLowerCase();
    if (!seen.has(h)) { seen.add(h); out.push(h); }
  }
  return out;
}

/** A list of recent colors after picking `hex`: it moves to the front, each color once, at most `max`. */
export function pushRecent(list: readonly string[], hex: string, max = 12): string[] {
  const rgb = rgbOf(hex);
  if (!rgb) return [...list];
  const h = hexOf(rgb);
  return [h, ...list.filter((c) => c.toLowerCase() !== h)].slice(0, max);
}

/** The colors a color picker offers as "board colors": the board's swatches first, then colors picked lately, each once. */
export function boardColors(elements: BoardElement[], recent: readonly string[], max = 14): string[] {
  const out = swatchColors(elements);
  for (const c of recent) if (!out.includes(c.toLowerCase())) out.push(c.toLowerCase());
  return out.slice(0, max);
}
