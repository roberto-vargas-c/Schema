import "server-only";

/** AI requests each person may make an hour, across the AI panel and the things other plug-ins ask the AI. */
export const PER_HOUR = Number(process.env.AI_REQUESTS_PER_HOUR ?? 60);
const recent = new Map<string, number[]>();

/** Simple per-user limit, per server process: counts this request and says whether it may go ahead. */
export function allowAi(userId: string) {
  const now = Date.now();
  const list = (recent.get(userId) ?? []).filter((t) => now - t < 3600_000);
  if (list.length >= PER_HOUR) { recent.set(userId, list); return false; }
  list.push(now);
  recent.set(userId, list);
  return true;
}
