import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { AUDIT_LABELS } from "./audit";

/**
 * The drill-down pages of the super-admin stats page: one person (/admin/people/<id>) and one workspace (/admin/workspaces/<id>).
 * What they have and how they use Schema, never what is on their boards beyond titles and item counts.
 */

const n = (v: unknown) => (typeof v === "bigint" ? Number(v) : typeof v === "number" ? v : v == null ? 0 : Number(v));
const DAY = 86400_000;
/** The activity grid covers the last 53 weeks. */
const GRID_DAYS = 371;
const since = (days: number) => new Date(Date.now() - days * DAY);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const audits = (rows: { id: string; action: string; actorName: string; targetName: string | null; createdAt: Date; workspace?: { id: string; name: string } }[]) =>
  rows.map((e) => ({
    id: e.id, action: AUDIT_LABELS[e.action] ?? e.action, actor: e.actorName, target: e.targetName, at: e.createdAt.toISOString(),
    workspace: e.workspace ?? null,
  }));

/** Bytes kept by a set of boards: contents and previews, their history and files (as stored), and files in R2. */
async function boardStorage(where: Prisma.Sql) {
  const [r] = await db.$queryRaw<{ db_b: bigint; r2_b: bigint }[]>(Prisma.sql`
    WITH bo AS (SELECT id, content, preview FROM "Board" WHERE ${where})
    SELECT (SELECT coalesce(sum(coalesce(pg_column_size(content), 0) + coalesce(pg_column_size(preview), 0)), 0) FROM bo)
         + (SELECT coalesce(sum(pg_column_size(v.content)), 0) FROM "BoardVersion" v JOIN bo ON bo.id = v."boardId")
         + (SELECT coalesce(sum(coalesce(pg_column_size(a.data), 0) + coalesce(pg_column_size(a.thumb), 0)), 0) FROM "Asset" a JOIN bo ON bo.id = a."boardId") AS db_b,
           (SELECT coalesce(sum(a.size), 0) FROM "Asset" a JOIN bo ON bo.id = a."boardId" WHERE a.storage = 'r2') AS r2_b`);
  return { db: n(r?.db_b), r2: n(r?.r2_b) };
}

export async function loadPerson(id: string) {
  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true, name: true, email: true, createdAt: true, lastSeenAt: true, emailVerifiedAt: true, designFocus: true, onboarding: true,
      pinnedPlugins: true, avatarVersion: true, avatarMime: true, color: true,
      identities: { select: { provider: true, createdAt: true } },
      memberships: { select: { role: true, restricted: true, createdAt: true, workspace: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } },
      teamMembers: { select: { id: true } },
      miro: { select: { teamName: true, createdAt: true } },
      googleCalendar: { select: { createdAt: true } },
      keystone: { select: { accountName: true, createdAt: true } },
      magnific: { select: { createdAt: true } },
      movieKeys: { select: { createdAt: true } },
      appTokens: { select: { app: true, createdAt: true, lastUsedAt: true } },
      mcpGrants: { select: { createdAt: true, lastUsedAt: true, refreshExpiresAt: true, client: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
      _count: { select: { comments: true, chatMessages: true, boards: true, invitesSent: true, stars: true } },
    },
  });
  if (!user) return null;
  const [boards, days, usage, renders, events, storage] = await Promise.all([
    db.board.findMany({
      where: { createdById: id }, orderBy: { updatedAt: "desc" }, take: 200,
      select: { id: true, title: true, itemCount: true, createdAt: true, updatedAt: true, visibility: true, workspace: { select: { id: true, name: true } } },
    }),
    db.activeDay.findMany({ where: { userId: id, day: { gte: since(GRID_DAYS) } }, select: { day: true } }),
    db.$queryRaw<{ kind: string; c: bigint; last: Date }[]>(Prisma.sql`
      SELECT kind, count(*) AS c, max("createdAt") AS last FROM "UsageEvent" WHERE "userId" = ${id} GROUP BY kind ORDER BY 2 DESC`),
    db.$queryRaw<{ kind: string; c: bigint; images: bigint; credits: bigint | null; cents: bigint | null }[]>(Prisma.sql`
      SELECT kind, count(*) AS c, sum(images) AS images, sum(credits) AS credits, sum(cents) AS cents FROM "RenderUse" WHERE "userId" = ${id}
      GROUP BY kind ORDER BY 2 DESC`),
    db.auditEvent.findMany({
      where: { actorId: id }, orderBy: { createdAt: "desc" }, take: 25,
      select: { id: true, action: true, actorName: true, targetName: true, createdAt: true, workspace: { select: { id: true, name: true } } },
    }),
    boardStorage(Prisma.sql`"createdById" = ${id}`),
  ]);
  return {
    ...user,
    via: user.identities.some((i) => i.provider === "google") ? "Google" : user.identities.some((i) => i.provider.startsWith("sso:")) ? "SSO" : "Email",
    boards,
    activeDays: days.map((d) => ({ t: isoDay(d.day), v: 1 })),
    usage: usage.map((u) => ({ label: u.kind, v: n(u.c), extra: `last ${isoDay(u.last)}` })),
    renders: renders.map((r) => ({ kind: r.kind, requests: n(r.c), images: n(r.images), credits: r.credits == null ? null : n(r.credits), cents: r.cents == null ? null : n(r.cents) })),
    events: audits(events),
    storage,
  };
}

