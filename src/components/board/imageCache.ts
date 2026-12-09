"use client";

/**
 * Decoded pictures, shared by every node that shows the same file, so an item scrolled back into view (or a
 * picture used twice) draws at once instead of loading and decoding again. The oldest ones are dropped past
 * a limit so a big board doesn't keep every bitmap in memory.
 */
const IMAGE_CACHE_MAX = 240;
const imageCache = new Map<string, HTMLImageElement>();
const imagePending = new Map<string, Promise<HTMLImageElement | null>>();

function rememberImage(src: string, img: HTMLImageElement) {
  imageCache.delete(src);
  imageCache.set(src, img);
  while (imageCache.size > IMAGE_CACHE_MAX) imageCache.delete(imageCache.keys().next().value as string);
}

/** A picture that has already been loaded, or null. */
export function peekImage(src: string): HTMLImageElement | null {
  const hit = imageCache.get(src);
  if (hit) rememberImage(src, hit);
  return hit ?? null;
}

/** Loads a picture once; null if it fails. */
export function loadImage(src: string): Promise<HTMLImageElement | null> {
  const hit = peekImage(src);
  if (hit) return Promise.resolve(hit);
  let p = imagePending.get(src);
  if (p) return p;
  p = new Promise<HTMLImageElement | null>((resolve) => {
    const i = new window.Image();
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      imagePending.delete(src);
      if (ok) rememberImage(src, i);
      resolve(ok ? i : null);
    };
    // Decoded before it is handed over: otherwise the browser decodes it in the middle of the first frame that draws it,
    // which is a stutter when a pan or zoom brings a big picture into view.
    i.onload = () => { if (i.decode) i.decode().then(() => done(true), () => done(true)); else done(true); };
    i.onerror = () => done(false);
    i.src = src;
  });
  imagePending.set(src, p);
  return p;
}

// ── Previews ─────────────────────────────────────────────────────────────────
// A zoomed-out board draws each picture from a small preview (longest side THUMB_SIDE) instead of the full file, which
// keeps far less in memory and is much quicker to draw. Pictures uploaded to the board have their preview stored next to
// them (/api/assets/<id>/thumb). When one has none yet, the full picture is shrunk here, and an editor's board stores
// the result so nobody has to do it again.

export const THUMB_SIDE = 512;
/** A picture as the canvas draws it: a loaded file or a shrunk copy. */
export type Picture = HTMLImageElement | HTMLCanvasElement;

const ASSET_URL = /^\/api\/assets\/([0-9a-f]{32})$/;
const THUMB_CACHE_MAX = 1500;
const thumbCache = new Map<string, Picture>();
const thumbPending = new Map<string, Promise<Picture | null>>();
let uploader: ((aid: string, blob: Blob) => Promise<unknown>) | null = null;

/** Lets the board store previews it had to make (editors only); null for people who can't edit. */
export function setThumbUploader(fn: ((aid: string, blob: Blob) => Promise<unknown>) | null) { uploader = fn; }

/** The asset id of a picture uploaded to a board, or null for anything else. */
export function assetIdOf(src: string) { return ASSET_URL.exec(src)?.[1] ?? null; }

function rememberThumb(src: string, t: Picture) {
  thumbCache.delete(src);
  thumbCache.set(src, t);
  while (thumbCache.size > THUMB_CACHE_MAX) thumbCache.delete(thumbCache.keys().next().value as string);
}

export function peekThumb(src: string): Picture | null {
  const hit = thumbCache.get(src);
  if (hit) rememberThumb(src, hit);
  return hit ?? null;
}

/** Draws a picture shrunk to fit THUMB_SIDE; null when it is already that small. */
function shrink(img: CanvasImageSource & { width: number; height: number }): HTMLCanvasElement | null {
  const k = THUMB_SIDE / Math.max(img.width, img.height);
  if (!(k < 0.8)) return null;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.width * k));
  c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/** Encodes a preview: WebP (keeps transparency, small), PNG where the browser can't write WebP. */
function encode(c: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise<Blob | null>((r) => c.toBlob(r, "image/webp", 0.8)).then((b) =>
    b && b.type === "image/webp" ? b : new Promise<Blob | null>((r) => c.toBlob(r, "image/png")));
}

/** A still of a picture at most THUMB_SIDE across (its own size when smaller). */
function still(img: CanvasImageSource & { width: number; height: number }): HTMLCanvasElement {
  const c = shrink(img);
  if (c) return c;
  const out = document.createElement("canvas");
  out.width = Math.max(1, img.width); out.height = Math.max(1, img.height);
  out.getContext("2d")!.drawImage(img, 0, 0);
  return out;
}

