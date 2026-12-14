import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { summarizeStorage, costOf, dbBytesOf, type PersonStorage } from "./storageCost";
import { bucketStarts, type AdminRange } from "./adminRange";

/**
 * Everything the super-admin stats page (/admin) shows, read straight from the database in one go, for the range picked on the
 * page (src/lib/adminRange.ts). Counts and sums, plus one row per person and per workspace for the tables. Every query is an
 * aggregate over indexed columns or a small table, so the page stays fast.
 */

const n = (v: unknown) => (typeof v === "bigint" ? Number(v) : typeof v === "number" ? v : v == null ? 0 : Number(v));

export type Point = { t: string; v: number };
/** A bucket of a metric over time, with the same bucket of the period before for comparison. */
export type SeriesPoint = { t: string; v: number; prev: number | null };
export type Row = { label: string; v: number; extra?: string };

/** Old usage rows are dropped when the page is opened: errors after 30 days, activity and usage after 13 months. */
async function prune() {
  const day = 24 * 3600_000;
  await Promise.all([
    db.errorEvent.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 30 * day) } } }),
    db.usageEvent.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 400 * day) } } }),
    db.activeDay.deleteMany({ where: { day: { lt: new Date(Date.now() - 400 * day) } } }),
  ]).catch((e) => console.error("[admin] prune failed", e));
}

/** Splits counts into buckets such as 0, 1, 2–5, 6–20, 21+. */
function buckets(values: number[], edges: number[]): Row[] {
  const out: Row[] = [];
  for (let i = 0; i < edges.length; i++) {
    const lo = edges[i], hi = edges[i + 1];
    const label = hi === undefined ? `${lo}+` : hi - lo === 1 ? `${lo}` : `${lo}–${hi - 1}`;
    out.push({ label, v: values.filter((x) => x >= lo && (hi === undefined || x < hi)).length });
  }
  return out;
}

function spread(values: number[]) {
  if (!values.length) return { avg: 0, median: 0, max: 0 };
  const s = [...values].sort((a, b) => a - b);
  return { avg: s.reduce((a, b) => a + b, 0) / s.length, median: s[Math.floor(s.length / 2)], max: s[s.length - 1] };
}

/**
 * What each person keeps, added up inside Postgres (only the totals travel). Sizes are as stored (`pg_column_size`: compressed, and
 * read from the value's header rather than the bytes themselves), so they match what the host bills. A board, its history and its
 * files count for whoever created the board.
 */
async function storageByPerson(): Promise<PersonStorage[]> {
  const rows = await db.$queryRaw<{ id: string; name: string; email: string; boards: bigint; files: bigint; board_b: bigint; version_b: bigint; file_b: bigint; other_b: bigint; r2_b: bigint }[]>(Prisma.sql`
    WITH b AS (
      SELECT "createdById" AS u, count(*) AS boards, sum(coalesce(pg_column_size(content), 0) + coalesce(pg_column_size(preview), 0)) AS bytes
      FROM "Board" GROUP BY 1
    ), v AS (
      SELECT bo."createdById" AS u, sum(pg_column_size(v.content)) AS bytes
      FROM "BoardVersion" v JOIN "Board" bo ON bo.id = v."boardId" GROUP BY 1
    ), a AS (
      SELECT bo."createdById" AS u, count(*) AS files,
             sum(coalesce(pg_column_size(a.data), 0) + coalesce(pg_column_size(a.thumb), 0)) AS db_bytes,
             sum(CASE WHEN a.storage = 'r2' THEN a.size ELSE 0 END) AS r2_bytes
      FROM "Asset" a JOIN "Board" bo ON bo.id = a."boardId" GROUP BY 1
    ), c AS (
      SELECT "authorId" AS u, sum(pg_column_size(audio)) AS bytes FROM "ChatMessage" WHERE audio IS NOT NULL GROUP BY 1
    )
    SELECT u.id, u.name, u.email, coalesce(b.boards, 0) AS boards, coalesce(a.files, 0) AS files,
           coalesce(b.bytes, 0) AS board_b, coalesce(v.bytes, 0) AS version_b, coalesce(a.db_bytes, 0) AS file_b,
           coalesce(pg_column_size(u.avatar), 0) + coalesce(c.bytes, 0) AS other_b, coalesce(a.r2_bytes, 0) AS r2_b
    FROM "User" u LEFT JOIN b ON b.u = u.id LEFT JOIN v ON v.u = u.id LEFT JOIN a ON a.u = u.id LEFT JOIN c ON c.u = u.id`);
  return rows.map((r) => ({
    id: r.id, name: r.name, email: r.email, boards: n(r.boards), files: n(r.files),
    boardBytes: n(r.board_b), versionBytes: n(r.version_b), dbFileBytes: n(r.file_b), otherBytes: n(r.other_b), r2Bytes: n(r.r2_b),
  }));
}