export async function loadWorkspace(id: string) {
  const ws = await db.workspace.findUnique({
    where: { id },
    select: {
      id: true, name: true, createdAt: true, removedPlugins: true,
      sso: { select: { enabled: true, enforce: true, issuer: true } },
      domains: { select: { domain: true, verifiedAt: true, autoJoin: true } },
      members: {
        select: { role: true, restricted: true, createdAt: true, user: { select: { id: true, name: true, email: true, lastSeenAt: true, color: true, avatarMime: true, avatarVersion: true } } },
        orderBy: { createdAt: "asc" },
      },
      mcp: { select: { id: true, name: true, url: true, enabled: true, lastError: true, checkedAt: true, tools: true } },
      _count: { select: { boards: true, folders: true, teams: true, templates: true, invites: true } },
    },
  });
  if (!ws) return null;
  const [boards, days, events, storage, usage] = await Promise.all([
    db.board.findMany({
      where: { workspaceId: id }, orderBy: { updatedAt: "desc" }, take: 300,
      select: {
        id: true, title: true, itemCount: true, createdAt: true, updatedAt: true, visibility: true, linkAccess: true,
        createdBy: { select: { id: true, name: true } }, folder: { select: { name: true } },
        _count: { select: { comments: true, versions: true, assets: true } },
      },
    }),
    db.$queryRaw<{ day: Date; c: bigint }[]>(Prisma.sql`
      SELECT ad.day, count(DISTINCT ad."userId") AS c FROM "ActiveDay" ad JOIN "WorkspaceMember" wm ON wm."userId" = ad."userId"
      WHERE wm."workspaceId" = ${id} AND ad.day >= current_date - ${Prisma.raw(String(GRID_DAYS))} GROUP BY ad.day`),
    db.auditEvent.findMany({
      where: { workspaceId: id }, orderBy: { createdAt: "desc" }, take: 25,
      select: { id: true, action: true, actorName: true, targetName: true, createdAt: true },
    }),
    boardStorage(Prisma.sql`"workspaceId" = ${id}`),
    // What its members used in the last 90 days. A person in several workspaces counts in each.
    db.$queryRaw<{ kind: string; c: bigint; u: bigint }[]>(Prisma.sql`
      SELECT e.kind, count(*) AS c, count(DISTINCT e."userId") AS u FROM "UsageEvent" e JOIN "WorkspaceMember" wm ON wm."userId" = e."userId"
      WHERE wm."workspaceId" = ${id} AND e."createdAt" >= now() - interval '90 days' GROUP BY e.kind ORDER BY 2 DESC`),
  ]);
  return {
    ...ws,
    mcp: ws.mcp.map((s) => ({ ...s, host: (() => { try { return new URL(s.url).host; } catch { return s.url; } })() })),
    boards,
    activeDays: days.map((d) => ({ t: isoDay(d.day), v: n(d.c) })),
    events: audits(events),
    storage,
    usage: usage.map((u) => ({ label: u.kind, v: n(u.c), extra: `${n(u.u)} people` })),
  };
}
