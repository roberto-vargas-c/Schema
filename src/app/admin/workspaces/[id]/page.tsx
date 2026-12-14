import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSuperAdmin } from "@/lib/superAdminGuard";
import { loadWorkspace } from "@/lib/adminDetail";
import { ago, bytes, fmt } from "@/lib/adminFormat";
import { monthlyUsd, usd } from "@/lib/storageCost";
import { ActivityGrid, Bars, DefList, Kpi, Panel, PersonLine, SimpleTable } from "@/components/admin/ui";
import { AdminShell } from "@/components/admin/AdminShell";

/** One workspace, for the super admin: who is in it, its boards, how active it is and what it connected. */
export const dynamic = "force-dynamic";

const link = (href: string, text: string) => <Link href={href} className="font-medium text-brand-700 hover:underline">{text}</Link>;

export default async function WorkspacePage({ params }: { params: Promise<{ id: string }> }) {
  await requireSuperAdmin();
  const w = await loadWorkspace((await params).id);
  if (!w) notFound();
  const items = w.boards.reduce((a, b) => a + (b.itemCount ?? 0), 0);
  const active30 = w.members.filter((m) => m.user.lastSeenAt && Date.now() - m.user.lastSeenAt.getTime() < 30 * 86400_000).length;

  return (
    <AdminShell view="workspaces" title={w.name} back={{ href: "/admin?view=workspaces", label: "Workspaces" }}
      subtitle={<>Created {w.createdAt.toISOString().slice(0, 10)} · last board edit {ago(w.boards[0]?.updatedAt ?? null)}{w.sso?.enabled ? " · SSO on" : ""}</>}>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi label="Members" value={fmt(w.members.length)} foot={`${fmt(active30)} seen in the last 30 days`} />
        <Kpi label="Boards" value={fmt(w._count.boards)} foot={`${fmt(items)} items · ${fmt(w._count.folders)} folders`} />
        <Kpi label="MCP servers" value={fmt(w.mcp.length)} foot={`${fmt(w.mcp.filter((s) => s.lastError).length)} failing their check`} />
        <Kpi label="Storage" value={bytes(w.storage.db + w.storage.r2)} foot={`${usd(monthlyUsd(w.storage.db, w.storage.r2))} a month`} />
      </div>

      <Panel title="Activity" note="How many of its members used Schema each day, the last 12 months (counted from Dec 9, 2026).">
        <ActivityGrid points={w.activeDays} unit="members active" />
      </Panel>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Members" note={`${fmt(w.members.length)} people`}>
          <div className="space-y-0.5">
            {w.members.map((m) => (
              <PersonLine key={m.user.id} id={m.user.id} name={m.user.name} color={m.user.color}
                avatar={m.user.avatarMime ? `/api/avatars/${m.user.id}?v=${m.user.avatarVersion}` : null}
                sub={`${m.role.toLowerCase()}${m.restricted ? ", restricted" : ""} · joined ${m.createdAt.toISOString().slice(0, 10)}`} right={ago(m.user.lastSeenAt)} />
            ))}
          </div>
        </Panel>
        <Panel title="Features its members used" note="The last 90 days."><Bars rows={w.usage} empty="Nothing counted yet." /></Panel>
        <Panel title="Settings">
          <DefList rows={[
            ["SSO", w.sso ? `${w.sso.enabled ? "on" : "off"}${w.sso.enforce ? ", enforced" : ""}` : "–"],
            ["Domains", w.domains.map((d) => `${d.domain}${d.verifiedAt ? "" : " (unverified)"}${d.autoJoin ? ", auto-join" : ""}`).join("; ") || "–"],
            ["Removed plug-ins", w.removedPlugins.join(", ") || "–"], ["Teams", fmt(w._count.teams)], ["Templates", fmt(w._count.templates)],
            ["Invites", fmt(w._count.invites)],
          ]} />
        </Panel>
      </div>

      {w.mcp.length > 0 && (
        <Panel title="MCP servers">
          <SimpleTable head={["Name", "Host", "Tools", "Status"]} right={[2]}
            rows={w.mcp.map((s) => [s.name, s.host, fmt(s.tools.length), !s.enabled ? "off" : s.lastError ? <span key="e" className="text-rose-600" title={s.lastError}>failing</span> : "ok"])} />
        </Panel>
      )}

      <Panel title="Boards" note={`Most recently edited first${w.boards.length === 300 ? " (the latest 300)" : ""}. Titles and counts only.`}>
        <SimpleTable head={["Board", "Made by", "Folder", "Items", "Files", "Versions", "Sharing", "Last edit"]} right={[3, 4, 5]} empty="No boards."
          rows={w.boards.map((b) => [b.title, link(`/admin/people/${b.createdBy.id}`, b.createdBy.name), b.folder?.name ?? "–",
            b.itemCount == null ? "–" : fmt(b.itemCount), fmt(b._count.assets), fmt(b._count.versions),
            `${b.visibility.toLowerCase()}${b.linkAccess !== "NONE" ? `, link ${b.linkAccess.toLowerCase()}` : ""}`, ago(b.updatedAt)])} />
      </Panel>

      <Panel title="Recent activity" note="From its audit log.">
        <SimpleTable head={["When", "Who", "What", "Target"]} empty="Nothing logged."
          rows={w.events.map((e) => [ago(e.at), e.actor, e.action, e.target ?? "–"])} />
      </Panel>
    </AdminShell>
  );
}
