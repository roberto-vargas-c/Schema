// Writes an animated GIF from frames of pixels, in the browser. The encoder (gifenc) is loaded on demand: only someone
// making a GIF pays for it.

/** One frame: its pixels as RGBA, all frames the same size, and how long it shows in milliseconds. */
export type GifFrame = { data: Uint8ClampedArray | Uint8Array; delay: number };

const pause = () => new Promise<void>((r) => setTimeout(r, 0));

/** True when the frame has pixels that are see-through, so the GIF keeps them that way instead of filling them in. */
function seeThrough(data: Uint8ClampedArray | Uint8Array) {
  for (let i = 3; i < data.length; i += 4) if (data[i] < 128) return true;
  return false;
}

/**
 * Encodes the frames as a GIF that loops forever. Each frame gets its own 256 colors, which keeps photos and video looking
 * right. `next` hands over one frame at a time, so a long GIF never holds all of its pixels at once.
 */
export async function encodeGif(count: number, width: number, height: number, next: (i: number) => Promise<GifFrame> | GifFrame,
  onProgress?: (share: number) => void, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
  const gif = GIFEncoder();
  for (let i = 0; i < count; i++) {
    if (signal?.aborted) throw new DOMException("Canceled", "AbortError");
    const f = await next(i);
    if (f.data.length !== width * height * 4) throw new Error("A frame has the wrong size");
    if (seeThrough(f.data)) {
      const palette = quantize(f.data, 256, { format: "rgba4444", oneBitAlpha: true });
      const index = applyPalette(f.data, palette, "rgba4444");
      const clear = palette.findIndex((c) => c[3] === 0);
      // Each see-through frame starts from nothing, or the one before would show through it.
      gif.writeFrame(index, width, height, { palette, delay: f.delay, repeat: 0, transparent: clear >= 0, transparentIndex: Math.max(0, clear), dispose: 2 });
    } else {
      const palette = quantize(f.data, 256);
      gif.writeFrame(applyPalette(f.data, palette), width, height, { palette, delay: f.delay, repeat: 0 });
    }
    onProgress?.((i + 1) / count);
    // Lets the page draw the progress and take a click on Cancel.
    await pause();
  }
  gif.finish();
  return new Uint8Array(gif.bytes());
}
