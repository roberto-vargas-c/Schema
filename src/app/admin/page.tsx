import Link from "next/link";
import { requireSuperAdmin } from "@/lib/superAdminGuard";
import { firstAccountDay, loadAdminStats, type Metric } from "@/lib/adminStats";
import { isoDay, parseRange, rangeDays } from "@/lib/adminRange";
import { ago, bytes, dec, fmt } from "@/lib/adminFormat";
import { DB_USD_PER_GB, R2_USD_PER_GB, costOf, dbBytesOf, usd } from "@/lib/storageCost";
import { Bars, Card, Section, SimpleTable, Tile } from "@/components/admin/ui";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { RangePicker } from "@/components/admin/RangePicker";
import { TimeChart } from "@/components/admin/TimeChart";
import { PeopleTable, WorkspacesTable } from "@/components/admin/AdminTables";

/**
 * The super-admin stats page: how many people use Schema and how, for a range picked at the top. Linked from nowhere, and
 * "Not found" for everyone but the accounts in SUPER_ADMIN_EMAILS (src/lib/superAdmin.ts). Read live from the database on every
 * visit; no outside analytics. People and workspaces open their own pages (/admin/people/<id>, /admin/workspaces/<id>).
 * English only, on purpose: it is for whoever runs the site.
 */

export const dynamic = "force-dynamic";

