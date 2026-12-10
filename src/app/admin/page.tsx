import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { currentUser } from "@/lib/session";
import { isSuperAdmin } from "@/lib/superAdmin";
import { loadAdminStats, type Point, type RecentSort, type Row } from "@/lib/adminStats";
import { DB_USD_PER_GB, R2_USD_PER_GB, costOf, dbBytesOf, usd } from "@/lib/storageCost";

/**
 * The super-admin stats page: how many people use Schema and how. Linked from nowhere, and "Not found" for everyone but the
 * accounts in SUPER_ADMIN_EMAILS (src/lib/superAdmin.ts). Read live from the database on every visit; no outside analytics.
 * English only, on purpose: it is for whoever runs the site.
 */

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Stats", robots: { index: false, follow: false } };

const fmt = (v: number) => v.toLocaleString("en-US");
const dec = (v: number) => (v >= 10 ? Math.round(v).toLocaleString("en-US") : v.toFixed(1));
function bytes(b: number) {
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return `${b >= 10 || i === 0 ? Math.round(b) : b.toFixed(1)} ${u[i]}`;
}
function ago(d: Date | null) {
  if (!d) return "never";
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`;
  return d.toISOString().slice(0, 10);
}
const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {note && <div className="mt-0.5 text-xs text-slate-500">{note}</div>}
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {note && <p className="text-sm text-slate-500">{note}</p>}
      </div>
      {children}
    </section>
  );
}

/** One series of columns over time. Hover a column for its value (an SVG title, so it works without JavaScript). */
function Columns({ title, points, unit, wide }: { title: string; points: Point[]; unit: string; wide?: boolean }) {
  const W = wide ? 1400 : 600, H = 140, pad = 18, gap = 2;
  const max = Math.max(1, ...points.map((p) => p.v));
  const bw = (W - gap * (points.length - 1)) / points.length;
  const total = points.reduce((a, p) => a + p.v, 0);
  const last = points[points.length - 1];
  return (
    <figure className="card p-4">
      <figcaption className="mb-2 flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-xs text-slate-500 tabular-nums">{fmt(total)} in all · {fmt(last?.v ?? 0)} latest · peak {fmt(max)}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H + pad}`} className="h-auto w-full" role="img" aria-label={`${title}: ${points.map((p) => `${p.t} ${p.v}`).join(", ")}`}>
        <line x1={0} x2={W} y1={H} y2={H} className="stroke-slate-300" strokeWidth={1} />
        {points.map((p, i) => {
          const h = p.v ? Math.max(2, (p.v / max) * (H - 4)) : 0;
          const x = i * (bw + gap);
          return (
            <g key={p.t} className="group">
              <rect x={x} y={0} width={bw + gap} height={H} fill="transparent" />
              <rect x={x} y={H - h} width={bw} height={h} rx={Math.min(3, bw / 2)} className="fill-teal-600 group-hover:fill-teal-500" />
              <title>{`${shortDate(p.t)}: ${fmt(p.v)} ${unit}`}</title>
            </g>
          );
        })}
        <text x={0} y={H + 14} className="fill-slate-500" fontSize={11}>{points[0] ? shortDate(points[0].t) : ""}</text>
        <text x={W} y={H + 14} textAnchor="end" className="fill-slate-500" fontSize={11}>{last ? shortDate(last.t) : ""}</text>
      </svg>
    </figure>
  );
}

