import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { summarizeStorage, type PersonStorage } from "./storageCost";

/**
 * Everything the super-admin stats page (/admin) shows, read straight from the database in one go. Counts and sums only, except
 * the recent-people table. Every query is an aggregate over indexed columns or a small table, so the page stays fast.
 */

const n = (v: unknown) => (typeof v === "bigint" ? Number(v) : typeof v === "number" ? v : v == null ? 0 : Number(v));

export type Point = { t: string; v: number };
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

/** A count per week for the last `weeks` weeks (Monday-based, UTC), with empty weeks filled in. */
async function weekly(table: string, weeks = 26): Promise<Point[]> {
  const rows = await db.$queryRaw<{ w: Date; c: bigint }[]>(Prisma.sql`
    SELECT date_trunc('week', "createdAt") AS w, count(*) AS c FROM ${Prisma.raw(`"${table}"`)}
    WHERE "createdAt" >= date_trunc('week', now()) - ${weeks - 1} * interval '1 week' GROUP BY 1`);
  const by = new Map(rows.map((r) => [r.w.toISOString().slice(0, 10), n(r.c)]));
  const out: Point[] = [];
  const now = new Date();
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7)));
  for (let i = weeks - 1; i >= 0; i--) {
    const d = new Date(monday.getTime() - i * 7 * 86400_000).toISOString().slice(0, 10);
    out.push({ t: d, v: by.get(d) ?? 0 });
  }
  return out;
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

export type RecentSort = "seen" | "new";