/**
 * A time or day as a query parameter. Sent as text and cast, so Postgres compares it with the UTC `timestamp` columns as it is,
 * whatever the connection's time zone.
 */
const T = (d: Date) => Prisma.sql`${d.toISOString()}::timestamp`;
const D = (d: Date) => Prisma.sql`${d.toISOString().slice(0, 10)}::date`;

/** When the first account was made: where "All time" starts. */
export async function firstAccountDay(): Promise<Date | null> {
  const first = await db.user.findFirst({ orderBy: { createdAt: "asc" }, select: { createdAt: true } });
  return first?.createdAt ?? null;
}

/**
 * The metrics the big chart can switch between. Each is a set of timestamped rows: `at` is the time, `who` the person (only for
 * metrics that count people rather than rows), `src` the rows (a table, or a subquery).
 */
const METRICS = [
  { key: "signups", label: "Sign-ups", unit: "sign-ups", src: `"User"`, at: `"createdAt"` },
  { key: "active", label: "Active people", unit: "people", src: `"ActiveDay"`, at: `day::timestamp`, who: `"userId"` },
  { key: "workspaces", label: "Workspaces created", unit: "workspaces", src: `"Workspace"`, at: `"createdAt"` },
  { key: "boards", label: "Boards created", unit: "boards", src: `"Board"`, at: `"createdAt"` },
  { key: "comments", label: "Comments", unit: "comments", src: `"Comment"`, at: `"createdAt"` },
  { key: "chat", label: "Chat messages", unit: "messages", src: `"ChatMessage"`, at: `"createdAt"` },
  { key: "plugins", label: "Plug-in opens", unit: "opens", src: `(SELECT "createdAt" FROM "UsageEvent" WHERE kind LIKE 'plugin.%') x`, at: `"createdAt"` },
  { key: "ai", label: "AI assist", unit: "requests", src: `(SELECT "createdAt" FROM "UsageEvent" WHERE kind LIKE 'ai.%') x`, at: `"createdAt"` },
  { key: "renders", label: "AI renders", unit: "renders", src: `"RenderUse"`, at: `"createdAt"` },
  {
    key: "miro", label: "Miro imports", unit: "imports", at: `"createdAt"`,
    src: `(SELECT "createdAt" FROM "UsageEvent" WHERE kind = 'miro.board_import'
           UNION ALL SELECT "createdAt" FROM "AuditEvent" WHERE action = 'board.created' AND details->>'importedFrom' = 'miro') x`,
  },
  { key: "mcp", label: "AI assistants connected", unit: "connections", src: `"McpGrant"`, at: `"createdAt"` },
  { key: "errors", label: "Server errors", unit: "errors", src: `"ErrorEvent"`, at: `"createdAt"` },
] as const;

export type MetricKey = (typeof METRICS)[number]["key"];
export type Metric = { key: MetricKey; label: string; unit: string; total: number; prevTotal: number; points: SeriesPoint[] };

