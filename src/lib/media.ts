import { getCloudflareContext } from "@opennextjs/cloudflare";

/** The subset of the R2 bucket API we use (avoids pulling Workers types into the Next app). */
export type MediaBucket = {
  put(key: string, value: ReadableStream | ArrayBuffer | Uint8Array, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string, opts?: { range?: { offset: number; length?: number } | { suffix: number } }): Promise<
    { body: ReadableStream; size: number; range?: { offset?: number; length?: number } } | null
  >;
  delete(keys: string | string[]): Promise<void>;
};

const onWorkers = typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";

/** The R2 bucket for large uploads (videos), when the deployment has one bound as MEDIA. */
export function mediaBucket(): MediaBucket | null {
  if (!onWorkers) return null;
  try {
    return ((getCloudflareContext().env as { MEDIA?: MediaBucket }).MEDIA) ?? null;
  } catch {
    return null;
  }
}

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
export const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime", "video/ogg"];
/** 3D model files the board's viewer reads (see board/models.ts). */
export { MODEL_TYPES } from "./board/models";
import { MODEL_MAX_BYTES, MODEL_TYPES, SUPER_ADMIN_MODEL_MAX_BYTES } from "./board/models";

/**
 * The largest file of this type people can add. 3D models may be bigger than other files, but only where files go to
 * object storage: a model in Postgres would be read through the database every time someone opens it. The same goes for
 * a picture `kept` as it is in a folder, to download: the board never draws that one, so it may be bigger too.
 * A super admin's models may be twice as large again (still only with object storage).
 */
export function uploadLimit(type: string, hasBucket: boolean, kept = false, superAdmin = false) {
  if (hasBucket && kept && type.startsWith("image/")) return BUCKET_MAX_BYTES;
  if (hasBucket && MODEL_TYPES.includes(type)) return superAdmin ? SUPER_ADMIN_MODEL_MAX_BYTES : Math.min(MODEL_MAX_BYTES, BUCKET_MAX_BYTES);
  return UPLOAD_MAX_BYTES;
}

/** Largest upload kept in Postgres. Object storage takes up to the Workers request limit. */
export const DB_MAX_BYTES = 25 * 1024 * 1024;
/** Largest file people can add to a board, wherever it's kept: bigger videos are offered a lower quality to fit. */
export const UPLOAD_MAX_BYTES = 25 * 1024 * 1024;
// Just under the 100 MB a Workers request body may be.
export const BUCKET_MAX_BYTES = 95 * 1024 * 1024;

/** Parses a single "bytes=a-b" range against a file of `size` bytes. */
export function parseRange(header: string | null, size: number): { start: number; end: number } | null {
  const m = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (!m[1] && !m[2])) return null;
  let start: number, end: number;
  if (!m[1]) { start = Math.max(0, size - Number(m[2])); end = size - 1; }
  else { start = Number(m[1]); end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1; }
  if (start > end || start >= size) return null;
  return { start, end };
}