export async function loadAdminStats(sort: RecentSort) {
  await prune();
  const day = 86400_000, now = Date.now();
  const since = (days: number) => new Date(now - days * day);

  const [
    users, verified, workspaces, boards, folders, teams, comments, chatMessages, templates, versions, invitesAccepted,
    signupsWeekly, boardsWeekly, workspacesWeekly,
    dauRows, activeSeries, seenFallback,
    boardsPerWs, membersPerWs, itemCounts,
    pinned, removed, usage30, renderRows,
    mcpGrants, mcpClients, mcpServers, appTokens, connections,
    storage, assetRows, miroImports,
    errors7, errorsByRoute, recentErrors, mcpServerErrors,
    methods, focus, onboarding, recent, perPerson,
  ] = await Promise.all([
    db.user.count(), db.user.count({ where: { emailVerifiedAt: { not: null } } }), db.workspace.count(), db.board.count(),
    db.folder.count(), db.team.count(), db.comment.count(), db.chatMessage.count(), db.boardTemplate.count(), db.boardVersion.count(),
    db.invite.aggregate({ _sum: { uses: true } }),
    weekly("User"), weekly("Board"), weekly("Workspace"),
    db.$queryRaw<{ d1: bigint; d7: bigint; d30: bigint }[]>(Prisma.sql`
      SELECT count(DISTINCT "userId") FILTER (WHERE day >= current_date) AS d1,
             count(DISTINCT "userId") FILTER (WHERE day >= current_date - 6) AS d7,
             count(DISTINCT "userId") AS d30
      FROM "ActiveDay" WHERE day >= current_date - 29`),
    db.$queryRaw<{ day: Date; c: bigint }[]>(Prisma.sql`
      SELECT day, count(*) AS c FROM "ActiveDay" WHERE day >= current_date - 29 GROUP BY day`),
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
      SELECT kind, count(*) AS c, count(DISTINCT "userId") AS u FROM "UsageEvent" WHERE "createdAt" >= now() - interval '30 days' GROUP BY kind`),
    db.$queryRaw<{ kind: string; provider: string; own: boolean; c: bigint; images: bigint; credits: bigint | null; cents: bigint | null; u: bigint }[]>(Prisma.sql`
      SELECT kind, provider, own, count(*) AS c, sum(images) AS images, sum(credits) AS credits, sum(cents) AS cents, count(DISTINCT "userId") AS u
      FROM "RenderUse" WHERE "createdAt" >= now() - interval '30 days' GROUP BY kind, provider, own`),
    db.$queryRaw<{ active: bigint; users: bigint; used7: bigint; total: bigint }[]>(Prisma.sql`
      SELECT count(*) FILTER (WHERE "refreshExpiresAt" > now()) AS active,
             count(DISTINCT "userId") FILTER (WHERE "refreshExpiresAt" > now()) AS users,
             count(*) FILTER (WHERE "lastUsedAt" >= now() - interval '7 days') AS used7, count(*) AS total FROM "McpGrant"`),
    db.$queryRaw<{ name: string; c: bigint; u: bigint; last: Date | null }[]>(Prisma.sql`
      SELECT c.name, count(g.id) AS c, count(DISTINCT g."userId") AS u, max(g."lastUsedAt") AS last
      FROM "McpGrant" g JOIN "McpClient" c ON c.id = g."clientId" WHERE g."refreshExpiresAt" > now() GROUP BY c.name ORDER BY 2 DESC LIMIT 10`),
    db.$queryRaw<{ total: bigint; enabled: bigint; failing: bigint; ws: bigint }[]>(Prisma.sql`
      SELECT count(*) AS total, count(*) FILTER (WHERE enabled) AS enabled, count(*) FILTER (WHERE "lastError" IS NOT NULL) AS failing,
             count(DISTINCT "workspaceId") AS ws FROM "McpServer"`),
    db.$queryRaw<{ app: string; c: bigint; used7: bigint }[]>(Prisma.sql`
      SELECT app, count(*) AS c, count(*) FILTER (WHERE "lastUsedAt" >= now() - interval '7 days') AS used7 FROM "AppToken" GROUP BY app`),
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
    db.$queryRaw<{ ws: bigint; ws30: bigint; board: bigint; board30: bigint }[]>(Prisma.sql`
      SELECT count(*) FILTER (WHERE action = 'board.created' AND details->>'importedFrom' = 'miro') AS ws,
             count(*) FILTER (WHERE action = 'board.created' AND details->>'importedFrom' = 'miro' AND "createdAt" >= now() - interval '30 days') AS ws30,
             (SELECT count(*) FROM "UsageEvent" WHERE kind = 'miro.board_import') AS board,
             (SELECT count(*) FROM "UsageEvent" WHERE kind = 'miro.board_import' AND "createdAt" >= now() - interval '30 days') AS board30
      FROM "AuditEvent" WHERE action = 'board.created'`),
    db.errorEvent.count({ where: { createdAt: { gte: since(7) } } }),
    db.$queryRaw<{ route: string; c: bigint; last: Date }[]>(Prisma.sql`
      SELECT route, count(*) AS c, max("createdAt") AS last FROM "ErrorEvent" WHERE "createdAt" >= now() - interval '7 days'
      GROUP BY route ORDER BY 2 DESC LIMIT 10`),
    db.errorEvent.findMany({ orderBy: { createdAt: "desc" }, take: 15 }),
    db.mcpServer.count({ where: { lastError: { not: null } } }),
    db.$queryRaw<{ m: string; c: bigint }[]>(Prisma.sql`
      SELECT CASE WHEN EXISTS (SELECT 1 FROM "Identity" i WHERE i."userId" = u.id AND i.provider = 'google') THEN 'Google'
                  WHEN EXISTS (SELECT 1 FROM "Identity" i WHERE i."userId" = u.id AND i.provider LIKE 'sso:%') THEN 'SSO'
                  ELSE 'Email & password' END AS m, count(*) AS c FROM "User" u GROUP BY 1 ORDER BY 2 DESC`),
    db.$queryRaw<{ f: string | null; c: bigint }[]>(Prisma.sql`SELECT "designFocus" AS f, count(*) AS c FROM "User" GROUP BY 1 ORDER BY 2 DESC`),
    db.$queryRaw<{ o: string; c: bigint }[]>(Prisma.sql`SELECT onboarding AS o, count(*) AS c FROM "User" GROUP BY 1 ORDER BY 2 DESC`),
    db.user.findMany({
      orderBy: sort === "new" ? { createdAt: "desc" } : [{ lastSeenAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: 50,
      select: {
        id: true, name: true, email: true, createdAt: true, lastSeenAt: true, emailVerifiedAt: true, designFocus: true,
        identities: { select: { provider: true } },
        _count: { select: { memberships: true, boards: true, mcpGrants: true } },
      },
    }),
    storageByPerson(),
  ]);

  const activeBy = new Map(activeSeries.map((r) => [r.day.toISOString().slice(0, 10), n(r.c)]));
  const daily: Point[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now - i * day).toISOString().slice(0, 10);
    daily.push({ t: d, v: activeBy.get(d) ?? 0 });
  }
  const bpw = boardsPerWs.map((r) => n(r.c));
  const mpw = membersPerWs.map((r) => n(r.c));
  const items = itemCounts.filter((r) => r.c != null).map((r) => n(r.c));
  const usageBy = (prefix: string): Row[] =>
    usage30.filter((r) => r.kind.startsWith(prefix)).map((r) => ({ label: r.kind.slice(prefix.length), v: n(r.c), extra: `${n(r.u)} people` }))
      .sort((a, b) => b.v - a.v);

  return {
    totals: {
      users, verified, workspaces, boards, folders, teams, comments, chatMessages, templates, versions,
      invitesAccepted: invitesAccepted._sum.uses ?? 0,
    },
    weekly: { signups: signupsWeekly, boards: boardsWeekly, workspaces: workspacesWeekly },
    active: {
      d1: n(dauRows[0]?.d1), d7: n(dauRows[0]?.d7), d30: n(dauRows[0]?.d30),
      seen: { d1: n(seenFallback[0]?.d1), d7: n(seenFallback[0]?.d7), d30: n(seenFallback[0]?.d30) },
      daily,
    },
    workspaces: {
      boards: { ...spread(bpw), buckets: buckets(bpw, [0, 1, 2, 6, 21]) },
      members: { ...spread(mpw), buckets: buckets(mpw, [1, 2, 3, 6, 21]) },
    },
    items: { counted: items.length, ...spread(items), buckets: buckets(items, [0, 1, 11, 51, 201, 1001]) },
    plugins: {
      opens: usageBy("plugin."),
      pinned: pinned.map((r) => ({ label: r.p, v: n(r.c) })).sort((a, b) => b.v - a.v),
      removed: removed.map((r) => ({ label: r.p, v: n(r.c) })).sort((a, b) => b.v - a.v),
    },
    ai: {
      assist: usageBy("ai."),
      renders: renderRows.map((r) => ({
        kind: r.kind, provider: r.provider, own: r.own, requests: n(r.c), images: n(r.images),
        credits: r.credits == null ? null : n(r.credits), cents: r.cents == null ? null : n(r.cents), people: n(r.u),
      })).sort((a, b) => b.requests - a.requests),
    },
    mcp: {
      grants: { active: n(mcpGrants[0]?.active), users: n(mcpGrants[0]?.users), used7: n(mcpGrants[0]?.used7), total: n(mcpGrants[0]?.total) },
      clients: mcpClients.map((r) => ({ name: r.name, grants: n(r.c), people: n(r.u), last: r.last })),
      servers: { total: n(mcpServers[0]?.total), enabled: n(mcpServers[0]?.enabled), failing: n(mcpServers[0]?.failing), workspaces: n(mcpServers[0]?.ws) },
      apps: appTokens.map((r) => ({ label: r.app, v: n(r.c), extra: `${n(r.used7)} used this week` })),
    },
    connections: Object.fromEntries(Object.entries(connections[0] ?? {}).map(([k, v]) => [k, n(v)])) as Record<string, number>,
    storage: {
      dbTotal: n((await db.$queryRaw<{ b: bigint }[]>(Prisma.sql`SELECT pg_database_size(current_database()) AS b`))[0]?.b),
      tables: storage.map((r) => ({ label: r.t, v: n(r.b) })),
      assets: assetRows.map((r) => ({ label: r.storage, count: n(r.c), bytes: n(r.b) })),
      perPerson: summarizeStorage(perPerson),
    },
    miro: { workspaceImports: n(miroImports[0]?.ws), workspaceImports30: n(miroImports[0]?.ws30), boardImports: n(miroImports[0]?.board), boardImports30: n(miroImports[0]?.board30) },
    errors: {
      last7: errors7,
      byRoute: errorsByRoute.map((r) => ({ label: r.route, v: n(r.c), last: r.last })),
      recent: recentErrors,
      mcpServersFailing: mcpServerErrors,
    },
    people: {
      methods: methods.map((r) => ({ label: r.m, v: n(r.c) })),
      focus: focus.map((r) => ({ label: r.f ?? "Not said", v: n(r.c) })),
      onboarding: onboarding.map((r) => ({ label: r.o, v: n(r.c) })),
    },
    recent: recent.map((u) => ({
      id: u.id, name: u.name, email: u.email, createdAt: u.createdAt, lastSeenAt: u.lastSeenAt, verified: !!u.emailVerifiedAt,
      focus: u.designFocus,
      via: u.identities.some((i) => i.provider === "google") ? "Google" : u.identities.some((i) => i.provider.startsWith("sso:")) ? "SSO" : "Email",
      workspaces: u._count.memberships, boards: u._count.boards, ai: u._count.mcpGrants,
    })),
  };
}

export type AdminStats = Awaited<ReturnType<typeof loadAdminStats>>;
