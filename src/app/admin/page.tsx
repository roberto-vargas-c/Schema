import { requireSuperAdmin } from "@/lib/superAdminGuard";
import { firstAccountDay, loadAdminStats, type AdminStats, type Metric } from "@/lib/adminStats";
import { adminHref, isoDay, parseRange, parseView, rangeDays, rangeQuery, type AdminRange } from "@/lib/adminRange";
import { ago, bytes, dec, fmt } from "@/lib/adminFormat";
import { DB_USD_PER_GB, R2_USD_PER_GB, costOf, dbBytesOf, usd } from "@/lib/storageCost";
import { Bars, DefList, Footnote, Kpi, Panel, PanelLink, PersonLine, SimpleTable, Stat } from "@/components/admin/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { RangePicker } from "@/components/admin/RangePicker";
import { TimeChart } from "@/components/admin/TimeChart";
import { PeopleTable, WorkspacesTable } from "@/components/admin/AdminTables";
import { AdminsView } from "@/components/admin/AdminsView";

/**
 * The super-admin stats page: how many people use Schema and how, for a range picked at the top, in views picked in the
 * sidebar (?view=). Linked in the app sidebar for super admins only, and "Not found" for everyone else (src/lib/superAdmin.ts).
 * Read live from the database on every visit; no outside analytics. People and workspaces open their own pages
 * (/admin/people/<id>, /admin/workspaces/<id>). English only, on purpose: it is for whoever runs the site.
 */

export const dynamic = "force-dynamic";

type Ctx = { s: AdminStats; r: AdminRange; m: Record<Metric["key"], Metric>; range: string; cmp: boolean };

const TITLES = {
  overview: "Overview", people: "People", workspaces: "Workspaces", features: "Features", storage: "Storage", health: "Health", admins: "Admins",
} as const;

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string; view?: string }> }) {
  const me = await requireSuperAdmin();
  const sp = await searchParams;
  const view = parseView(sp.view);
  if (view === "admins") {
    return (
      <AdminShell view={view} title={TITLES[view]} subtitle="Who can open these stats pages">
        <AdminsView role={me.superAdminRole} />
      </AdminShell>
    );
  }
  const r = parseRange(sp, new Date(), await firstAccountDay());
  const s = await loadAdminStats(r);
  const range = rangeQuery({ key: r.key, from: isoDay(r.from), to: isoDay(new Date(r.to.getTime() - 86400_000)) });
  const ctx: Ctx = { s, r, range, cmp: r.key !== "all", m: Object.fromEntries(s.metrics.map((x) => [x.key, x])) as Ctx["m"] };

  return (
    <AdminShell view={view} range={range} title={TITLES[view]}
      subtitle={<>{r.label} · {fmt(rangeDays(r))} days, by {r.bucket}{r.key !== "all" ? " · compared with the period before" : ""}</>}
      actions={<RangePicker view={view} current={r.key} from={isoDay(r.from)} to={isoDay(new Date(r.to.getTime() - 86400_000))} />}>
      {view === "overview" && <Overview {...ctx} />}
      {view === "people" && <People {...ctx} />}
      {view === "workspaces" && <Workspaces {...ctx} />}
      {view === "features" && <Features {...ctx} />}
      {view === "storage" && <Storage {...ctx} />}
      {view === "health" && <Health {...ctx} />}
    </AdminShell>
  );
}

/** A headline metric over the range, with its trend and change. */
function MetricKpi({ c, k, label, foot, href, invert }: { c: Ctx; k: Metric["key"]; label: string; foot?: React.ReactNode; href?: string; invert?: boolean }) {
  const x = c.m[k];
  return <Kpi label={label} value={fmt(x.total)} now={c.cmp ? x.total : undefined} prev={c.cmp ? x.prevTotal : undefined}
    trend={x.points.map((p) => p.v)} foot={foot} href={href} invert={invert} />;
}

