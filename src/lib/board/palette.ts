// Color swatches: the dominant colors of a picture, swatches that show a color's HEX and RGB values, and the board's colors
// that the color pickers offer. Kept free of React and the DOM so it can be tested with node --test.
import { makeElement, type BoardElement } from "./types";

export type RGB = [number, number, number];
/** A color found in a picture, the share of the picture's pixels that are closest to it (0–1), and whether it is an accent. */
export type PaletteColor = { hex: string; rgb: RGB; share: number; accent?: true };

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

type Point = { n: number; rgb: RGB; lab: Lab };
type Cluster = { lab: Lab; rgb: RGB; n: number };
const chroma = (lab: Lab) => Math.hypot(lab[1], lab[2]);

/** A picture's opaque pixels bucketed to 5 bits a channel (far fewer points to cluster), most common first, and how many. */
function samplePoints(rgba: ArrayLike<number>): { pts: Point[]; total: number } {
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
  const pts = [...buckets.values()].map((k) => {
    const rgb: RGB = [k.r / k.n, k.g / k.n, k.b / k.n];
    return { n: k.n, rgb, lab: labOf(rgb) };
  }).sort((a, b) => b.n - a.n);
  return { pts, total };
}

/**
 * k-means in CIELAB, seeded with the most common colors that are far enough apart (so small but striking colors, a red door
 * on a grey facade, still get a cluster), then merged where two clusters ended up the same color. Most common first.
 */
function cluster(pts: Point[], k: number, weight?: (p: Point) => number): Cluster[] {
  const w = weight ?? (() => 1);
  const seeds: Lab[] = [];
  const order = weight ? [...pts].sort((a, b) => b.n * w(b) - a.n * w(a)) : pts;
  for (const gap of [25, 15, 8, 0]) {
    for (const p of order) {
      if (seeds.length >= k) break;
      if (seeds.every((s) => dist2(s, p.lab) > gap * gap)) seeds.push(p.lab);
    }
    if (seeds.length >= k) break;
  }

  let centers: Cluster[] = seeds.map((lab) => ({ lab, rgb: [0, 0, 0] as RGB, n: 0 }));
  for (let iter = 0; iter < 12; iter++) {
    const acc = centers.map(() => ({ n: 0, wn: 0, l: 0, a: 0, b: 0, r: 0, g: 0, bl: 0 }));
    for (const p of pts) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < centers.length; c++) { const d = dist2(centers[c].lab, p.lab); if (d < bd) { bd = d; best = c; } }
      const a = acc[best];
      const m = p.n * w(p);
      a.n += p.n; a.wn += m; a.l += p.lab[0] * m; a.a += p.lab[1] * m; a.b += p.lab[2] * m;
      a.r += p.rgb[0] * m; a.g += p.rgb[1] * m; a.bl += p.rgb[2] * m;
    }
    let moved = 0;
    centers = centers.map((c, i) => {
      const a = acc[i];
      if (!a.wn) return { ...c, n: 0 };
      const lab: Lab = [a.l / a.wn, a.a / a.wn, a.b / a.wn];
      moved = Math.max(moved, dist2(lab, c.lab));
      return { lab, rgb: [a.r / a.wn, a.g / a.wn, a.bl / a.wn] as RGB, n: a.n };
    });
    if (moved < 0.25) break;
  }

  const out: Cluster[] = [];
  for (const c of centers.filter((c) => c.n > 0).sort((a, b) => b.n - a.n)) {
    const near = out.find((o) => dist2(o.lab, c.lab) < SAME * SAME);
    if (near) near.n += c.n;
    else out.push({ ...c });
  }
  return out.sort((a, b) => b.n - a.n);
}

const toColor = (c: Cluster, total: number, accent = false): PaletteColor => {
  const rgb = c.rgb.map(clamp255) as RGB;
  return { hex: hexOf(rgb), rgb, share: c.n / total, ...(accent ? { accent: true } : {}) };
};