/** One metric over the range, bucketed, with the period before it. Identifiers come from METRICS above, never from the address. */
async function metric(m: (typeof METRICS)[number], r: AdminRange): Promise<Metric> {
  const src = Prisma.raw(m.src), at = Prisma.raw(m.at), bucket = Prisma.raw(`'${r.bucket}'`);
  const who = "who" in m ? Prisma.raw(`DISTINCT ${m.who}`) : Prisma.raw("*");
  const [rows, totals] = await Promise.all([
    db.$queryRaw<{ t: Date; v: bigint }[]>(Prisma.sql`
      SELECT date_trunc(${bucket}, ${at}) AS t, count(${who}) AS v FROM ${src}
      WHERE ${at} >= ${T(r.prevFrom)} AND ${at} < ${T(r.to)} GROUP BY 1`),
    db.$queryRaw<{ cur: bigint; prev: bigint }[]>(Prisma.sql`
      SELECT count(${who}) FILTER (WHERE ${at} >= ${T(r.from)}) AS cur, count(${who}) FILTER (WHERE ${at} < ${T(r.from)}) AS prev
      FROM ${src} WHERE ${at} >= ${T(r.prevFrom)} AND ${at} < ${T(r.to)}`),
  ]);
  const by = new Map(rows.map((x) => [x.t.toISOString().slice(0, 10), n(x.v)]));
  const cur = bucketStarts(r.from, r.to, r.bucket), prev = bucketStarts(r.prevFrom, r.from, r.bucket);
  // The period before lines up with this one from the end, bucket for bucket.
  const points = cur.map((t, i) => {
    const p = prev[prev.length - cur.length + i];
    return { t, v: by.get(t) ?? 0, prev: p === undefined ? null : by.get(p) ?? 0 };
  });
  return { key: m.key, label: m.label, unit: m.unit, total: n(totals[0]?.cur), prevTotal: n(totals[0]?.prev), points };
}

/** One row per person for the people table: who they are, what they have and what they did in the range. */
async function peopleRows(r: AdminRange) {
  return db.$queryRaw<{
    id: string; name: string; email: string; color: string; avatar: number | null; createdAt: Date; lastSeenAt: Date | null; verified: boolean; focus: string | null;
    onboarding: string; via: string; ws: bigint; boards: bigint; active_days: bigint; uses: bigint; renders: bigint; mcp: bigint;
  }[]>(Prisma.sql`
    WITH m AS (SELECT "userId" AS u, count(*) AS c FROM "WorkspaceMember" GROUP BY 1),
         b AS (SELECT "createdById" AS u, count(*) AS c FROM "Board" GROUP BY 1),
         a AS (SELECT "userId" AS u, count(*) AS c FROM "ActiveDay" WHERE day >= ${D(r.from)} AND day < ${D(r.to)} GROUP BY 1),
         e AS (SELECT "userId" AS u, count(*) AS c FROM "UsageEvent" WHERE "createdAt" >= ${T(r.from)} AND "createdAt" < ${T(r.to)} GROUP BY 1),
         rn AS (SELECT "userId" AS u, count(*) AS c FROM "RenderUse" WHERE "createdAt" >= ${T(r.from)} AND "createdAt" < ${T(r.to)} GROUP BY 1),
         g AS (SELECT "userId" AS u, count(*) AS c FROM "McpGrant" WHERE "refreshExpiresAt" > now() GROUP BY 1),
         i AS (SELECT "userId" AS u, bool_or(provider = 'google') AS google, bool_or(provider LIKE 'sso:%') AS sso FROM "Identity" GROUP BY 1)
    SELECT u.id, u.name, u.email, u.color, CASE WHEN u.avatar IS NOT NULL THEN u."avatarVersion" END AS avatar, u."createdAt", u."lastSeenAt", u."emailVerifiedAt" IS NOT NULL AS verified, u."designFocus" AS focus,
           u.onboarding, CASE WHEN i.google THEN 'Google' WHEN i.sso THEN 'SSO' ELSE 'Email' END AS via,
           coalesce(m.c, 0) AS ws, coalesce(b.c, 0) AS boards, coalesce(a.c, 0) AS active_days, coalesce(e.c, 0) AS uses,
           coalesce(rn.c, 0) AS renders, coalesce(g.c, 0) AS mcp
    FROM "User" u LEFT JOIN m ON m.u = u.id LEFT JOIN b ON b.u = u.id LEFT JOIN a ON a.u = u.id LEFT JOIN e ON e.u = u.id
         LEFT JOIN rn ON rn.u = u.id LEFT JOIN g ON g.u = u.id LEFT JOIN i ON i.u = u.id
    ORDER BY u."lastSeenAt" DESC NULLS LAST, u."createdAt" DESC LIMIT 5000`);
}

