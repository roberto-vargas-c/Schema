// What stored bytes cost per month, for the super-admin stats page (/admin). List prices, before either host's free allowance:
// change them here when a plan or a price changes.

/** Neon Launch: Postgres storage, US dollars per GB-month. */
export const DB_USD_PER_GB = 0.35;
/** Cloudflare R2 standard storage, US dollars per GB-month. */
export const R2_USD_PER_GB = 0.0185;
const GB = 1024 ** 3;

export const monthlyUsd = (dbBytes: number, r2Bytes: number) => (dbBytes / GB) * DB_USD_PER_GB + (r2Bytes / GB) * R2_USD_PER_GB;

/** A dollar amount that stays readable when it is a fraction of a cent. */
export function usd(v: number) {
  if (v === 0) return "$0";
  if (v < 0.0005) return "under 0.1¢";
  if (v < 0.1) return `${(v * 100).toFixed(1)}¢`;
  if (v < 1) return `${Math.round(v * 100)}¢`;
  return `$${v.toFixed(2)}`;
}

/** What one person keeps: boards they created (with their history and the files on them), their profile picture and voice notes. */
export type PersonStorage = {
  id: string; name: string; email: string; boards: number; files: number;
  /** Bytes in Postgres: board contents and previews, version history, files and previews kept there, profile picture and voice notes. */
  boardBytes: number; versionBytes: number; dbFileBytes: number; otherBytes: number;
  /** Bytes in R2 (pictures, videos and other uploads). */
  r2Bytes: number;
};

export const dbBytesOf = (p: PersonStorage) => p.boardBytes + p.versionBytes + p.dbFileBytes + p.otherBytes;
export const costOf = (p: PersonStorage) => monthlyUsd(dbBytesOf(p), p.r2Bytes);

/** Totals, the average and middle person, and the people who keep the most, costliest first. */
export function summarizeStorage(people: PersonStorage[], top = 15) {
  const sum = (f: (p: PersonStorage) => number) => people.reduce((a, p) => a + f(p), 0);
  const costs = people.map(costOf).sort((a, b) => a - b);
  const db = sum(dbBytesOf), r2 = sum((p) => p.r2Bytes);
  return {
    people: people.length,
    db, r2,
    parts: { boards: sum((p) => p.boardBytes), versions: sum((p) => p.versionBytes), dbFiles: sum((p) => p.dbFileBytes), other: sum((p) => p.otherBytes) },
    usd: monthlyUsd(db, r2),
    avgUsd: people.length ? monthlyUsd(db, r2) / people.length : 0,
    medianUsd: costs.length ? costs[Math.floor(costs.length / 2)] : 0,
    avgDb: people.length ? db / people.length : 0,
    avgR2: people.length ? r2 / people.length : 0,
    top: [...people].sort((a, b) => costOf(b) - costOf(a)).slice(0, top).filter((p) => dbBytesOf(p) + p.r2Bytes > 0),
  };
}