/** How a palette is drawn from a picture. */
export type PaletteStyle = "main" | "accents" | "vibrant";
export const PALETTE_STYLES: readonly PaletteStyle[] = ["main", "accents", "vibrant"];

/** Colors with less chroma than this (CIELAB C*) read as greys, whites and blacks: never an accent. Sage and other greyed
 * colors are just above it. */
const COLORFUL = 6;
/** A vibrant color has at least this much chroma. */
const VIVID = 14;
/** A picture's color needs at least this share of its pixels to count as an accent: smaller is noise or a highlight. */
const MIN_ACCENT_SHARE = 0.004;
/** An accent is at least this far (ΔE 1976) from every color already in the palette, or a clearly different hue (see apart),
 * so it adds a color, not a shade. */
const ACCENT_GAP = 18;

const isColorful = (lab: Lab, least = COLORFUL) => chroma(lab) >= least && lab[0] > 12 && lab[0] < 97;

/** Two colorful colors whose hues are this far apart (degrees) read as different colors, however close they are in ΔE. */
const HUE_GAP = 25;
const hueOf = (lab: Lab) => (Math.atan2(lab[2], lab[1]) * 180) / Math.PI;
/**
 * How clearly `lab` is a color the `taken` ones miss: 1 or more when it is ACCENT_GAP away in ΔE, or HUE_GAP away in hue
 * from every taken color that has a hue. Hue counts on its own because a muted palette (beige, wood, cream) sits close in ΔE
 * to a muted green or blue that anyone sees as a different color.
 */
function apart(lab: Lab, taken: Lab[]): number {
  let least = Infinity;
  for (const t of taken) {
    const de = Math.hypot((t[0] - lab[0]) / 2, t[1] - lab[1], t[2] - lab[2]) / ACCENT_GAP;
    let dh = 0;
    if (chroma(t) >= COLORFUL * 0.6 && chroma(lab) >= COLORFUL) {
      dh = Math.abs(hueOf(t) - hueOf(lab)) % 360;
      dh = Math.min(dh, 360 - dh) / HUE_GAP;
    }
    least = Math.min(least, Math.max(de, dh));
  }
  return least;
}

/**
 * Up to `n` accents: colorful parts of the picture that the colors `taken` so far miss (the sage cabinets in a kitchen of
 * beige and wood). Only pixels clearly apart from every taken color are clustered, so a small accent is not swallowed by the
 * large areas around it, and the more saturated pixels count for more, so an accent settles on the color of the thing and not
 * on its washed-out edges. The clusters that stand out most and cover more of the picture come first.
 */
function pickAccents(pts: Point[], total: number, taken: Lab[], n: number): Cluster[] {
  const missed = pts.filter((p) => isColorful(p.lab) && apart(p.lab, taken) >= 1);
  const cands = cluster(missed, 8).filter((c) => c.n / total >= MIN_ACCENT_SHARE && isColorful(c.lab));
  const chosen: Cluster[] = [];
  while (chosen.length < n) {
    const all = [...taken, ...chosen.map((c) => c.lab)];
    let best: Cluster | null = null, bestScore = 0;
    for (const c of cands) {
      if (chosen.includes(c)) continue;
      const d = apart(c.lab, all);
      if (d < 1) continue;
      const score = Math.min(d, 3) * chroma(c.lab) * Math.sqrt(c.n / total);
      if (score > bestScore) { bestScore = score; best = c; }
    }
    if (!best) break;
    chosen.push(best);
  }
  return chosen.map((c) => settle(c, cands, missed));
}

/**
 * A cluster's color moved to where most of its pixels are: the mean of the pixels close to its most common color. A cluster
 * that spans a flat painted surface and a textured one (cabinets and a tree beside them) then shows the surface's color, not
 * a muddy mix of both.
 */
