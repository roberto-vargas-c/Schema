import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSuperAdmin } from "@/lib/superAdminGuard";
import { loadPerson } from "@/lib/adminDetail";
import { ago, bytes, fmt } from "@/lib/adminFormat";
import { monthlyUsd, usd } from "@/lib/storageCost";
import { Avatar } from "@/components/Avatar";
import { ActivityGrid, Bars, DefList, Kpi, Panel, SimpleTable } from "@/components/admin/ui";
import { AdminShell } from "@/components/admin/AdminShell";

/** One person, for the super admin: their account, where they work, what they made and how they use Schema. */
export const dynamic = "force-dynamic";

const link = (href: string, text: string) => <Link href={href} className="font-medium text-brand-700 hover:underline">{text}</Link>;
const day = (d: Date) => d.toISOString().slice(0, 10);

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSuperAdmin();
  const p = await loadPerson((await params).id);
  if (!p) notFound();
  const activeMcp = p.mcpGrants.filter((g) => g.refreshExpiresAt > new Date());
  const connections = [
    ...p.miro.map((m) => ["Miro", m.teamName ?? "team", m.createdAt] as const),
    ...(p.googleCalendar ? [["Google Calendar", "", p.googleCalendar.createdAt] as const] : []),
    ...(p.keystone ? [["Keystone", p.keystone.accountName ?? "", p.keystone.createdAt] as const] : []),
    ...(p.magnific ? [["Magnific", "own key", p.magnific.createdAt] as const] : []),
    ...(p.movieKeys ? [["Movies (TMDB)", "own key", p.movieKeys.createdAt] as const] : []),
    ...p.appTokens.map((a) => [`App: ${a.app}`, a.lastUsedAt ? `used ${ago(a.lastUsedAt)}` : "never used", a.createdAt] as const),
  ];
  const avatar = p.avatarMime ? `/api/avatars/${p.id}?v=${p.avatarVersion}` : null;

  return (
    <AdminShell view="people" title={p.name} back={{ href: "/admin?view=people", label: "People" }}
      subtitle={<span className="inline-flex flex-wrap items-center gap-x-2">{p.email}{!p.emailVerifiedAt && <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800">unverified</span>}<span>· signed up {day(p.createdAt)} with {p.via} · last seen {ago(p.lastSeenAt)}</span></span>}
      actions={<Avatar name={p.name} color={p.color} src={avatar} size={48} />}>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi label="Active days" value={fmt(p.activeDays.length)} foot="in the last 12 months" />
        <Kpi label="Boards made" value={fmt(p._count.boards)} foot={`in ${fmt(p.memberships.length)} workspaces`} />
        <Kpi label="AI assistants" value={fmt(activeMcp.length)} foot={`${fmt(p.renders.reduce((a, r) => a + r.requests, 0))} AI renders`} />
        <Kpi label="Storage" value={bytes(p.storage.db + p.storage.r2)} foot={`${usd(monthlyUsd(p.storage.db, p.storage.r2))} a month`} />
      </div>

      <Panel title="Activity" note="Days they used Schema while signed in, the last 12 months (counted from Dec 9, 2026).">
        <ActivityGrid points={p.activeDays} unit="active" />
      </Panel>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Workspaces">
          <SimpleTable head={["Workspace", "Role", "Joined"]} empty="Not in any workspace."
            rows={p.memberships.map((m) => [link(`/admin/workspaces/${m.workspace.id}`, m.workspace.name), `${m.role.toLowerCase()}${m.restricted ? ", restricted" : ""}`, day(m.createdAt)])} />
        </Panel>
        <Panel title="Features used" note="Kept 13 months."><Bars rows={p.usage} empty="Nothing counted yet." /></Panel>
        <Panel title="Account">
          <DefList rows={[
            ["Sign-in", p.identities.length ? p.identities.map((i) => (i.provider.startsWith("sso:") ? "SSO" : i.provider)).join(", ") : "Email and password"],
            ["Design focus", p.designFocus ?? "–"], ["Onboarding", p.onboarding], ["Pinned plug-ins", p.pinnedPlugins.join(", ") || "–"],
            ["Comments, chat messages", `${fmt(p._count.comments)}, ${fmt(p._count.chatMessages)}`],
            ["Invites sent", fmt(p._count.invitesSent)], ["Starred boards", fmt(p._count.stars)],
          ]} />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="AI renders">
          <SimpleTable head={["Kind", "Requests", "Images", "Est. cost"]} right={[1, 2, 3]} empty="No renders."
            rows={p.renders.map((r) => [r.kind, fmt(r.requests), fmt(r.images), r.cents != null ? `$${(r.cents / 100).toFixed(2)}` : r.credits != null ? `${fmt(r.credits)} cr` : "–"])} />
        </Panel>
        <Panel title="AI assistants (MCP)">
          <SimpleTable head={["Assistant", "Since", "Last used", ""]} empty="None connected."
            rows={p.mcpGrants.map((g) => [g.client.name, day(g.createdAt), ago(g.lastUsedAt), g.refreshExpiresAt > new Date() ? "active" : <span key="x" className="text-slate-400">expired</span>])} />
        </Panel>
        <Panel title="Connected services">
          <SimpleTable head={["Service", "", "Since"]} empty="None connected." rows={connections.map(([a, b, d]) => [a, b, day(d)])} />
        </Panel>
      </div>

      <Panel title="Boards they made" note={`Most recently edited first${p.boards.length === 200 ? " (the latest 200)" : ""}. Titles and counts only.`}>
        <SimpleTable head={["Board", "Workspace", "Items", "Visibility", "Created", "Last edit"]} right={[2]} empty="No boards."
          rows={p.boards.map((b) => [b.title, link(`/admin/workspaces/${b.workspace.id}`, b.workspace.name), b.itemCount == null ? "–" : fmt(b.itemCount),
            b.visibility.toLowerCase(), day(b.createdAt), ago(b.updatedAt)])} />
      </Panel>

      <Panel title="Recent actions" note="From the workspaces' audit logs.">
        <SimpleTable head={["When", "What", "Target", "Workspace"]} empty="Nothing logged."
          rows={p.events.map((e) => [ago(e.at), e.action, e.target ?? "–", e.workspace ? link(`/admin/workspaces/${e.workspace.id}`, e.workspace.name) : "–"])} />
      </Panel>
    </AdminShell>
  );
}