/** One row per workspace for the workspaces table. */
async function workspaceRows(r: AdminRange) {
  return db.$queryRaw<{
    id: string; name: string; createdAt: Date; members: bigint; boards: bigint; items: bigint | null; last_edit: Date | null;
    active: bigint; mcp: bigint; sso: boolean;
  }[]>(Prisma.sql`
    WITH m AS (SELECT "workspaceId" AS w, count(*) AS c FROM "WorkspaceMember" GROUP BY 1),
         b AS (SELECT "workspaceId" AS w, count(*) AS c, sum("itemCount") AS items, max("updatedAt") AS last FROM "Board" GROUP BY 1),
         a AS (SELECT wm."workspaceId" AS w, count(DISTINCT ad."userId") AS c FROM "WorkspaceMember" wm
               JOIN "ActiveDay" ad ON ad."userId" = wm."userId" WHERE ad.day >= ${D(r.from)} AND ad.day < ${D(r.to)} GROUP BY 1),
         s AS (SELECT "workspaceId" AS w, count(*) AS c FROM "McpServer" GROUP BY 1)
    SELECT w.id, w.name, w."createdAt", coalesce(m.c, 0) AS members, coalesce(b.c, 0) AS boards, b.items, b.last AS last_edit,
           coalesce(a.c, 0) AS active, coalesce(s.c, 0) AS mcp, coalesce(sso.enabled, false) AS sso
    FROM "Workspace" w LEFT JOIN m ON m.w = w.id LEFT JOIN b ON b.w = w.id LEFT JOIN a ON a.w = w.id LEFT JOIN s ON s.w = w.id
         LEFT JOIN "WorkspaceSso" sso ON sso."workspaceId" = w.id
    ORDER BY b.last DESC NULLS LAST, w."createdAt" DESC LIMIT 5000`);
}

