// What the GIF maker works out before it draws anything: the order of the pictures, the size of the GIF, and which
// moments of a video become its frames. The drawing and encoding are in components/board/gifEncode.ts.

/** Longest side of the GIF, in pixels. */
export const GIF_SIZES = [240, 360, 480, 640, 800] as const;
export const DEFAULT_GIF_SIZE = 480;
/** How long each picture of a GIF made from pictures stays, in seconds. */
export const GIF_FRAME_SECONDS = [0.1, 0.2, 0.3, 0.5, 1, 2] as const;
export const DEFAULT_FRAME_SECONDS = 0.5;
/** Frames a second for a GIF made from a video. */
export const GIF_FPS = [5, 10, 15, 20] as const;
export const DEFAULT_GIF_FPS = 10;
/** The longest part of a video that becomes a GIF, in seconds: GIFs get heavy fast. */
export const MAX_GIF_SECONDS = 20;
/** The part chosen when the dialog opens on a longer video. */
export const START_GIF_SECONDS = 6;
/** Pictures in a GIF made from pictures. */
export const MAX_GIF_PICTURES = 120;

type Placed = { x: number; y: number; width: number; height: number };

/**
 * Pictures in the order they read on the board: row by row from the top, left to right in each row. Two pictures are in
 * the same row when their middles are closer than half the smaller one's height, so a row laid out by hand still counts.
 */
export function pictureOrder<T extends Placed>(items: T[]): T[] {
  const byTop = [...items].sort((a, b) => a.y + a.height / 2 - (b.y + b.height / 2));
  const rows: T[][] = [];
  for (const it of byTop) {
    const row = rows[rows.length - 1];
    const mid = it.y + it.height / 2;
    const head = row?.[0];
    if (head && Math.abs(mid - (head.y + head.height / 2)) < Math.min(head.height, it.height) / 2) row.push(it);
    else rows.push([it]);
  }
  return rows.flatMap((r) => r.sort((a, b) => a.x - b.x));
}

/** The GIF's size for a first frame of w×h: never larger than the frame, at most `maxSide` on its longest side. */
export function gifSize(w: number, h: number, maxSide: number): { width: number; height: number } {
  if (!(w > 0) || !(h > 0)) return { width: 1, height: 1 };
  const k = Math.min(1, maxSide / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

/** Where a frame of w×h sits inside a GIF of W×H: as large as fits, centered. */
export function fitInside(w: number, h: number, W: number, H: number): { x: number; y: number; width: number; height: number } {
  if (!(w > 0) || !(h > 0)) return { x: 0, y: 0, width: W, height: H };
  const k = Math.min(W / w, H / h);
  const width = Math.max(1, Math.round(w * k)), height = Math.max(1, Math.round(h * k));
  return { x: Math.round((W - width) / 2), y: Math.round((H - height) / 2), width, height };
}

/**
 * The moments of a video that become frames, and how long each one shows (milliseconds, in the hundredths of a second
 * a GIF can hold). The delays add up to the length of the part, so the GIF runs as long as the video did.
 */
export function videoFrames(start: number, end: number, fps: number): { times: number[]; delays: number[] } {
  const length = Math.min(MAX_GIF_SECONDS, Math.max(0, end - start));
  const count = Math.max(1, Math.round(length * fps));
  const times: number[] = [], delays: number[] = [];
  const cs = (i: number) => Math.round(((i * length) / count) * 100);
  for (let i = 0; i < count; i++) {
    times.push(start + (i * length) / count);
    delays.push(Math.max(2, cs(i + 1) - cs(i)) * 10);
  }
  return { times, delays };
}

/** Forth and back again: 1 2 3 4 becomes 1 2 3 4 3 2, so the loop has no jump. */
export function backAndForth<T>(frames: T[]): T[] {
  return frames.length < 3 ? frames : [...frames, ...frames.slice(1, -1).reverse()];
}

/** 1.4 MB, 320 KB */
export function gifBytesText(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