function Overview(c: Ctx) {
  const { s, m, range } = c, t = s.totals;
  const uses = ["ai", "plugins", "renders"].map((k) => c.m[k as Metric["key"]]);
  const usesTrend = uses[0].points.map((_, i) => uses.reduce((a, u) => a + u.points[i].v, 0));
  const newest = [...s.peopleTable].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  const busiest = [...s.workspaceTable].sort((a, b) => b.active - a.active || b.boards - a.boards).slice(0, 6);
  const activeNow = (k: "d1" | "d7" | "d30") => s.active[k] || s.active.seen[k];
  const featureTotal = uses.reduce((a, u) => a + u.total, 0), featurePrev = uses.reduce((a, u) => a + u.prevTotal, 0);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <MetricKpi c={c} k="signups" label="New people" href={adminHref("people", range)} foot={<>{fmt(t.users)} people in all · {fmt(t.verified)} verified</>} />
        <MetricKpi c={c} k="active" label="Active people" href={adminHref("people", range)} foot={<>{t.users ? Math.round((m.active.total / t.users) * 100) : 0}% of everyone</>} />
        <MetricKpi c={c} k="boards" label="Boards created" href={adminHref("workspaces", range)} foot={<>{fmt(t.boards)} boards in {fmt(t.workspaces)} workspaces</>} />
        <Kpi label="Plug-in and AI uses" value={fmt(featureTotal)} now={c.cmp ? featureTotal : undefined} prev={c.cmp ? featurePrev : undefined} trend={usesTrend}
          href={adminHref("features", range)} foot={<>{fmt(m.plugins.total)} plug-in opens · {fmt(m.ai.total + m.renders.total)} AI</>} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2"><TimeChart metrics={s.metrics} bucket={c.r.bucket} /></div>
        <div className="grid gap-4">
          <Panel title="Active right now" note="Different people who used Schema while signed in.">
            <div className="grid grid-cols-3 gap-3">
              <Stat label="Today" value={fmt(activeNow("d1"))} />
              <Stat label="7 days" value={fmt(activeNow("d7"))} />
              <Stat label="30 days" value={fmt(activeNow("d30"))} />
            </div>
          </Panel>
          <Panel title="Feature adoption" note="Share of active people who used each, in the range.">
            <Bars rows={s.adoption} of={Math.max(m.active.total, ...s.adoption.map((a) => a.v))} />
          </Panel>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Newest people" action={<PanelLink href={adminHref("people", range)}>All people</PanelLink>}>
          <div className="space-y-0.5">
            {newest.map((u) => <PersonLine key={u.id} {...u} sub={u.focus ? `${u.focus} · via ${u.via}` : `via ${u.via}`} right={ago(u.createdAt)} />)}
          </div>
        </Panel>
        <Panel title="Most active workspaces" note="By members active in the range." action={<PanelLink href={adminHref("workspaces", range)}>All workspaces</PanelLink>}>
          <Bars rows={busiest.map((w) => ({ label: w.name, v: w.active, extra: `of ${fmt(w.members)} · ${fmt(w.boards)} boards`, href: `/admin/workspaces/${w.id}` }))}
            empty="No workspace was active in this range." max={Math.max(1, ...busiest.map((w) => w.members))} />
        </Panel>
        <Panel title="Totals">
          <DefList rows={[
            ["People", fmt(t.users)], ["Workspaces", fmt(t.workspaces)], ["Boards", fmt(t.boards)], ["Folders", fmt(t.folders)],
            ["Teams", fmt(t.teams)], ["Templates saved", fmt(t.templates)], ["Invites accepted", fmt(t.invitesAccepted)],
            ["Server errors in range", <a key="e" href={adminHref("health", range)} className={m.errors.total ? "text-rose-600 hover:underline" : ""}>{fmt(m.errors.total)}</a>],
          ]} />
        </Panel>
      </div>
      <Footnote>Schema has no paid plans yet, so there is nothing to split by plan. Active people, plug-in opens and AI assist are counted from Dec 9, 2026.</Footnote>
    </>
  );
}

function People(c: Ctx) {
  const { s, r, m } = c;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <MetricKpi c={c} k="signups" label="New people" />
        <MetricKpi c={c} k="active" label="Active people" />
        <Kpi label="People in all" value={fmt(s.totals.users)} foot={`${fmt(s.totals.verified)} verified`} />
        <Kpi label="Not seen in 30 days" value={fmt(s.peopleTable.filter((u) => !u.lastSeenAt || Date.now() - new Date(u.lastSeenAt).getTime() > 30 * 86400_000).length)}
          foot={`of ${fmt(s.totals.users)} people`} />
      </div>
      <Panel title="Who they are">
        <div className="grid gap-6 md:grid-cols-3 md:divide-x md:divide-slate-100">
          <div><h3 className="mb-3 text-xs font-medium text-slate-500">Sign-in method</h3><Bars rows={s.people.methods} /></div>
          <div className="md:pl-6"><h3 className="mb-3 text-xs font-medium text-slate-500">Design focus</h3><Bars rows={s.people.focus} /></div>
          <div className="md:pl-6"><h3 className="mb-3 text-xs font-medium text-slate-500">Onboarding step</h3><Bars rows={s.people.onboarding} /></div>
        </div>
      </Panel>
      <Panel title="Everyone" note={`Active days, feature uses and the filters are for ${r.label.toLowerCase()}. Click a person for their page.`} flush>
        <PeopleTable rows={s.peopleTable} from={r.from.toISOString()} to={r.to.toISOString()} />
      </Panel>
      {m.active.total === 0 && <Footnote>No active days in this range yet: they are counted from Dec 9, 2026.</Footnote>}
    </>
  );
}

