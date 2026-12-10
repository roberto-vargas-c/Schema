import "server-only";
import { db } from "./db";

/** lastSeenAt is written at most this often per person, so being signed in costs one small write every few minutes. */
const EVERY_MS = 5 * 60 * 1000;

/** The UTC day of a time, as the Date Postgres keeps in a `date` column. */
export const utcDay = (t: Date) => new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()));

/** Whether a person last seen at `last` should be written down again at `now`. */
export function shouldTouch(last: Date | null, now: Date = new Date()) {
  return !last || now.getTime() - last.getTime() >= EVERY_MS;
}

/**
 * Notes that a signed-in person is using Schema: their lastSeenAt, and the day in ActiveDay (for daily, weekly and monthly active
 * users on /admin). Called by currentUser(). Never throws: counting must not break a page.
 */
export async function touchSeen(user: { id: string; lastSeenAt: Date | null }) {
  const now = new Date();
  if (!shouldTouch(user.lastSeenAt, now)) return;
  try {
    await db.user.update({ where: { id: user.id }, data: { lastSeenAt: now }, select: { id: true } });
    if (!user.lastSeenAt || utcDay(user.lastSeenAt).getTime() !== utcDay(now).getTime()) {
      await db.activeDay.createMany({ data: [{ userId: user.id, day: utcDay(now) }], skipDuplicates: true });
    }
  } catch (e) {
    console.error("[activity] couldn't record", e);
  }
}
