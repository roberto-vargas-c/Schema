// Decodes an animated GIF into fully composited frames so the canvas can play it
// (a plain <img> drawn on a canvas only ever shows the first frame).
export type GifFrames = { frames: HTMLCanvasElement[]; delays: number[]; width: number; height: number };

const cache = new Map<string, Promise<GifFrames | null>>();
const MAX_PIXELS = 60_000_000; // frames × width × height, to keep memory bounded
/** Frames decoded between pauses, so a long GIF doesn't freeze the board while it decodes. */
const FRAMES_PER_SLICE = 8;

export function loadGif(url: string): Promise<GifFrames | null> {
  let p = cache.get(url);
  if (!p) {
    p = fetchBytes(url).then((b) => (b ? decode(b) : null)).catch(() => null);
    cache.set(url, p);
  }
  return p;
}

/**
 * Decodes `url` from bytes already on their way (for example the same GIF fetched from where it was copied from), so a
 * GIF just added to the board plays without being downloaded again. Falls back to the URL if those bytes don't come.
 */
export function primeGif(url: string, bytes: Promise<ArrayBuffer | null>) {
  if (cache.has(url)) return;
  const p = bytes.catch(() => null)
    .then((b) => (b ? decode(b).catch(() => null) : null))
    .then((g) => g ?? fetchBytes(url).then((b) => (b ? decode(b) : null)))
    .catch(() => null);
  cache.set(url, p);
}

async function fetchBytes(url: string): Promise<ArrayBuffer | null> {
  const res = await fetch(url);
  return res.ok ? res.arrayBuffer() : null;
}

const pause = () => new Promise<void>((r) => setTimeout(r, 0));

async function decode(buf: ArrayBuffer): Promise<GifFrames | null> {
  const { parseGIF, decompressFrame } = await import("gifuct-js");
  type Frame = Parameters<typeof decompressFrame>[0];
  const gif = parseGIF(buf);
  const raw = gif.frames.filter((f): f is Frame => "image" in f && !!f.image);
  if (raw.length < 2) return null;
  const { width, height } = gif.lsd;
  const count = Math.min(raw.length, Math.max(2, Math.floor(MAX_PIXELS / (width * height))));

  const work = document.createElement("canvas");
  work.width = width; work.height = height;
  const ctx = work.getContext("2d")!;
  const patch = document.createElement("canvas");
  const pctx = patch.getContext("2d")!;
  const frames: HTMLCanvasElement[] = [], delays: number[] = [];
  for (let i = 0; i < count; i++) {
    if (i && i % FRAMES_PER_SLICE === 0) await pause();
    const f = decompressFrame(raw[i], gif.gct, true);
    const before = f.disposalType === 3 ? ctx.getImageData(0, 0, width, height) : null;
    patch.width = f.dims.width; patch.height = f.dims.height;
    pctx.putImageData(new ImageData(new Uint8ClampedArray(f.patch), f.dims.width, f.dims.height), 0, 0);
    ctx.drawImage(patch, f.dims.left, f.dims.top);
    const out = document.createElement("canvas");
    out.width = width; out.height = height;
    out.getContext("2d")!.drawImage(work, 0, 0);
    frames.push(out);
    delays.push(f.delay && f.delay >= 20 ? f.delay : 100);
    if (f.disposalType === 2) ctx.clearRect(f.dims.left, f.dims.top, f.dims.width, f.dims.height);
    else if (before) ctx.putImageData(before, 0, 0);
  }
  return { frames, delays, width, height };
}