function Workspaces(c: Ctx) {
  const { s } = c, w = s.workspaces;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <MetricKpi c={c} k="workspaces" label="New workspaces" foot={`${fmt(s.totals.workspaces)} in all`} />
        <MetricKpi c={c} k="boards" label="New boards" foot={`${fmt(s.totals.boards)} in all`} />
        <Kpi label="Active workspaces" value={fmt(s.workspaceTable.filter((x) => x.active > 0).length)} foot={`with a member active in the range, of ${fmt(s.totals.workspaces)}`} />
        <Kpi label="Shared workspaces" value={fmt(s.workspaceTable.filter((x) => x.members > 1).length)} foot="with two or more members" />
      </div>
      <Panel title="How they are used">
        <div className="grid gap-6 md:grid-cols-3 md:divide-x md:divide-slate-100">
          <div><h3 className="mb-3 text-xs font-medium text-slate-500">Boards per workspace · median {dec(w.boards.median)}, max {fmt(w.boards.max)}</h3><Bars rows={w.boards.buckets} /></div>
          <div className="md:pl-6"><h3 className="mb-3 text-xs font-medium text-slate-500">Members per workspace · median {dec(w.members.median)}, max {fmt(w.members.max)}</h3><Bars rows={w.members.buckets} /></div>
          <div className="md:pl-6"><h3 className="mb-3 text-xs font-medium text-slate-500">Items per board · median {dec(s.items.median)}, max {fmt(s.items.max)}</h3><Bars rows={s.items.buckets} empty="Counted when a board is next saved." /></div>
        </div>
      </Panel>
      <Panel title="Every workspace" note="Active members are for the range. Click a workspace for its members, boards and activity." flush>
        <WorkspacesTable rows={s.workspaceTable} />
      </Panel>
      <Footnote>Items per board covers {fmt(s.items.counted)} of {fmt(s.totals.boards)} boards: those saved since Dec 9, 2026, or with a saved version.</Footnote>
    </>
  );
}

function Features(c: Ctx) {
  const { s, m } = c, k = s.connections;
  const integrations: { label: string; v: number; extra?: string }[] = [
    { label: "Miro", v: k.miro ?? 0, extra: "people" }, { label: "Google Calendar", v: k.gcal ?? 0, extra: "people" },
    { label: "Keystone", v: k.keystone ?? 0, extra: "people" }, { label: "Magnific (own key)", v: k.magnific ?? 0, extra: "people" },
    { label: "Movies (own TMDB key)", v: k.movies ?? 0, extra: "people" }, { label: "Workspace MCP servers", v: s.mcp.servers.total, extra: `${fmt(s.mcp.servers.failing)} failing` },
    { label: "Single sign-on", v: k.sso ?? 0, extra: "workspaces" }, { label: "Verified domains", v: k.domains ?? 0, extra: "" },
    ...s.mcp.apps,
  ].sort((a, b) => b.v - a.v);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <MetricKpi c={c} k="plugins" label="Plug-in opens" />
        <MetricKpi c={c} k="ai" label="AI assist requests" />
        <MetricKpi c={c} k="renders" label="AI renders" />
        <MetricKpi c={c} k="miro" label="Miro imports" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Plug-ins opened" note="In the range."><Bars rows={s.plugins.opens} empty="No plug-in opened in this range." /></Panel>
        <Panel title="Pinned to the toolbar" note="People who pinned each, now."><Bars rows={s.plugins.pinned} /></Panel>
        <Panel title="AI assist" note="Requests in the range, by action."><Bars rows={s.ai.assist} empty="None in this range." /></Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="AI render" note="In the range, at estimated cost.">
          <SimpleTable head={["Kind", "Service", "Key", "Requests", "Images", "Est. cost", "People"]} right={[3, 4, 5, 6]} empty="No renders in this range."
            rows={s.ai.renders.map((x) => [x.kind, x.provider, x.own ? "Their own" : "Server's", fmt(x.requests), fmt(x.images),
              x.cents != null ? `$${(x.cents / 100).toFixed(2)}` : x.credits != null ? `${fmt(x.credits)} cr` : "–", fmt(x.people)])} />
        </Panel>
        <Panel title="AI assistants on Schema's MCP server" note={`${fmt(s.mcp.grants.active)} connected by ${fmt(s.mcp.grants.users)} people · ${fmt(s.mcp.grants.used)} used in the range`}>
          <SimpleTable head={["Assistant", "Connections", "People", "Last used"]} right={[1, 2, 3]} empty="None connected."
            rows={s.mcp.clients.map((x) => [x.name, fmt(x.grants), fmt(x.people), ago(x.last)])} />
        </Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Integrations" note="Connected now.">
          <DefList rows={integrations.map((x) => [x.label, <span key="v" className={x.v ? "" : "text-slate-400"}>{fmt(x.v)}{x.extra && <span className="ml-1 text-xs font-normal text-slate-400">{x.extra}</span>}</span>])} />
        </Panel>
        <Panel title="Plug-ins removed by a workspace" note="Now."><Bars rows={s.plugins.removed} empty="No workspace removed a plug-in." /></Panel>
      </div>
      {m.plugins.total + m.ai.total === 0 && <Footnote>Plug-in opens and AI assist are counted from Dec 9, 2026.</Footnote>}
    </>
  );
}

