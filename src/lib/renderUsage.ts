import "server-only";
import { db } from "@/lib/db";
import { open } from "@/lib/auth/secretBox";
import { serverCreds, type Creds } from "@/lib/render";

/** Pictures each person may make a day on the server's key (their own connected Magnific account has no limit here). */
export const PER_DAY = Number(process.env.RENDER_IMAGES_PER_DAY ?? 100);

/** The person's own Magnific account when they connected one, else the server's key, else null. */
export async function credsFor(userId: string): Promise<Creds | null> {
  const own = await db.magnificConnection.findUnique({ where: { userId } });
  if (own) {
    try {
      return { provider: "magnific", key: open(own.keyEnc), own: true };
    } catch {
      // sealed with an AUTH_SECRET that has since changed: as if not connected
    }
  }
  return serverCreds();
}

/** Pictures this person made on the server's key in the last 24 hours. */
export async function usedToday(userId: string) {
  const r = await db.renderUse.aggregate({ where: { userId, own: false, createdAt: { gte: new Date(Date.now() - 86_400_000) } }, _sum: { images: true } });
  return r._sum.images ?? 0;
}

/** What the credits counter shows: this month's estimated spend through Schema, and the last few requests. */
export async function usageSummary(userId: string) {
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  const [month, recent] = await Promise.all([
    db.renderUse.aggregate({ where: { userId, createdAt: { gte: start } }, _sum: { credits: true, cents: true, images: true } }),
    db.renderUse.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 6,
      select: { kind: true, images: true, credits: true, cents: true, provider: true, createdAt: true } }),
  ]);
  return {
    month: { credits: month._sum.credits ?? 0, cents: month._sum.cents ?? 0, images: month._sum.images ?? 0 },
    recent: recent.map((u) => ({ ...u, createdAt: u.createdAt.toISOString() })),
  };
}
