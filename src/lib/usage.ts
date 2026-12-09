import "server-only";
import { db } from "./db";

/**
 * Counts one use of a feature for the super-admin stats page (/admin): which feature, who, when; nothing about what they did with
 * it. Kinds: "plugin.<id>", "ai.<action>", "miro.board_import". The same person and kind are counted at most once a minute, so a
 * flood of requests adds no rows. Never throws.
 */
export async function recordUse(kind: string, userId: string | null) {
  try {
    if (userId) {
      const recent = await db.usageEvent.findFirst({
        where: { kind, userId, createdAt: { gt: new Date(Date.now() - 60_000) } }, select: { id: true },
      });
      if (recent) return;
    }
    await db.usageEvent.create({ data: { kind, userId } });
  } catch (e) {
    console.error("[usage] couldn't record", kind, e);
  }
}