/**
 * Makes the preview for a picture being uploaded; null when it is small enough not to need one. A GIF always gets one: a still
 * of its first frame, a few KB, shown while the GIF itself (often megabytes) downloads and decodes.
 */
export async function thumbFromBlob(blob: Blob): Promise<Blob | null> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(blob.type)) return null;
  const bmp = await createImageBitmap(blob);
  try {
    const c = blob.type === "image/gif" ? still(bmp) : shrink(bmp);
    return c ? await encode(c) : null;
  } finally { bmp.close(); }
}

const stillPending = new Map<string, Promise<Picture | null>>();
/** Pictures known to have no stored still, so it isn't asked for again each time the item scrolls into view. */
const noStill = new Set<string>();

/**
 * A GIF's stored still (see thumbFromBlob), and nothing else: unlike loadThumb it never falls back to the full file,
 * which for a GIF is the slow download this is meant to cover. Null when there's none.
 */
export function loadStill(src: string): Promise<Picture | null> {
  const hit = peekThumb(src);
  if (hit) return Promise.resolve(hit);
  let p = stillPending.get(src);
  if (p) return p;
  const aid = assetIdOf(src);
  if (!aid || noStill.has(aid)) return Promise.resolve(null);
  p = loadPlain(`/api/assets/${aid}/thumb`).then((t) => { if (t) rememberThumb(src, t); else noStill.add(aid); return t; })
    .finally(() => stillPending.delete(src));
  stillPending.set(src, p);
  return p;
}

/** Shows `pic` as the preview of `src` until (and unless) a better one is stored, e.g. for a GIF just added to the board. */
export function primeThumb(src: string, pic: Promise<Picture | null>) {
  if (peekThumb(src) || stillPending.has(src)) return;
  const p = pic.catch(() => null).then((t) => { if (t) rememberThumb(src, t); return t; }).finally(() => stillPending.delete(src));
  stillPending.set(src, p);
}

/** A picture from a blob at hand (e.g. a still just made), without going through the network. */
export function loadBlobPicture(blob: Blob): Promise<Picture | null> {
  const u = URL.createObjectURL(blob);
  return loadPlain(u).finally(() => URL.revokeObjectURL(u));
}

/**
 * A picture from another site, asked for with CORS so the board can still be read back (exported, previewed) once it's drawn.
 * Null where that site doesn't allow it.
 */
export function loadCorsPicture(src: string): Promise<Picture | null> {
  return new Promise((resolve) => {
    const i = new window.Image();
    i.crossOrigin = "anonymous";
    i.onload = () => resolve(i);
    i.onerror = () => resolve(null);
    i.src = src;
  });
}

const stillsStored = new Set<string>();
/** Stores a still made here (a GIF's first frame) for a board picture that has none, so the next visit shows it at once. */
export function storeStill(src: string, frame: HTMLCanvasElement) {
  const aid = assetIdOf(src);
  if (!aid || !uploader || stillsStored.has(aid)) return;
  stillsStored.add(aid);
  const up = uploader;
  const c = still(frame);
  noStill.delete(aid);
  rememberThumb(src, c);
  encode(c).then((b) => (b ? up(aid, b) : null)).catch(() => { /* someone else can store it */ });
}

function loadPlain(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const i = new window.Image();
    i.onload = () => resolve(i);
    i.onerror = () => resolve(null);
    i.src = src;
  });
}

/** Loads a picture's preview: the stored one, or else the full picture shrunk here. Null if the picture can't be loaded. */
export function loadThumb(src: string): Promise<Picture | null> {
  const hit = peekThumb(src);
  if (hit) return Promise.resolve(hit);
  let p = thumbPending.get(src);
  if (p) return p;
  p = (async () => {
    const aid = assetIdOf(src);
    const stored = aid ? await loadPlain(`/api/assets/${aid}/thumb`) : null;
    let t: Picture | null = stored;
    if (!t) {
      const full = await loadImage(src);
      if (!full) return null;
      const c = shrink(full);
      t = c ?? full;
      if (c && aid && uploader) {
        const up = uploader;
        encode(c).then((b) => (b ? up(aid, b) : null)).catch(() => { /* someone else can store it */ });
      }
    }
    rememberThumb(src, t);
    return t;
  })().finally(() => thumbPending.delete(src));
  thumbPending.set(src, p);
  return p;
}
