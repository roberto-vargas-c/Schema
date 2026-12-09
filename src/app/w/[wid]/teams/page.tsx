import { db } from "@/lib/db";
import { atLeast } from "@/lib/permissions";
import { loadWorkspace } from "@/lib/workspace";
import { addTeamMember, createTeam, deleteTeam, removeTeamMember } from "@/app/actions/workspace";
import { Avatar } from "@/components/Avatar";
import { avatarUrl } from "@/lib/avatar";
import { ConfirmButton } from "@/components/ConfirmButton";
import { initI18n, tr } from "@/lib/i18n/server";

export default async function TeamsPage({ params }: { params: Promise<{ wid: string }> }) {
  await initI18n();
  const { wid } = await params;
  const { user, role } = await loadWorkspace(wid);
  const isAdmin = atLeast(role, "ADMIN");
  const teams = await db.team.findMany({
    where: { workspaceId: wid },
    include: {
      members: { include: { user: { select: { id: true, name: true, color: true, email: true, avatarVersion: true } } } },
      _count: { select: { boards: true } },
    },
    orderBy: { name: "asc" },
  });
  const wsMembers = await db.workspaceMember.findMany({ where: { workspaceId: wid }, include: { user: { select: { id: true, name: true } } } });

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">{tr("Teams")}</h1>
        <p className="text-sm text-slate-500">{tr("Group people so boards can be shared with just their team.")}</p>
      </div>

      {isAdmin && (
        <form action={createTeam.bind(null, wid)} className="card flex flex-wrap gap-2 p-5">
          <input name="name" required placeholder={tr("Team name, e.g. Design")} className="input min-w-0 basis-full sm:flex-1 sm:basis-auto" />
          <input name="description" placeholder={tr("What does this team do? (optional)")} className="input min-w-0 basis-full sm:flex-[2] sm:basis-auto" />
          <button className="btn-primary">{tr("Create team")}</button>
        </form>
      )}

      {teams.length === 0 && <div className="card p-10 text-center text-slate-500">{tr("No teams yet.")}</div>}

      {teams.map((t) => {
        const lead = t.members.some((m) => m.userId === user.id && m.role === "LEAD");
        const canManage = isAdmin || lead;
        const memberIds = new Set(t.members.map((m) => m.userId));
        const addable = wsMembers.filter((m) => !memberIds.has(m.userId));
        return (
          <section key={t.id} className="card p-5">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold">{t.name}</h2>
                {t.description && <p className="text-sm text-slate-500">{t.description}</p>}
                <p className="mt-1 text-xs text-slate-400">{tr("{length} members · {boards} boards", { length: t.members.length, boards: t._count.boards })}</p>
              </div>
              {isAdmin && (
                <ConfirmButton action={deleteTeam.bind(null, t.id)} message={tr("Delete team “{name}”? Its boards move to the whole workspace.", { name: t.name })}
                  className="btn-ghost text-rose-600">{tr("Delete team")}</ConfirmButton>
              )}
            </div>
            <ul className="mt-4 divide-y divide-slate-100">
              {t.members.map((m) => (
                <li key={m.id} className="flex items-center gap-3 py-2">
                  <Avatar name={m.user.name} color={m.user.color} src={avatarUrl(m.user)} size={28} />
                  <span className="flex-1 text-sm">{m.user.name} <span className="text-slate-400">{m.user.email}</span></span>
                  <span className="text-xs text-slate-500">{m.role === "LEAD" ? tr("lead") : tr("member")}</span>
                  {canManage && (
                    <form action={removeTeamMember.bind(null, m.id)}><button className="btn-ghost py-1 text-xs text-rose-600">{tr("Remove")}</button></form>
                  )}
                </li>
              ))}
            </ul>
            {canManage && addable.length > 0 && (
              <form action={addTeamMember.bind(null, t.id)} className="mt-3 flex flex-wrap gap-2">
                <select name="userId" className="input w-auto min-w-0 basis-full sm:flex-1 sm:basis-auto">
                  {addable.map((m) => <option key={m.userId} value={m.userId}>{m.user.name}</option>)}
                </select>
                <select name="role" className="input w-auto" defaultValue="MEMBER">
                  <option value="MEMBER">{tr("Member")}</option>
                  <option value="LEAD">{tr("Lead")}</option>
                </select>
                <button className="btn-outline">{tr("Add to team")}</button>
              </form>
            )}
          </section>
        );
      })}
    </div>
  );
}
