// The time range the super-admin stats page (/admin) shows, from its address: ?range=7d|30d|90d|12m|all, or ?from=YYYY-MM-DD&to=YYYY-MM-DD.
// Pure, so it runs in tests and in the browser. Everything is in UTC days.

export type Bucket = "day" | "week" | "month";
export type RangeKey = "7d" | "30d" | "90d" | "12m" | "all" | "custom";

export type AdminRange = {
  key: RangeKey;
  /** First day shown, at 00:00 UTC. */
  from: Date;
  /** The day after the last day shown, at 00:00 UTC (exclusive). */
  to: Date;
  /** The same length of time just before `from`, to compare with. */
  prevFrom: Date;
  bucket: Bucket;
  label: string;
};

export const RANGE_PRESETS: { key: Exclude<RangeKey, "custom">; label: string }[] = [
  { key: "7d", label: "7 days" }, { key: "30d", label: "30 days" }, { key: "90d", label: "90 days" },
  { key: "12m", label: "12 months" }, { key: "all", label: "All time" },
];

const DAY = 86400_000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const dayStart = (t: Date) => new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()));
export const isoDay = (t: Date) => t.toISOString().slice(0, 10);

function parseDay(s: string | undefined): Date | null {
  if (!s || !ISO.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || isoDay(d) !== s ? null : d;
}

/** Days for a short span, weeks up to about six months, months beyond. */
export function bucketFor(days: number): Bucket {
  return days <= 92 ? "day" : days <= 370 ? "week" : "month";
}

/** The start of the bucket a time falls in: the day, the Monday of its week, or the 1st of its month (UTC), as Postgres's date_trunc. */
export function bucketStart(t: Date, bucket: Bucket): Date {
  const d = dayStart(t);
  if (bucket === "week") return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY);
  if (bucket === "month") return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  return d;
}

export function nextBucket(t: Date, bucket: Bucket): Date {
  if (bucket === "day") return new Date(t.getTime() + DAY);
  if (bucket === "week") return new Date(t.getTime() + 7 * DAY);
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 1));
}

/** Every bucket start from `from` up to (not including) `to`, as YYYY-MM-DD. */
export function bucketStarts(from: Date, to: Date, bucket: Bucket): string[] {
  const out: string[] = [];
  for (let t = bucketStart(from, bucket); t < to && out.length < 1000; t = nextBucket(t, bucket)) out.push(isoDay(t));
  return out;
}

/**
 * Reads the range from the page's address. `firstDay` is when the first account was made, where "All time" starts. Unknown or
 * broken values fall back to the last 30 days; a custom range is clamped to at most 5 years and never ends after today.
 */
export function parseRange(sp: { range?: string; from?: string; to?: string }, now: Date = new Date(), firstDay?: Date | null): AdminRange {
  const today = dayStart(now), end = new Date(today.getTime() + DAY);
  let key: RangeKey = (RANGE_PRESETS.some((p) => p.key === sp.range) ? sp.range : "30d") as RangeKey;
  let from: Date, to = end;
  const f = parseDay(sp.from), t = parseDay(sp.to);
  if (f && t && f <= t) {
    key = "custom";
    to = new Date(Math.min(t.getTime() + DAY, end.getTime()));
    from = new Date(Math.max(f.getTime(), to.getTime() - 5 * 366 * DAY));
    if (from >= to) from = new Date(to.getTime() - DAY);
  } else if (key === "7d") from = new Date(end.getTime() - 7 * DAY);
  else if (key === "90d") from = new Date(end.getTime() - 90 * DAY);
  else if (key === "12m") from = new Date(Date.UTC(today.getUTCFullYear() - 1, today.getUTCMonth(), today.getUTCDate() + 1));
  else if (key === "all") from = firstDay ? dayStart(firstDay) : new Date(end.getTime() - 365 * DAY);
  else from = new Date(end.getTime() - 30 * DAY);
  if (from >= to) from = new Date(to.getTime() - DAY);
  const days = Math.round((to.getTime() - from.getTime()) / DAY);
  const label = key === "custom"
    ? `${shortDay(from)} – ${shortDay(new Date(to.getTime() - DAY))}`
    : key === "all" ? "All time" : `Last ${RANGE_PRESETS.find((p) => p.key === key)!.label}`;
  return { key, from, to, prevFrom: new Date(from.getTime() - days * DAY), bucket: bucketFor(days), label };
}

export const rangeDays = (r: Pick<AdminRange, "from" | "to">) => Math.round((r.to.getTime() - r.from.getTime()) / DAY);

export function shortDay(d: Date, withYear = true) {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
}

/** How a bucket is named in a tooltip: "Dec 9, 2026", "Week of Dec 7, 2026" or "December 2026". */
export function bucketLabel(iso: string, bucket: Bucket) {
  const d = new Date(`${iso}T00:00:00Z`);
  if (bucket === "month") return d.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  return bucket === "week" ? `Week of ${shortDay(d)}` : shortDay(d);
}

/** The address of a range, keeping the page's other parameters. */
export function rangeQuery(r: { key: RangeKey; from?: string; to?: string }) {
  return r.key === "custom" ? `?from=${r.from}&to=${r.to}` : r.key === "30d" ? "?" : `?range=${r.key}`;
}

/** The change from a previous period, as a share (0.25 = 25% more); null when there was nothing before to compare with. */
export function change(now: number, before: number): number | null {
  return before > 0 ? (now - before) / before : null;
}

/** The stats page's views, picked in its sidebar (?view=). */
export const ADMIN_VIEWS = [
  { key: "overview", label: "Overview" }, { key: "people", label: "People" }, { key: "workspaces", label: "Workspaces" },
  { key: "features", label: "Features" }, { key: "storage", label: "Storage" }, { key: "health", label: "Health" },
  { key: "admins", label: "Admins" },
] as const;
export type AdminView = (typeof ADMIN_VIEWS)[number]["key"];

export const parseView = (v: string | undefined): AdminView => (ADMIN_VIEWS.some((x) => x.key === v) ? v : "overview") as AdminView;

/** The address of a view of the stats page, keeping the range (`range` as rangeQuery returns it). */
export function adminHref(view: AdminView, range = "?") {
  const p = new URLSearchParams(range.replace(/^\?/, ""));
  if (view !== "overview") p.set("view", view);
  const q = p.toString();
  return `/admin${q ? `?${q}` : ""}`;
}
