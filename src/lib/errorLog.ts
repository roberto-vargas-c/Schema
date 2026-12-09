import { db } from "./db";
import { errorSummary } from "./errorSummary";

/** The most errors kept in any ten minutes, so a failing page that is reloaded in a loop doesn't fill the table. */
const MAX_PER_10_MIN = 100;

/** Keeps a server error for the super-admin stats page (/admin). Only the route pattern and the message's first line. Never throws. */
export async function recordError(e: { error: unknown; route: string; routeType?: string; method?: string; digest?: string }) {
  try {
    const recent = await db.errorEvent.count({ where: { createdAt: { gt: new Date(Date.now() - 10 * 60_000) } } });
    if (recent >= MAX_PER_10_MIN) return;
    await db.errorEvent.create({
      data: {
        route: e.route.split("?")[0].slice(0, 200), routeType: e.routeType ?? null, method: e.method?.slice(0, 10) ?? null,
        message: errorSummary(e.error), digest: e.digest?.slice(0, 64) ?? null,
      },
    });
  } catch (err) {
    console.error("[errorLog] couldn't record", err);
  }
}