function settle(c: Cluster, all: Cluster[], pts: Point[]): Cluster {
  const mine = pts.filter((p) => {
    let best = c, bd = dist2(c.lab, p.lab);
    for (const o of all) { const d = dist2(o.lab, p.lab); if (d < bd) { bd = d; best = o; } }
    return best === c;
  });
  if (!mine.length) return c;
  const mode = mine.reduce((a, b) => (b.n > a.n ? b : a));
  const near = mine.filter((p) => dist2(p.lab, mode.lab) < SAME * SAME);
  const n = near.reduce((s, p) => s + p.n, 0);
  const rgb = [0, 1, 2].map((i) => near.reduce((s, p) => s + p.rgb[i] * p.n, 0) / n) as RGB;
  return { lab: labOf(rgb), rgb, n: c.n };
}

/** How many of a palette's `count` colors are accents in the "accents" style. */
export const accentCount = (count: number) => (count >= 7 ? 3 : 2);

/**
 * `count` colors of a picture, given its pixels as RGBA bytes (a canvas's ImageData). Pixels that are mostly transparent
 * are left out. The picture should be small already (a few hundred pixels a side): every pixel is looked at a few times.
 * It is deterministic: the same picture always gives the same palette.
 *
 * - "main": the dominant colors, most common first.
 * - "accents": the dominant colors, then up to two or three accents (`accent: true`) that they miss: small but clearly
 *   different colors, such as the green cabinets of a beige kitchen. Fewer when the picture has none.
 * - "vibrant": the picture's most colorful colors, each clearly different, the ones that stand out and cover more first.
 *   Fewer when the picture is mostly greys.
 */
export function extractPalette(rgba: ArrayLike<number>, count = 6, style: PaletteStyle = "main"): PaletteColor[] {
  count = Math.max(1, Math.min(12, Math.round(count)));
  const { pts, total } = samplePoints(rgba);
  if (!total) return [];
  if (style === "vibrant") return vibrant(pts, total, count);
  const nAcc = style === "accents" ? Math.min(accentCount(count), count - 1) : 0;
  // As many accents as there is room for and the picture has. When it has fewer, the dominant colors take the rest of the
  // room, as long as that doesn't bring in a color that an accent already is.
  let main = cluster(pts, count), accents: Cluster[] = [];
  if (nAcc) {
    let best = { main, accents };
    for (let k = nAcc; k > 0 && best.accents.length < k; k--) {
      const m = cluster(pts, count - k);
      const a = pickAccents(pts, total, m.map((c) => c.lab), k);
      if (a.length > best.accents.length) best = { main: m, accents: a };
    }
    ({ main, accents } = best);
    if (accents.length && accents.length < nAcc) {
      const fuller = cluster(pts, count - accents.length);
      if (accents.every((a) => apart(a.lab, fuller.map((c) => c.lab)) >= 1)) main = fuller;
    }
  }
  return [...main.map((c) => toColor(c, total)), ...accents.map((c) => toColor(c, total, true))];
}

/**
 * The most colorful colors: the colorful pixels clustered with the more saturated ones counting for more (so a cluster
 * settles on the strong color of a thing, not on its washed-out edges), then the clusters ranked by chroma and, less so, by
 * how much of the picture they cover, each a clear step from those taken before.
 */
function vibrant(pts: Point[], total: number, count: number): PaletteColor[] {
  const colorful = pts.filter((p) => isColorful(p.lab, VIVID));
  const cands = cluster(colorful, Math.min(12, count * 2), (p) => chroma(p.lab) ** 2)
    .filter((c) => c.n / total >= MIN_ACCENT_SHARE && isColorful(c.lab, VIVID));
  const rank = (c: Cluster) => chroma(c.lab) ** 2 * (c.n / total) ** 0.25;
  const out: Cluster[] = [];
  for (const c of cands.sort((a, b) => rank(b) - rank(a))) {
    if (out.length >= count) break;
    if (apart(c.lab, out.map((o) => o.lab)) >= 0.75) out.push(c);
  }
  return out.map((c) => toColor(c, total));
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