function Storage(c: Ctx) {
  const { s } = c, pp = s.storage.perPerson;
  const r2 = s.storage.assets.find((a) => a.label === "r2"), inDb = s.storage.assets.find((a) => a.label !== "r2");
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi label="Database" value={bytes(s.storage.dbTotal)} foot="Postgres, everything included" />
        <Kpi label="Files in R2" value={bytes(r2?.bytes ?? 0)} foot={`${fmt(r2?.count ?? 0)} files`} />
        <Kpi label="Files in Postgres" value={bytes(inDb?.bytes ?? 0)} foot={`${fmt(inDb?.count ?? 0)} files`} />
        <Kpi label="Storage cost" value={`${usd(pp.usd)}`} foot={<>a month · average {usd(pp.avgUsd)}, middle {usd(pp.medianUsd)} a person</>} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Where Postgres bytes go">
          <Bars format={bytes} rows={[
            { label: "Version history", v: pp.parts.versions }, { label: "Boards", v: pp.parts.boards },
            { label: "Files and previews", v: pp.parts.dbFiles }, { label: "Avatars, voice notes", v: pp.parts.other },
          ].sort((a, b) => b.v - a.v)} />
        </Panel>
        <Panel title="Largest tables" note="With indexes."><Bars rows={s.storage.tables} format={bytes} /></Panel>
        <Panel title="Who keeps the most" note="A month, at list prices.">
          <Bars format={usd} empty="Nobody keeps anything yet."
            rows={pp.top.slice(0, 8).map((u) => ({ label: u.name, v: costOf(u), extra: bytes(dbBytesOf(u) + u.r2Bytes), href: `/admin/people/${u.id}` }))} />
        </Panel>
      </div>
      <Footnote>Prices: Postgres at ${DB_USD_PER_GB} per GB, R2 at ${R2_USD_PER_GB} per GB a month, before either free allowance. A board, its version history and its files count for whoever created it.</Footnote>
    </>
  );
}

function Health(c: Ctx) {
  const { s, m } = c;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <MetricKpi c={c} k="errors" label="Server errors" invert />
        <Kpi label="Routes with errors" value={fmt(s.errors.byRoute.length)} foot="in the range" />
        <Kpi label="MCP servers failing" value={fmt(s.errors.mcpServersFailing)} foot={`of ${fmt(s.mcp.servers.total)} workspace servers`} />
        <Kpi label="Kept for" value="30 days" foot="Cloudflare's logs have the details" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="By route"><Bars rows={s.errors.byRoute.map((x) => ({ label: x.label, v: x.v, extra: ago(x.last) }))} empty="No errors in this range." /></Panel>
        <Panel title="Latest">
          {s.errors.recent.length === 0 ? <p className="py-2 text-sm text-slate-400">No errors in this range.</p> : (
            <ul className="divide-y divide-slate-100">
              {s.errors.recent.map((e) => (
                <li key={e.id} className="py-2 first:pt-0">
                  <div className="flex justify-between gap-2 text-xs text-slate-500"><span className="font-mono">{e.method ?? ""} {e.route}</span><span title={e.at}>{ago(e.at)}</span></div>
                  <div className="mt-0.5 break-words font-mono text-xs text-slate-800">{e.message}</div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      {m.errors.total === 0 && <Footnote>Nothing failed in this range.</Footnote>}
    </>
  );
}
