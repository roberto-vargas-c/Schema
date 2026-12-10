import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { mediaBucket } from "./media";
import { createDbAsset, storedLength, streamBytes } from "./assetBytes";
import { EMBED_MIME, stampEmbed, type EmbedStamp } from "./board/htmlEmbed";

// Where HTML embeds are kept. With object storage (R2 on Cloudflare) the page is a file under `embed/<key>`, which the
// Worker answers straight from the bucket: showing an embed never asks the database. Without it the page is kept with
// the board's other files in Postgres. Either way it has an Asset row, so it goes when its board is deleted.

/** The key of an embed's file in the bucket. Other files are kept under their bare id, so the two can't be mixed up. */
export const embedObjectKey = (key: string) => `embed/${key}`;

/** The addresses that may show embeds in a frame: the app's own, and the one this request came to. */
export function appOrigins(req: Request): string[] {
  const out = [process.env.APP_URL ?? ""];
  // In development the app is opened on localhost while embeds are served from 127.0.0.1 (or the other way round).
  if (process.env.NODE_ENV !== "production") {
    const u = new URL(req.url);
    out.push(`${u.protocol}//localhost:${u.port}`, `${u.protocol}//127.0.0.1:${u.port}`);
  }
  return out.filter(Boolean);
}

/** Saves a page for a board and returns its key. Every save is a new file: a changed embed gets a new key. */
export async function saveEmbed(boardId: string, html: string, stamp: EmbedStamp): Promise<{ key: string; bytes: number }> {
  const bytes = new TextEncoder().encode(stampEmbed(html, stamp));
  const key = randomBytes(16).toString("hex");
  const bucket = mediaBucket();
  if (bucket) {
    await bucket.put(embedObjectKey(key), bytes, { httpMetadata: { contentType: "text/html; charset=utf-8" } });
    await db.asset.create({ data: { id: key, boardId, mimeType: EMBED_MIME, storage: "r2", size: bytes.length }, select: { id: true } });
  } else {
    await createDbAsset(key, boardId, EMBED_MIME, bytes.length, bytes);
  }
  return { key, bytes: bytes.length };
}

/** The stored page, or null when there is no embed with this key. */
export async function loadEmbed(key: string): Promise<ReadableStream | null> {
  const bucket = mediaBucket();
  if (bucket) {
    const obj = await bucket.get(embedObjectKey(key));
    if (obj) return obj.body;
  }
  const meta = await db.asset.findUnique({ where: { id: key }, select: { mimeType: true, storage: true } });
  if (!meta || meta.mimeType !== EMBED_MIME || meta.storage !== "db") return null;
  const length = await storedLength(key);
  return length ? streamBytes(key, 0, length - 1) : null;
}
