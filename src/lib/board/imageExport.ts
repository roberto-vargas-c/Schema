/** Downloading pictures in another file format: the choices, and the sums behind them (no browser needed, so they can be tested). */

export type ImageFormat = "original" | "png" | "jpeg" | "webp" | "avif" | "pdf";

export type ImageExport = {
  format: ImageFormat;
  /** 0–1, for JPG, WebP, AVIF and the pictures inside a PDF. */
  quality: number;
  /** The longest side in pixels, 0 to keep the picture's own size. Pictures are only made smaller, never larger. */
  maxSide: number;
};

export const DEFAULT_EXPORT: ImageExport = { format: "original", quality: 0.92, maxSide: 0 };

export const IMAGE_FORMATS: { id: ImageFormat; label: string; ext: string; mime: string; hint: string }[] = [
  { id: "original", label: "Original file", ext: "", mime: "", hint: "The file as it was uploaded" },
  { id: "png", label: "PNG", ext: "png", mime: "image/png", hint: "Sharp, keeps transparency, larger file" },
  { id: "jpeg", label: "JPG", ext: "jpg", mime: "image/jpeg", hint: "Small, opens everywhere, no transparency" },
  { id: "webp", label: "WebP", ext: "webp", mime: "image/webp", hint: "Small, for the web, keeps transparency" },
  { id: "avif", label: "AVIF", ext: "avif", mime: "image/avif", hint: "Smallest, for the web, newer apps only" },
  { id: "pdf", label: "PDF", ext: "pdf", mime: "application/pdf", hint: "One page per picture, in a single file" },
];

export const EXPORT_QUALITIES: { value: number; label: string }[] = [
  { value: 0.92, label: "High" },
  { value: 0.8, label: "Medium" },
  { value: 0.6, label: "Small file" },
];

export const EXPORT_SIZES: { value: number; label: string }[] = [
  { value: 0, label: "Full size" },
  { value: 3840, label: "3840 px (4K)" },
  { value: 1920, label: "1920 px (HD)" },
  { value: 1080, label: "1080 px" },
];

/** Whether the quality choice changes the file. */
export const usesQuality = (f: ImageFormat) => f === "jpeg" || f === "webp" || f === "avif" || f === "pdf";

/** Browsers refuse canvases past these (Safari is the strictest), so bigger pictures are made smaller to fit. */
const MAX_CANVAS_SIDE = 16384;
const MAX_CANVAS_AREA = 16384 * 16384 / 4;

/** The size to draw a picture of w×h at: no larger than `maxSide` on its longest side (0 for no limit) or than a canvas allows. */
export function exportSize(w: number, h: number, maxSide: number): { width: number; height: number } {
  if (!(w > 0) || !(h > 0)) return { width: 1, height: 1 };
  let s = 1;
  if (maxSide > 0) s = Math.min(s, maxSide / Math.max(w, h));
  s = Math.min(s, MAX_CANVAS_SIDE / Math.max(w, h), Math.sqrt(MAX_CANVAS_AREA / (w * h)));
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}

/** The part of a picture of w×h to keep, in pixels, from a crop given as fractions (missing for all of it). */
export function cropRect(w: number, h: number, crop?: { x: number; y: number; width: number; height: number }) {
  if (!crop) return { x: 0, y: 0, width: w, height: h };
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const x = clamp(crop.x), y = clamp(crop.y);
  const cw = Math.min(clamp(crop.width), 1 - x), ch = Math.min(clamp(crop.height), 1 - y);
  if (!(cw > 0) || !(ch > 0)) return { x: 0, y: 0, width: w, height: h };
  return { x: Math.round(x * w), y: Math.round(y * h), width: Math.max(1, Math.round(cw * w)), height: Math.max(1, Math.round(ch * h)) };
}

const PICTURE_EXT = /\.(png|jpe?g|jfif|webp|avif|gif|bmp|svg|tiff?|heic|heif|ico)$/i;

/** A file name with the new format's extension in place of the picture's own. */
export function exportName(name: string, format: ImageFormat): string {
  const f = IMAGE_FORMATS.find((x) => x.id === format);
  const base = (name || "image").trim().replace(PICTURE_EXT, "") || "image";
  return f?.ext ? `${base}.${f.ext}` : name;
}

/** A PDF page for a picture of w×h pixels, in points: the picture at 96 dpi, made smaller to fit A3 when it is bigger. */
export function pdfPageSize(w: number, h: number): { width: number; height: number } {
  const A3_LONG = 1191, A3_SHORT = 842;
  let pw = w * 0.75, ph = h * 0.75;
  const s = Math.min(1, (pw >= ph ? A3_LONG : A3_SHORT) / pw, (pw >= ph ? A3_SHORT : A3_LONG) / ph);
  pw *= s; ph *= s;
  return { width: Math.max(1, pw), height: Math.max(1, ph) };
}

/** Reads a saved choice back, falling back to the default for anything missing or unknown. */
export function parseExport(raw: string | null | undefined): ImageExport {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<ImageExport> | null;
    if (!v || typeof v !== "object") return DEFAULT_EXPORT;
    return {
      format: IMAGE_FORMATS.some((f) => f.id === v.format) ? v.format! : DEFAULT_EXPORT.format,
      quality: EXPORT_QUALITIES.some((q) => q.value === v.quality) ? v.quality! : DEFAULT_EXPORT.quality,
      maxSide: EXPORT_SIZES.some((s) => s.value === v.maxSide) ? v.maxSide! : DEFAULT_EXPORT.maxSide,
    };
  } catch {
    return DEFAULT_EXPORT;
  }
}