export async function loadAdminStats(r: AdminRange) {
  await prune();
  const inRange = Prisma.sql`"createdAt" >= ${T(r.from)} AND "createdAt" < ${T(r.to)}`;

  const [
    metrics,
    users, verified, workspaces, boards, folders, teams, templates, invitesAccepted,
    activeNow, seenFallback,
    boardsPerWs, membersPerWs, itemCounts,
    pinned, removed, usage, renderRows,
    mcpGrants, mcpClients, mcpServers, appTokens, connections,
    storage, assetRows, dbSize,
    errorsByRoute, recentErrors, mcpServerErrors,
    methods, focus, onboarding, people, perPerson, wsRows, adoption,
  ] = await Promise.all([
    Promise.all(METRICS.map((m) => metric(m, r))),
    db.user.count(), db.user.count({ where: { emailVerifiedAt: { not: null } } }), db.workspace.count(), db.board.count(),
    db.folder.count(), db.team.count(), db.boardTemplate.count(),
    db.invite.aggregate({ _sum: { uses: true } }),
    db.$queryRaw<{ d1: bigint; d7: bigint; d30: bigint }[]>(Prisma.sql`
      SELECT count(DISTINCT "userId") FILTER (WHERE day >= current_date) AS d1,
             count(DISTINCT "userId") FILTER (WHERE day >= current_date - 6) AS d7,
             count(DISTINCT "userId") AS d30
      FROM "ActiveDay" WHERE day >= current_date - 29`),
    db.$queryRaw<{ d1: bigint; d7: bigint; d30: bigint }[]>(Prisma.sql`
      SELECT count(*) FILTER (WHERE "lastSeenAt" >= now() - interval '1 day') AS d1,
             count(*) FILTER (WHERE "lastSeenAt" >= now() - interval '7 days') AS d7,
             count(*) FILTER (WHERE "lastSeenAt" >= now() - interval '30 days') AS d30 FROM "User"`),
    db.$queryRaw<{ c: bigint }[]>(Prisma.sql`
      SELECT count(b.id) AS c FROM "Workspace" w LEFT JOIN "Board" b ON b."workspaceId" = w.id GROUP BY w.id`),
    db.$queryRaw<{ c: bigint }[]>(Prisma.sql`
      SELECT count(m.id) AS c FROM "Workspace" w LEFT JOIN "WorkspaceMember" m ON m."workspaceId" = w.id GROUP BY w.id`),
    // Items per board: counted on save; boards not edited since then fall back to their latest version's count.
    db.$queryRaw<{ c: number | null }[]>(Prisma.sql`
      SELECT coalesce(b."itemCount", (SELECT v."elementCount" FROM "BoardVersion" v WHERE v."boardId" = b.id ORDER BY v."createdAt" DESC LIMIT 1)) AS c
      FROM "Board" b`),
    db.$queryRaw<{ p: string; c: bigint }[]>(Prisma.sql`SELECT unnest("pinnedPlugins") AS p, count(*) AS c FROM "User" GROUP BY 1`),
    db.$queryRaw<{ p: string; c: bigint }[]>(Prisma.sql`SELECT unnest("removedPlugins") AS p, count(*) AS c FROM "Workspace" GROUP BY 1`),
    db.$queryRaw<{ kind: string; c: bigint; u: bigint }[]>(Prisma.sql`
      SELECT kind, count(*) AS c, count(DISTINCT "userId") AS u FROM "UsageEvent" WHERE ${inRange} GROUP BY kind`),
    db.$queryRaw<{ kind: string; provider: string; own: boolean; c: bigint; images: bigint; credits: bigint | null; cents: bigint | null; u: bigint }[]>(Prisma.sql`
      SELECT kind, provider, own, count(*) AS c, sum(images) AS images, sum(credits) AS credits, sum(cents) AS cents, count(DISTINCT "userId") AS u
      FROM "RenderUse" WHERE ${inRange} GROUP BY kind, provider, own`),
    db.$queryRaw<{ active: bigint; users: bigint; used: bigint; total: bigint }[]>(Prisma.sql`
      SELECT count(*) FILTER (WHERE "refreshExpiresAt" > now()) AS active,
             count(DISTINCT "userId") FILTER (WHERE "refreshExpiresAt" > now()) AS users,
             count(*) FILTER (WHERE "lastUsedAt" >= ${T(r.from)} AND "lastUsedAt" < ${T(r.to)}) AS used, count(*) AS total FROM "McpGrant"`),
    db.$queryRaw<{ name: string; c: bigint; u: bigint; last: Date | null }[]>(Prisma.sql`
      SELECT c.name, count(g.id) AS c, count(DISTINCT g."userId") AS u, max(g."lastUsedAt") AS last
      FROM "McpGrant" g JOIN "McpClient" c ON c.id = g."clientId" WHERE g."refreshExpiresAt" > now() GROUP BY c.name ORDER BY 2 DESC LIMIT 10`),
    db.$queryRaw<{ total: bigint; enabled: bigint; failing: bigint; ws: bigint }[]>(Prisma.sql`
      SELECT count(*) AS total, count(*) FILTER (WHERE enabled) AS enabled, count(*) FILTER (WHERE "lastError" IS NOT NULL) AS failing,
             count(DISTINCT "workspaceId") AS ws FROM "McpServer"`),
    db.$queryRaw<{ app: string; c: bigint; used: bigint }[]>(Prisma.sql`
      SELECT app, count(*) AS c, count(*) FILTER (WHERE "lastUsedAt" >= ${T(r.from)} AND "lastUsedAt" < ${T(r.to)}) AS used FROM "AppToken" GROUP BY app`),
    db.$queryRaw<{ miro: bigint; gcal: bigint; keystone: bigint; magnific: bigint; movies: bigint; sso: bigint; domains: bigint }[]>(Prisma.sql`
      SELECT (SELECT count(DISTINCT "userId") FROM "MiroConnection") AS miro, (SELECT count(*) FROM "GoogleCalendarConnection") AS gcal,
             (SELECT count(*) FROM "KeystoneConnection") AS keystone, (SELECT count(*) FROM "MagnificConnection") AS magnific,
             (SELECT count(*) FROM "MovieKeys") AS movies, (SELECT count(*) FROM "WorkspaceSso" WHERE enabled) AS sso,
             (SELECT count(*) FROM "WorkspaceDomain" WHERE "verifiedAt" IS NOT NULL) AS domains`),
    // Table sizes from Postgres itself: instant, and include indexes and TOAST (where board contents and pictures live).
    db.$queryRaw<{ t: string; b: bigint }[]>(Prisma.sql`
      SELECT c.relname::text AS t, pg_total_relation_size(c.oid) AS b FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
      WHERE s.nspname = current_schema() AND c.relkind = 'r' ORDER BY 2 DESC LIMIT 8`),
    db.$queryRaw<{ storage: string; c: bigint; b: bigint }[]>(Prisma.sql`
      SELECT storage, count(*) AS c, coalesce(sum(size), 0) AS b FROM "Asset" GROUP BY storage`),
    db.$queryRaw<{ b: bigint }[]>(Prisma.sql`SELECT pg_database_size(current_database()) AS b`),
    db.$queryRaw<{ route: string; c: bigint; last: Date }[]>(Prisma.sql`
      SELECT route, count(*) AS c, max("createdAt") AS last FROM "ErrorEvent" WHERE ${inRange}
      GROUP BY route ORDER BY 2 DESC LIMIT 10`),
    db.errorEvent.findMany({ where: { createdAt: { gte: r.from, lt: r.to } }, orderBy: { createdAt: "desc" }, take: 15 }),
    db.mcpServer.count({ where: { lastError: { not: null } } }),
    db.$queryRaw<{ m: string; c: bigint }[]>(Prisma.sql`
      SELECT CASE WHEN EXISTS (SELECT 1 FROM "Identity" i WHERE i."userId" = u.id AND i.provider = 'google') THEN 'Google'
                  WHEN EXISTS (SELECT 1 FROM "Identity" i WHERE i."userId" = u.id AND i.provider LIKE 'sso:%') THEN 'SSO'
                  ELSE 'Email & password' END AS m, count(*) AS c FROM "User" u GROUP BY 1 ORDER BY 2 DESC`),
    db.$queryRaw<{ f: string | null; c: bigint }[]>(Prisma.sql`SELECT "designFocus" AS f, count(*) AS c FROM "User" GROUP BY 1 ORDER BY 2 DESC`),
    db.$queryRaw<{ o: string; c: bigint }[]>(Prisma.sql`SELECT onboarding AS o, count(*) AS c FROM "User" GROUP BY 1 ORDER BY 2 DESC`),
    peopleRows(r),
    storageByPerson(),
    workspaceRows(r),
    // How many different people used each kind of feature in the range.
    db.$queryRaw<{ g: string; u: bigint }[]>(Prisma.sql`
      SELECT split_part(kind, '.', 1) AS g, count(DISTINCT "userId") AS u FROM "UsageEvent" WHERE ${inRange} GROUP BY 1
      UNION ALL SELECT 'render', count(DISTINCT "userId") FROM "RenderUse" WHERE ${inRange}
      UNION ALL SELECT 'mcp', count(DISTINCT "userId") FROM "McpGrant" WHERE "lastUsedAt" >= ${T(r.from)} AND "lastUsedAt" < ${T(r.to)}`),
  ]);

  const bpw = boardsPerWs.map((x) => n(x.c));
  const mpw = membersPerWs.map((x) => n(x.c));
  const items = itemCounts.filter((x) => x.c != null).map((x) => n(x.c));
  const usageBy = (prefix: string): Row[] =>
    usage.filter((x) => x.kind.startsWith(prefix)).map((x) => ({ label: x.kind.slice(prefix.length), v: n(x.c), extra: `${n(x.u)} people` }))
      .sort((a, b) => b.v - a.v);
  const storageOf = new Map(perPerson.map((p) => [p.id, p]));

  const adopted = new Map(adoption.map((x) => [x.g, n(x.u)]));
  return {
    metrics,
    /** Different people who used each feature in the range. */
    adoption: [
      { label: "Plug-ins", v: adopted.get("plugin") ?? 0 }, { label: "AI assist", v: adopted.get("ai") ?? 0 },
      { label: "AI render", v: adopted.get("render") ?? 0 }, { label: "AI assistants (MCP)", v: adopted.get("mcp") ?? 0 },
      { label: "Miro import", v: adopted.get("miro") ?? 0 },
    ],
    totals: { users, verified, workspaces, boards, folders, teams, templates, invitesAccepted: invitesAccepted._sum.uses ?? 0 },
    active: {
      d1: n(activeNow[0]?.d1), d7: n(activeNow[0]?.d7), d30: n(activeNow[0]?.d30),
      seen: { d1: n(seenFallback[0]?.d1), d7: n(seenFallback[0]?.d7), d30: n(seenFallback[0]?.d30) },
    },
    workspaces: {
      boards: { ...spread(bpw), buckets: buckets(bpw, [0, 1, 2, 6, 21]) },
      members: { ...spread(mpw), buckets: buckets(mpw, [1, 2, 3, 6, 21]) },
    },
    items: { counted: items.length, ...spread(items), buckets: buckets(items, [0, 1, 11, 51, 201, 1001]) },
    plugins: {
      opens: usageBy("plugin."),
      pinned: pinned.map((x) => ({ label: x.p, v: n(x.c) })).sort((a, b) => b.v - a.v),
      removed: removed.map((x) => ({ label: x.p, v: n(x.c) })).sort((a, b) => b.v - a.v),
    },
    ai: {
      assist: usageBy("ai."),
      renders: renderRows.map((x) => ({
        kind: x.kind, provider: x.provider, own: x.own, requests: n(x.c), images: n(x.images),
        credits: x.credits == null ? null : n(x.credits), cents: x.cents == null ? null : n(x.cents), people: n(x.u),
      })).sort((a, b) => b.requests - a.requests),
    },
    mcp: {
      grants: { active: n(mcpGrants[0]?.active), users: n(mcpGrants[0]?.users), used: n(mcpGrants[0]?.used), total: n(mcpGrants[0]?.total) },
      clients: mcpClients.map((x) => ({ name: x.name, grants: n(x.c), people: n(x.u), last: x.last })),
      servers: { total: n(mcpServers[0]?.total), enabled: n(mcpServers[0]?.enabled), failing: n(mcpServers[0]?.failing), workspaces: n(mcpServers[0]?.ws) },
      apps: appTokens.map((x) => ({ label: x.app, v: n(x.c), extra: `${n(x.used)} used in range` })),
    },
    connections: Object.fromEntries(Object.entries(connections[0] ?? {}).map(([k, v]) => [k, n(v)])) as Record<string, number>,
    storage: {
      dbTotal: n(dbSize[0]?.b),
      tables: storage.map((x) => ({ label: x.t, v: n(x.b) })),
      assets: assetRows.map((x) => ({ label: x.storage, count: n(x.c), bytes: n(x.b) })),
      perPerson: summarizeStorage(perPerson),
    },
    errors: {
      byRoute: errorsByRoute.map((x) => ({ label: x.route, v: n(x.c), last: x.last })),
      recent: recentErrors.map((e) => ({ id: e.id, route: e.route, method: e.method, message: e.message, at: e.createdAt.toISOString() })),
      mcpServersFailing: mcpServerErrors,
    },
    people: {
      methods: methods.map((x) => ({ label: x.m, v: n(x.c) })),
      focus: focus.map((x) => ({ label: x.f ?? "Not said", v: n(x.c) })),
      onboarding: onboarding.map((x) => ({ label: x.o, v: n(x.c) })),
    },
    peopleTable: people.map((u) => {
      const st = storageOf.get(u.id);
      return {
        id: u.id, name: u.name, email: u.email, color: u.color,
        avatar: u.avatar == null ? null : `/api/avatars/${u.id}?v=${u.avatar}`, createdAt: u.createdAt.toISOString(), lastSeenAt: u.lastSeenAt?.toISOString() ?? null,
        verified: u.verified, focus: u.focus, onboarding: u.onboarding, via: u.via, workspaces: n(u.ws), boards: n(u.boards),
        activeDays: n(u.active_days), uses: n(u.uses), renders: n(u.renders), mcp: n(u.mcp),
        storageBytes: st ? dbBytesOf(st) + st.r2Bytes : 0, storageUsd: st ? costOf(st) : 0,
      };
    }),
    workspaceTable: wsRows.map((w) => ({
      id: w.id, name: w.name, createdAt: w.createdAt.toISOString(), members: n(w.members), boards: n(w.boards),
      items: w.items == null ? null : n(w.items), lastEdit: w.last_edit?.toISOString() ?? null, active: n(w.active), mcp: n(w.mcp), sso: w.sso,
    })),
  };
}

export type AdminStats = Awaited<ReturnType<typeof loadAdminStats>>;
export type PersonRow = AdminStats["peopleTable"][number];
export type WorkspaceRow = AdminStats["workspaceTable"][number];