const NAV = [
  { id: "overview", label: "Overview" }, { id: "trends", label: "Trends" }, { id: "people", label: "People" },
  { id: "workspaces", label: "Workspaces" }, { id: "features", label: "Plug-ins & AI" }, { id: "connections", label: "Connections" },
  { id: "storage", label: "Storage" }, { id: "errors", label: "Errors" },
];

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  await requireSuperAdmin();
  const r = parseRange(await searchParams, new Date(), await firstAccountDay());
  const s = await loadAdminStats(r);
  const t = s.totals, c = s.connections, pp = s.storage.perPerson;
  const m = Object.fromEntries(s.metrics.map((x) => [x.key, x])) as Record<Metric["key"], Metric>;
  const days = rangeDays(r);
  const all = r.key === "all";
  const before = all ? undefined : `vs the ${fmt(days)} days before`;
  const lastDay = isoDay(new Date(r.to.getTime() - 86400_000));
  const metricTile = (k: Metric["key"], label: string, note = before) => (
    <Tile label={label} value={fmt(m[k].total)} now={all ? undefined : m[k].total} prev={all ? undefined : m[k].prevTotal} note={note} />
  );

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 pb-16 sm:px-6">
      <AdminHeader
        title="Schema stats"
        subtitle={<>{r.label} ({fmt(days)} days, by {r.bucket}) · live from the database · only super admins can see this</>}
        right={<RangePicker current={r.key} from={isoDay(r.from)} to={lastDay} />}
        nav={NAV}
      />

      <Section id="overview" title="Overview" note={all ? "Everything since the first account." : "What happened in the range, compared with the same length of time just before."}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {metricTile("signups", "New people")}
          {metricTile("active", "Active people", `${t.users ? Math.round((m.active.total / t.users) * 100) : 0}% of everyone`)}
          {metricTile("workspaces", "New workspaces")}
          {metricTile("boards", "New boards")}
          {metricTile("ai", "AI assist requests")}
          {metricTile("errors", "Server errors")}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
          <Tile label="People" value={fmt(t.users)} note={`${fmt(t.verified)} verified`} href="#people" />
          <Tile label="Today" value={fmt(s.active.d1 || s.active.seen.d1)} note="active" />
          <Tile label="7 days" value={fmt(s.active.d7 || s.active.seen.d7)} note="active" />
          <Tile label="30 days" value={fmt(s.active.d30 || s.active.seen.d30)} note="active" />
          <Tile label="Workspaces" value={fmt(t.workspaces)} href="#workspaces" />
          <Tile label="Boards" value={fmt(t.boards)} note={`${fmt(t.folders)} folders, ${fmt(t.teams)} teams`} />
          <Tile label="Templates" value={fmt(t.templates)} />
          <Tile label="Invites accepted" value={fmt(t.invitesAccepted)} />
        </div>
        <p className="text-xs text-slate-500">Schema has no paid plans yet, so there is nothing to split by plan. Active people, plug-in opens and AI assist are counted from Dec 9, 2026.</p>
      </Section>

      <Section id="trends" title="Trends" note="Pick a metric. Hover or use the arrow keys for each bucket; click a week or month to zoom in.">
        <TimeChart metrics={s.metrics} bucket={r.bucket} />
      </Section>

      <Section id="people" title="People" note="Everyone with an account. Search, filter, sort, export, or click a person for their page.">
        <div className="grid gap-3 md:grid-cols-3">
          <Bars title="Sign-in method" rows={s.people.methods} />
          <Bars title="Design focus" rows={s.people.focus} />
          <Bars title="Onboarding step" rows={s.people.onboarding} />
        </div>
        <PeopleTable rows={s.peopleTable} from={r.from.toISOString()} to={r.to.toISOString()} rangeLabel={r.label} />
      </Section>

      <Section id="workspaces" title="Workspaces and boards">
        <div className="grid gap-3 md:grid-cols-3">
          <Bars title={`Boards per workspace · median ${dec(s.workspaces.boards.median)}, avg ${dec(s.workspaces.boards.avg)}, max ${fmt(s.workspaces.boards.max)}`} rows={s.workspaces.boards.buckets} />
          <Bars title={`Members per workspace · median ${dec(s.workspaces.members.median)}, max ${fmt(s.workspaces.members.max)}`} rows={s.workspaces.members.buckets} />
          <Bars title={`Items per board · median ${dec(s.items.median)}, avg ${dec(s.items.avg)}, max ${fmt(s.items.max)}`} rows={s.items.buckets}
            empty="Counted when a board is next saved." />
        </div>
        <p className="text-xs text-slate-500">Items per board covers {fmt(s.items.counted)} of {fmt(t.boards)} boards: those saved since Dec 9, 2026, or with a saved version.</p>
        <WorkspacesTable rows={s.workspaceTable} rangeLabel={r.label} />
      </Section>

      <Section id="features" title="Plug-ins and AI" note={`${r.label}, except what is pinned and removed now.`}>
        <div className="grid gap-3 md:grid-cols-3">
          <Bars title="Plug-ins opened" rows={s.plugins.opens} empty="No plug-in opened in this range." />
          <Bars title="Pinned to the toolbar (people)" rows={s.plugins.pinned} />
          <Bars title="Removed by a workspace" rows={s.plugins.removed} empty="No workspace removed a plug-in." />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Bars title="AI assist requests" rows={s.ai.assist} empty="None in this range." />
          <Card title="AI render">
            <SimpleTable head={["Kind", "Service", "Key", "Requests", "Images", "Est. cost", "People"]} right={[3, 4, 5, 6]} empty="No renders in this range."
              rows={s.ai.renders.map((x) => [x.kind, x.provider, x.own ? "Their own" : "Server's", fmt(x.requests), fmt(x.images),
                x.cents != null ? `$${(x.cents / 100).toFixed(2)}` : x.credits != null ? `${fmt(x.credits)} cr` : "–", fmt(x.people)])} />
          </Card>
        </div>
      </Section>

      <Section id="connections" title="MCP and connected apps">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="AI assistants connected" value={fmt(s.mcp.grants.active)} note={`${fmt(s.mcp.grants.users)} people · ${fmt(s.mcp.grants.used)} used in range`} />
          <Tile label="Workspace MCP servers" value={fmt(s.mcp.servers.total)} note={`${fmt(s.mcp.servers.enabled)} on · ${fmt(s.mcp.servers.failing)} failing · ${fmt(s.mcp.servers.workspaces)} workspaces`} />
          <Tile label="Miro imports" value={fmt(m.miro.total)} now={all ? undefined : m.miro.total} prev={all ? undefined : m.miro.prevTotal} note={`in range · ${fmt(c.miro ?? 0)} people connected Miro`} />
          <Tile label="Google Calendar" value={fmt(c.gcal ?? 0)} note="people connected" />
          <Tile label="Keystone" value={fmt(c.keystone ?? 0)} note="people connected" />
          <Tile label="Magnific" value={fmt(c.magnific ?? 0)} note="own keys" />
          <Tile label="Movies (TMDB)" value={fmt(c.movies ?? 0)} note="own keys" />
          <Tile label="SSO / domains" value={`${fmt(c.sso ?? 0)} / ${fmt(c.domains ?? 0)}`} note="SSO on · verified domains" />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Card title="AI assistants using Schema's MCP server">
            <SimpleTable head={["Assistant", "Connections", "People", "Last used"]} right={[1, 2, 3]} empty="None connected."
              rows={s.mcp.clients.map((x) => [x.name, fmt(x.grants), fmt(x.people), ago(x.last)])} />
          </Card>
          <Bars title="Apps connected to Schema accounts" rows={s.mcp.apps} empty="No apps connected." />
        </div>
      </Section>

      <Section id="storage" title="Storage"
        note={`Monthly cost at list prices: Postgres at $${DB_USD_PER_GB} per GB, R2 at $${R2_USD_PER_GB} per GB, before either free allowance. A board, its version history and its files count for whoever created it.`}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="Database" value={bytes(s.storage.dbTotal)} note="Postgres, everything included" />
          {s.storage.assets.map((a) => (
            <Tile key={a.label} label={a.label === "r2" ? "Files in R2" : "Files in Postgres"} value={bytes(a.bytes)} note={`${fmt(a.count)} files`} />
          ))}
          <Tile label="Everyone" value={`${usd(pp.usd)} / month`} note={`average ${usd(pp.avgUsd)}, middle ${usd(pp.medianUsd)} a person`} />
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <Bars title="Largest tables (with indexes)" rows={s.storage.tables} format={bytes} />
          <Bars title="Where Postgres bytes go" format={bytes} rows={[
            { label: "Version history", v: pp.parts.versions }, { label: "Boards", v: pp.parts.boards },
            { label: "Files and previews", v: pp.parts.dbFiles }, { label: "Avatars, voice notes", v: pp.parts.other },
          ].sort((a, b) => b.v - a.v)} />
          <Bars title="Who keeps the most (a month)" format={usd} empty="Nobody keeps anything yet."
            rows={pp.top.slice(0, 8).map((u) => ({ label: u.name, v: costOf(u), extra: bytes(dbBytesOf(u) + u.r2Bytes), href: `/admin/people/${u.id}` }))} />
        </div>
      </Section>

      <Section id="errors" title="Errors" note={`Server errors in the range, by route. Kept 30 days; Cloudflare's logs have the full details.`}>
        <div className="grid gap-3 md:grid-cols-2">
          <Bars title={`By route · ${fmt(m.errors.total)} in all · ${fmt(s.errors.mcpServersFailing)} MCP servers failing their check`}
            rows={s.errors.byRoute.map((x) => ({ label: x.label, v: x.v, extra: ago(x.last) }))} empty="No errors. 🎉" />
          <Card title="Latest">
            {s.errors.recent.length === 0 ? <p className="text-sm text-slate-500">No errors.</p> : (
              <ul className="space-y-2 text-sm">
                {s.errors.recent.map((e) => (
                  <li key={e.id}>
                    <div className="flex justify-between gap-2 text-xs text-slate-500"><span className="font-mono">{e.method ?? ""} {e.route}</span><span title={e.at}>{ago(e.at)}</span></div>
                    <div className="break-words font-mono text-xs">{e.message}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </Section>

      <p className="text-center text-xs text-slate-400"><Link href="/w" className="hover:text-slate-700">Back to my boards</Link></p>
    </div>
  );
}
