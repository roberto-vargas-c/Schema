import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSuperAdmin } from "@/lib/superAdminGuard";
import { loadWorkspace } from "@/lib/adminDetail";
import { ago, bytes, fmt } from "@/lib/adminFormat";
import { monthlyUsd, usd } from "@/lib/storageCost";
import { ActivityGrid, Bars, Card, Section, SimpleTable, Tile } from "@/components/admin/ui";
import { AdminHeader } from "@/components/admin/AdminHeader";

/** One workspace, for the super admin: who is in it, its boards, how active it is and what it connected. */
export const dynamic = "force-dynamic";

const link = (href: string, text: string) => <Link href={href} className="text-brand-700 hover:underline">{text}</Link>;

export default async function WorkspacePage({ params }: { params: Promise<{ id: string }> }) {
  await requireSuperAdmin();
  const w = await loadWorkspace((await params).id);
  if (!w) notFound();
  const items = w.boards.reduce((a, b) => a + (b.itemCount ?? 0), 0);
  const active30 = w.members.filter((m) => m.user.lastSeenAt && Date.now() - m.user.lastSeenAt.getTime() < 30 * 86400_000).length;

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 pb-16 sm:px-6">
      <AdminHeader title={w.name} back={{ href: "/admin#workspaces", label: "Stats" }}
        subtitle={<>Created {w.createdAt.toISOString().slice(0, 10)} · last board edit {ago(w.boards[0]?.updatedAt ?? null)}{w.sso?.enabled ? " · SSO on" : ""}</>} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Tile label="Members" value={fmt(w.members.length)} note={`${fmt(active30)} seen in 30 days`} />
        <Tile label="Boards" value={fmt(w._count.boards)} note={`${fmt(w._count.folders)} folders`} />
        <Tile label="Items" value={fmt(items)} note="on counted boards" />
        <Tile label="Teams" value={fmt(w._count.teams)} note={`${fmt(w._count.templates)} templates`} />
        <Tile label="MCP servers" value={fmt(w.mcp.length)} note={`${fmt(w.mcp.filter((s) => s.lastError).length)} failing`} />
        <Tile label="Storage" value={bytes(w.storage.db + w.storage.r2)} note={`${usd(monthlyUsd(w.storage.db, w.storage.r2))} a month`} />
      </div>

      <Section title="Activity" note="How many of its members used Schema each day, the last 12 months (counted from Dec 9, 2026).">
        <Card><ActivityGrid points={w.activeDays} unit="members active" /></Card>
      </Section>

      <div className="grid gap-3 md:grid-cols-2">
        <Card title="Members">
          <SimpleTable head={["Person", "Role", "Joined", "Last seen"]} empty="No members."
            rows={w.members.map((m) => [link(`/admin/people/${m.user.id}`, m.user.name), `${m.role.toLowerCase()}${m.restricted ? ", restricted" : ""}`,
              m.createdAt.toISOString().slice(0, 10), ago(m.user.lastSeenAt)])} />
        </Card>
        <Bars title="Features its members used, last 90 days" rows={w.usage} empty="Nothing counted yet." />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Card title="MCP servers">
          <SimpleTable head={["Name", "Host", "Tools", "Status"]} right={[2]} empty="None connected."
            rows={w.mcp.map((s) => [s.name, s.host, fmt(s.tools.length), !s.enabled ? "off" : s.lastError ? <span key="e" className="text-rose-600" title={s.lastError}>failing</span> : "ok"])} />
        </Card>
        <Card title="Settings">
          <SimpleTable head={["", ""]} rows={[
            ["SSO", w.sso ? `${w.sso.enabled ? "on" : "off"}${w.sso.enforce ? ", enforced" : ""}` : "–"],
            ["Domains", w.domains.map((d) => `${d.domain}${d.verifiedAt ? "" : " (unverified)"}${d.autoJoin ? ", auto-join" : ""}`).join("; ") || "–"],
            ["Removed plug-ins", w.removedPlugins.join(", ") || "–"],
            ["Invites", fmt(w._count.invites)],
          ]} />
        </Card>
      </div>

      <Section title="Boards" note={`Most recently edited first${w.boards.length === 300 ? " (the latest 300)" : ""}. Titles and counts only.`}>
        <Card>
          <SimpleTable head={["Board", "Made by", "Folder", "Items", "Files", "Versions", "Sharing", "Last edit"]} right={[3, 4, 5]} empty="No boards."
            rows={w.boards.map((b) => [b.title, link(`/admin/people/${b.createdBy.id}`, b.createdBy.name), b.folder?.name ?? "–",
              b.itemCount == null ? "–" : fmt(b.itemCount), fmt(b._count.assets), fmt(b._count.versions),
              `${b.visibility.toLowerCase()}${b.linkAccess !== "NONE" ? `, link ${b.linkAccess.toLowerCase()}` : ""}`, ago(b.updatedAt)])} />
        </Card>
      </Section>

      <Section title="Recent activity" note="From its audit log.">
        <Card>
          <SimpleTable head={["When", "Who", "What", "Target"]} empty="Nothing logged."
            rows={w.events.map((e) => [ago(e.at), e.actor, e.action, e.target ?? "–"])} />
        </Card>
      </Section>
    </div>
  );
}