/** Labelled horizontal bars, for a breakdown. Values are written beside each bar. */
function Bars({ title, rows, format = fmt, empty = "Nothing yet." }: { title: string; rows: Row[]; format?: (v: number) => string; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  return (
    <div className="card p-4">
      <div className="mb-2 text-sm font-medium">{title}</div>
      {rows.length === 0 ? <p className="text-sm text-slate-500">{empty}</p> : (
        <ul className="space-y-1.5">
          {rows.map((r) => (
            <li key={r.label} className="grid grid-cols-[minmax(6rem,10rem)_1fr_auto] items-center gap-2 text-sm" title={`${r.label}: ${format(r.v)}${r.extra ? ` (${r.extra})` : ""}`}>
              <span className="truncate text-slate-600">{r.label}</span>
              <span className="h-2.5 rounded-full bg-slate-100"><span className="block h-full rounded-full bg-teal-600" style={{ width: `${(r.v / max) * 100}%` }} /></span>
              <span className="tabular-nums">{format(r.v)}{r.extra && <span className="ml-1 text-xs text-slate-500">· {r.extra}</span>}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ sort?: string }> }) {
  const user = await currentUser();
  if (!isSuperAdmin(user)) notFound();
  const sort: RecentSort = (await searchParams).sort === "new" ? "new" : "seen";
  const s = await loadAdminStats(sort);
  const t = s.totals;
  const c = s.connections;
  const pp = s.storage.perPerson;

  return (
    <div className="mx-auto max-w-6xl space-y-8 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">Schema stats</h1>
          <p className="text-sm text-slate-500">Only super admins can see this page. Live from the database, {new Date().toUTCString()}.</p>
        </div>
        <Link href="/w" className="btn-outline">Back to my boards</Link>
      </header>

      <Section title="Overview">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Tile label="People" value={fmt(t.users)} note={`${fmt(t.verified)} verified`} />
          <Tile label="Active today" value={fmt(s.active.d1 || s.active.seen.d1)} />
          <Tile label="Active this week" value={fmt(s.active.d7 || s.active.seen.d7)} />
          <Tile label="Active this month" value={fmt(s.active.d30 || s.active.seen.d30)} note={t.users ? `${Math.round(((s.active.d30 || s.active.seen.d30) / t.users) * 100)}% of people` : undefined} />
          <Tile label="Workspaces" value={fmt(t.workspaces)} />
          <Tile label="Boards" value={fmt(t.boards)} />
          <Tile label="Folders" value={fmt(t.folders)} />
          <Tile label="Teams" value={fmt(t.teams)} />
          <Tile label="Comments" value={fmt(t.comments)} />
          <Tile label="Chat messages" value={fmt(t.chatMessages)} />
          <Tile label="Templates saved" value={fmt(t.templates)} />
          <Tile label="Invites accepted" value={fmt(t.invitesAccepted)} />
        </div>
        <p className="text-xs text-slate-500">
          Plans: Schema has no paid tiers yet, so there is nothing to split by plan. Active people are counted from the day this page shipped;
          until a month has passed the tiles also fall back to each person&apos;s last visit.
        </p>
      </Section>

      <Section title="Growth" note="Per week, the last six months (UTC, weeks start on Monday).">
        <div className="grid gap-3 lg:grid-cols-3">
          <Columns title="Sign-ups" points={s.weekly.signups} unit="sign-ups" />
          <Columns title="Workspaces created" points={s.weekly.workspaces} unit="workspaces" />
          <Columns title="Boards created" points={s.weekly.boards} unit="boards" />
        </div>
      </Section>

      <Section title="Active people" note="People who opened Schema while signed in, per day for the last 30 days.">
        <Columns title="Daily active people" points={s.active.daily} unit="people" wide />
      </Section>

      <Section title="Workspaces and boards">
        <div className="grid gap-3 md:grid-cols-3">
          <Bars title={`Boards per workspace · median ${dec(s.workspaces.boards.median)}, avg ${dec(s.workspaces.boards.avg)}, max ${fmt(s.workspaces.boards.max)}`} rows={s.workspaces.boards.buckets} />
          <Bars title={`Members per workspace · median ${dec(s.workspaces.members.median)}, max ${fmt(s.workspaces.members.max)}`} rows={s.workspaces.members.buckets} />
          <Bars title={`Items per board · median ${dec(s.items.median)}, avg ${dec(s.items.avg)}, max ${fmt(s.items.max)}`} rows={s.items.buckets}
            empty="Counted when a board is next saved." />
        </div>
        <p className="text-xs text-slate-500">Items per board covers {fmt(s.items.counted)} of {fmt(t.boards)} boards: those saved since this page shipped, or with a saved version.</p>
      </Section>

      <Section title="People" note="How they signed up, what they said they design, and where they are in onboarding.">
        <div className="grid gap-3 md:grid-cols-3">
          <Bars title="Sign-in method" rows={s.people.methods} />
          <Bars title="Design focus" rows={s.people.focus} />
          <Bars title="Onboarding step" rows={s.people.onboarding} />
        </div>
      </Section>

      <Section title="Plug-ins" note="Opens in the last 30 days are counted from the day this page shipped.">
        <div className="grid gap-3 md:grid-cols-3">
          <Bars title="Opened, last 30 days" rows={s.plugins.opens} />
          <Bars title="Pinned to the toolbar (people)" rows={s.plugins.pinned} />
          <Bars title="Removed by a workspace" rows={s.plugins.removed} empty="No workspace removed a plug-in." />
        </div>
      </Section>

      <Section title="AI" note="The last 30 days.">
        <div className="grid gap-3 md:grid-cols-2">
          <Bars title="AI assist requests" rows={s.ai.assist} empty="None yet (counted from the day this page shipped)." />
          <div className="card overflow-x-auto p-4">
            <div className="mb-2 text-sm font-medium">AI render</div>
            {s.ai.renders.length === 0 ? <p className="text-sm text-slate-500">No renders.</p> : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500"><tr><th className="py-1">Kind</th><th>Service</th><th>Key</th><th className="text-right">Requests</th><th className="text-right">Images</th><th className="text-right">Est. cost</th><th className="text-right">People</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {s.ai.renders.map((r) => (
                    <tr key={`${r.kind}-${r.provider}-${r.own}`}>
                      <td className="py-1">{r.kind}</td><td>{r.provider}</td><td>{r.own ? "Their own" : "Server's"}</td>
                      <td className="text-right tabular-nums">{fmt(r.requests)}</td><td className="text-right tabular-nums">{fmt(r.images)}</td>
                      <td className="text-right tabular-nums">{r.cents != null ? `$${(r.cents / 100).toFixed(2)}` : r.credits != null ? `${fmt(r.credits)} cr` : "–"}</td>
                      <td className="text-right tabular-nums">{fmt(r.people)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </Section>

      <Section title="MCP and connected apps">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="AI assistants connected" value={fmt(s.mcp.grants.active)} note={`${fmt(s.mcp.grants.users)} people · ${fmt(s.mcp.grants.used7)} used this week`} />
          <Tile label="Workspace MCP servers" value={fmt(s.mcp.servers.total)} note={`${fmt(s.mcp.servers.enabled)} on · ${fmt(s.mcp.servers.failing)} failing · ${fmt(s.mcp.servers.workspaces)} workspaces`} />
          <Tile label="Miro" value={fmt(c.miro ?? 0)} note="people connected" />
          <Tile label="Google Calendar" value={fmt(c.gcal ?? 0)} note="people connected" />
          <Tile label="Keystone" value={fmt(c.keystone ?? 0)} note="people connected" />
          <Tile label="Magnific" value={fmt(c.magnific ?? 0)} note="own keys" />
          <Tile label="Movies (TMDB)" value={fmt(c.movies ?? 0)} note="own keys" />
          <Tile label="SSO / domains" value={`${fmt(c.sso ?? 0)} / ${fmt(c.domains ?? 0)}`} note="SSO on · verified domains" />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="card overflow-x-auto p-4">
            <div className="mb-2 text-sm font-medium">AI assistants using Schema&apos;s MCP server</div>
            {s.mcp.clients.length === 0 ? <p className="text-sm text-slate-500">None connected.</p> : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500"><tr><th className="py-1">Assistant</th><th className="text-right">Connections</th><th className="text-right">People</th><th className="text-right">Last used</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {s.mcp.clients.map((r) => (
                    <tr key={r.name}><td className="py-1">{r.name}</td><td className="text-right tabular-nums">{fmt(r.grants)}</td><td className="text-right tabular-nums">{fmt(r.people)}</td><td className="text-right">{ago(r.last)}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <Bars title="Apps connected to Schema accounts" rows={s.mcp.apps} empty="No apps connected." />
        </div>
      </Section>

      <Section title="Miro imports">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="Boards imported" value={fmt(s.miro.workspaceImports)} note={`${fmt(s.miro.workspaceImports30)} in the last 30 days`} />
          <Tile label="Pasted into a board" value={fmt(s.miro.boardImports)} note={`${fmt(s.miro.boardImports30)} in the last 30 days (counted from now on)`} />
        </div>
      </Section>

      <Section title="Storage">
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Tile label="Database" value={bytes(s.storage.dbTotal)} note="Postgres, everything included" />
              {s.storage.assets.map((a) => (
                <Tile key={a.label} label={a.label === "r2" ? "Files in R2" : "Files in Postgres"} value={bytes(a.bytes)} note={`${fmt(a.count)} files`} />
              ))}
            </div>
          </div>
          <Bars title="Largest tables (with indexes)" rows={s.storage.tables} format={bytes} />
        </div>
      </Section>

      <Section title="Storage per person"
        note={`What each person keeps and what it costs a month at list prices: Postgres at $${DB_USD_PER_GB} per GB, R2 at $${R2_USD_PER_GB} per GB, before either free allowance. A board, its version history and its files count for whoever created it.`}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="Average person" value={`${usd(pp.avgUsd)} / month`} note={`${bytes(pp.avgDb)} in Postgres, ${bytes(pp.avgR2)} in R2`} />
          <Tile label="Middle person" value={`${usd(pp.medianUsd)} / month`} note="Half of the accounts cost less" />
          <Tile label="Everyone" value={`${usd(pp.usd)} / month`} note={`${fmt(pp.people)} accounts, ${bytes(pp.db)} + ${bytes(pp.r2)}`} />
          <Tile label="Costliest person" value={`${usd(pp.top[0] ? costOf(pp.top[0]) : 0)} / month`} note={pp.top[0] ? pp.top[0].name : "Nobody keeps anything yet"} />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Bars title="Where Postgres bytes go" format={bytes} rows={[
            { label: "Version history", v: pp.parts.versions }, { label: "Boards", v: pp.parts.boards },
            { label: "Files and previews", v: pp.parts.dbFiles }, { label: "Avatars, voice notes", v: pp.parts.other },
          ].sort((a, b) => b.v - a.v)} />
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">Keeps the most</th><th className="px-3 text-right">Boards</th><th className="px-3 text-right">Files</th>
                  <th className="px-3 text-right">Postgres</th><th className="px-3 text-right">of it history</th><th className="px-3 text-right">R2</th><th className="px-3 text-right">Per month</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pp.top.map((u) => (
                  <tr key={u.id}>
                    <td className="whitespace-nowrap px-3 py-1.5" title={u.email}>{u.name}</td>
                    <td className="px-3 text-right tabular-nums">{fmt(u.boards)}</td>
                    <td className="px-3 text-right tabular-nums">{fmt(u.files)}</td>
                    <td className="whitespace-nowrap px-3 text-right tabular-nums">{bytes(dbBytesOf(u))}</td>
                    <td className="whitespace-nowrap px-3 text-right tabular-nums">{bytes(u.versionBytes)}</td>
                    <td className="whitespace-nowrap px-3 text-right tabular-nums">{bytes(u.r2Bytes)}</td>
                    <td className="whitespace-nowrap px-3 text-right tabular-nums">{usd(costOf(u))}</td>
                  </tr>
                ))}
                {pp.top.length === 0 && <tr><td className="px-3 py-2 text-slate-500" colSpan={7}>Nothing yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </Section>

      <Section title="Errors" note="Server errors from the last 7 days, by route. Kept 30 days; Cloudflare's logs have the full details.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="Errors, last 7 days" value={fmt(s.errors.last7)} />
          <Tile label="MCP servers failing" value={fmt(s.errors.mcpServersFailing)} note="their last check failed" />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Bars title="By route" rows={s.errors.byRoute.map((r) => ({ label: r.label, v: r.v, extra: ago(r.last) }))} empty="No errors. 🎉" />
          <div className="card overflow-x-auto p-4">
            <div className="mb-2 text-sm font-medium">Latest</div>
            {s.errors.recent.length === 0 ? <p className="text-sm text-slate-500">No errors.</p> : (
              <ul className="space-y-2 text-sm">
                {s.errors.recent.map((e) => (
                  <li key={e.id}>
                    <div className="flex justify-between gap-2 text-xs text-slate-500"><span className="font-mono">{e.method ?? ""} {e.route}</span><span>{ago(e.createdAt)}</span></div>
                    <div className="break-words font-mono text-xs">{e.message}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Section>

      <Section title="People, most recent" note="The 50 most recently seen or newest accounts.">
        <div className="flex gap-2 text-sm">
          <Link href="/admin" className={sort === "seen" ? "btn-primary" : "btn-outline"}>Last seen</Link>
          <Link href="/admin?sort=new" className={sort === "new" ? "btn-primary" : "btn-outline"}>Newest</Link>
        </div>
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2">Name</th><th className="px-3">Email</th><th className="px-3">Signed up</th><th className="px-3">Last seen</th>
                <th className="px-3">Via</th><th className="px-3">Focus</th><th className="px-3 text-right">Workspaces</th><th className="px-3 text-right">Boards</th><th className="px-3 text-right">AI assistants</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {s.recent.map((u) => (
                <tr key={u.id}>
                  <td className="px-3 py-1.5">{u.name}</td>
                  <td className="px-3">{u.email}{!u.verified && <span className="ml-1 text-xs text-amber-700">unverified</span>}</td>
                  <td className="whitespace-nowrap px-3">{u.createdAt.toISOString().slice(0, 10)}</td>
                  <td className="whitespace-nowrap px-3">{ago(u.lastSeenAt)}</td>
                  <td className="px-3">{u.via}</td>
                  <td className="px-3">{u.focus ?? "–"}</td>
                  <td className="px-3 text-right tabular-nums">{fmt(u.workspaces)}</td>
                  <td className="px-3 text-right tabular-nums">{fmt(u.boards)}</td>
                  <td className="px-3 text-right tabular-nums">{fmt(u.ai)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}
