import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { mediaBucket } from "./media";
import { EMBED_MIME } from "./board/htmlEmbed";

/**
 * Deletes boards together with the files they keep in object storage. Deleting a board cascades its Asset rows in
 * Postgres, but files stored in R2 (videos, under the asset id) would otherwise stay in the bucket forever. The keys are
 * read before the rows go, and removed from the bucket afterwards; a bucket error is logged, never undoes the delete.
 */
export async function deleteBoardsWithMedia(where: Prisma.BoardWhereInput) {
  const assets = await db.asset.findMany({ where: { storage: "r2", board: where }, select: { id: true, mimeType: true } });
  const result = await db.board.deleteMany({ where });
  // HTML embeds are kept under their own prefix (see embedStore).
  await removeFromBucket(assets.map((a) => (a.mimeType === EMBED_MIME ? `embed/${a.id}` : a.id)));
  return result.count;
}

async function removeFromBucket(keys: string[]) {
  const bucket = mediaBucket();
  if (!bucket || keys.length === 0) return;
  // R2 deletes up to 1000 keys per call.
  for (let i = 0; i < keys.length; i += 1000) {
    try {
      await bucket.delete(keys.slice(i, i + 1000));
    } catch (e) {
      console.error("[media] couldn't remove files from storage", keys.slice(i, i + 1000), e);
    }
  }
}
