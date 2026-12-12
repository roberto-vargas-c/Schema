import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSuperAdmin } from "@/lib/superAdminGuard";
import { loadPerson } from "@/lib/adminDetail";
import { ago, bytes, fmt } from "@/lib/adminFormat";
import { monthlyUsd, usd } from "@/lib/storageCost";
import { ActivityGrid, Bars, Card, Section, SimpleTable, Tile } from "@/components/admin/ui";
import { AdminHeader } from "@/components/admin/AdminHeader";

/** One person, for the super admin: their account, where they work, what they made and how they use Schema. */
export const dynamic = "force-dynamic";

const link = (href: string, text: string) => <Link href={href} className="text-brand-700 hover:underline">{text}</Link>;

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

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 pb-16 sm:px-6">
      <AdminHeader title={p.name} back={{ href: "/admin#people", label: "Stats" }}
        subtitle={<>{p.email}{!p.emailVerifiedAt && <span className="ml-1 text-amber-700">unverified</span>} · signed up {p.createdAt.toISOString().slice(0, 10)} with {p.via} · last seen {ago(p.lastSeenAt)}</>} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Tile label="Workspaces" value={fmt(p.memberships.length)} note={`${fmt(p.teamMembers.length)} teams`} />
        <Tile label="Boards made" value={fmt(p._count.boards)} />
        <Tile label="Active days" value={fmt(p.activeDays.length)} note="last 12 months" />
        <Tile label="Comments, messages" value={`${fmt(p._count.comments)} / ${fmt(p._count.chatMessages)}`} />
        <Tile label="AI assistants" value={fmt(activeMcp.length)} note="connected now" />
        <Tile label="Storage" value={bytes(p.storage.db + p.storage.r2)} note={`${usd(monthlyUsd(p.storage.db, p.storage.r2))} a month`} />
      </div>

      <Section title="Activity" note="Days they used Schema while signed in, the last 12 months (counted from Dec 9, 2026).">
        <Card><ActivityGrid points={p.activeDays} unit="active" /></Card>
      </Section>

      <div className="grid gap-3 md:grid-cols-2">
        <Card title="Workspaces">
          <SimpleTable head={["Workspace", "Role", "Joined"]} empty="Not in any workspace."
            rows={p.memberships.map((m) => [link(`/admin/workspaces/${m.workspace.id}`, m.workspace.name), `${m.role.toLowerCase()}${m.restricted ? ", restricted" : ""}`, m.createdAt.toISOString().slice(0, 10)])} />
        </Card>
        <Card title="Account">
          <SimpleTable head={["", ""]} rows={[
            ["Sign-in", p.identities.length ? p.identities.map((i) => (i.provider.startsWith("sso:") ? "SSO" : i.provider)).join(", ") : "Email and password"],
            ["Design focus", p.designFocus ?? "–"],
            ["Onboarding", p.onboarding],
            ["Pinned plug-ins", p.pinnedPlugins.join(", ") || "–"],
            ["Invites sent", fmt(p._count.invitesSent)],
            ["Starred boards", fmt(p._count.stars)],
          ]} />
        </Card>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Bars title="Features used (kept 13 months)" rows={p.usage} empty="Nothing counted yet." />
        <Card title="AI renders">
          <SimpleTable head={["Kind", "Requests", "Images", "Est. cost"]} right={[1, 2, 3]} empty="No renders."
            rows={p.renders.map((r) => [r.kind, fmt(r.requests), fmt(r.images), r.cents != null ? `$${(r.cents / 100).toFixed(2)}` : r.credits != null ? `${fmt(r.credits)} cr` : "–"])} />
        </Card>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Card title="AI assistants (MCP)">
          <SimpleTable head={["Assistant", "Connected", "Last used", "Status"]} empty="None connected."
            rows={p.mcpGrants.map((g) => [g.client.name, g.createdAt.toISOString().slice(0, 10), ago(g.lastUsedAt), g.refreshExpiresAt > new Date() ? "active" : "expired"])} />
        </Card>
        <Card title="Connected services">
          <SimpleTable head={["Service", "", "Since"]} empty="None connected."
            rows={connections.map(([a, b, d]) => [a, b, d.toISOString().slice(0, 10)])} />
        </Card>
      </div>

      <Section title="Boards they made" note={`Most recently edited first${p.boards.length === 200 ? " (the latest 200)" : ""}. Titles and counts only.`}>
        <Card>
          <SimpleTable head={["Board", "Workspace", "Items", "Visibility", "Created", "Last edit"]} right={[2]} empty="No boards."
            rows={p.boards.map((b) => [b.title, link(`/admin/workspaces/${b.workspace.id}`, b.workspace.name), b.itemCount == null ? "–" : fmt(b.itemCount),
              b.visibility.toLowerCase(), b.createdAt.toISOString().slice(0, 10), ago(b.updatedAt)])} />
        </Card>
      </Section>

      <Section title="Recent actions" note="From the workspaces' audit logs.">
        <Card>
          <SimpleTable head={["When", "What", "Target", "Workspace"]} empty="Nothing logged."
            rows={p.events.map((e) => [ago(e.at), e.action, e.target ?? "–", e.workspace ? link(`/admin/workspaces/${e.workspace.id}`, e.workspace.name) : "–"])} />
        </Card>
      </Section>
    </div>
  );
}
