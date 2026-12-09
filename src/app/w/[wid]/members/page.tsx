import { db } from "@/lib/db";
import { atLeast } from "@/lib/permissions";
import { loadWorkspace } from "@/lib/workspace";
import { changeMemberRole, removeMember, revokeInvite } from "@/app/actions/workspace";
import { Avatar } from "@/components/Avatar";
import { avatarUrl } from "@/lib/avatar";
import { InviteForm } from "@/components/InviteForm";
import { InviteLinkPanel } from "@/components/InviteLinkPanel";
import { ConfirmButton } from "@/components/ConfirmButton";
import { AutoSubmitSelect } from "@/components/AutoSubmitSelect";
import { AccessCatalogProvider, MemberAccessButton, type AccessCatalog } from "@/components/MemberAccess";
import { initI18n, tr } from "@/lib/i18n/server";

const ROLES = ["OWNER", "ADMIN", "MEMBER", "VIEWER"] as const;
const ROLE_HELP = (): Record<(typeof ROLES)[number], string> => ({
  OWNER: tr("Full control, including deleting the workspace"),
  ADMIN: tr("Manage members, teams and every board"),
  MEMBER: tr("Create and edit boards"),
  VIEWER: tr("View boards only"),
});

export default async function MembersPage({ params }: { params: Promise<{ wid: string }> }) {
  await initI18n();
  const { wid } = await params;
  const { user, role } = await loadWorkspace(wid);
  const isAdmin = atLeast(role, "ADMIN");
  const members = await db.workspaceMember.findMany({
    where: { workspaceId: wid },
    include: {
      user: { select: { id: true, name: true, email: true, color: true, avatarVersion: true } },
      folderAccess: { select: { folderId: true } },
      boardAccess: { select: { boardId: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  // What admins can pick for a member: every folder, and every board that isn't private.
  const catalog: AccessCatalog = isAdmin
    ? await Promise.all([
        db.folder.findMany({ where: { workspaceId: wid }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
        db.board.findMany({
          where: { workspaceId: wid, visibility: { not: "PRIVATE" } }, orderBy: { title: "asc" },
          select: { id: true, title: true, folderId: true, visibility: true, team: { select: { name: true } } },
        }),
      ]).then(([folders, boards]) => ({
        folders,
        boards: boards.map((b) => ({ id: b.id, title: b.title, folderId: b.folderId, team: b.visibility === "TEAM" ? b.team?.name ?? null : null })),
      }))
    : { folders: [], boards: [] };
  const invites = isAdmin
    ? await db.invite.findMany({ where: { workspaceId: wid, reusable: false, acceptedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } })
    : [];
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const openLink = isAdmin
    ? await db.invite.findFirst({ where: { workspaceId: wid, reusable: true, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } })
    : null;

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">{tr("Members")}</h1>
        <p className="text-sm text-slate-500">{tr("{length} people in this workspace", { length: members.length })}</p>
      </div>

      {isAdmin && (
        <section className="card p-5">
          <h2 className="font-semibold">{tr("Invite people")}</h2>
          <p className="mb-3 text-sm text-slate-500">{tr("By email: you'll get a link to send them. It works for 14 days.")}</p>
          <InviteForm workspaceId={wid} canInviteOwner={role === "OWNER"} />
          <div className="mt-5 border-t border-slate-100 pt-4">
            <h3 className="text-sm font-semibold">{tr("Invite link")}</h3>
            <p className="mb-3 text-sm text-slate-500">
              {tr("Anyone with this link can sign in or sign up and join. Share it in a chat or a channel, no email needed.")}
            </p>
            <InviteLinkPanel
              workspaceId={wid}
              current={openLink && { url: `${base}/invite/${openLink.token}`, role: openLink.role, expiresAt: openLink.expiresAt.toISOString(), uses: openLink.uses }}
            />
          </div>
        </section>
      )}

      <AccessCatalogProvider catalog={catalog}>
      <section className="card divide-y divide-slate-100">
        {members.map((m) => {
          const self = m.userId === user.id;
          const editable = isAdmin && !self && (m.role !== "OWNER" || role === "OWNER");
          // Admins and owners open everything; for members and viewers, admins pick folders and boards.
          const scoped = !atLeast(m.role, "ADMIN");
          const access = { restricted: m.restricted, folderIds: m.folderAccess.map((f) => f.folderId), boardIds: m.boardAccess.map((b) => b.boardId) };
          return (
            <div key={m.id} className="flex flex-wrap items-center gap-3 p-4">
              <Avatar name={m.user.name} color={m.user.color} src={avatarUrl(m.user)} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{m.user.name} {self && <span className="text-xs text-slate-400">{tr("(you)")}</span>}</div>
                <div className="truncate text-sm text-slate-500">{m.user.email}</div>
              </div>
              {scoped && (isAdmin || self) && (
                <MemberAccessButton memberId={m.id} name={m.user.name} initial={access} editable={isAdmin} />
              )}
              {editable ? (
                <AutoSubmitSelect action={changeMemberRole.bind(null, m.id)} name="role" defaultValue={m.role}
                  options={ROLES.filter((r) => r !== "OWNER" || role === "OWNER").map((r) => ({ value: r, label: r.toLowerCase() }))} />
              ) : (
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600" title={ROLE_HELP()[m.role]}>{m.role.toLowerCase()}</span>
              )}
              {(editable || self) && (
                <ConfirmButton action={removeMember.bind(null, m.id)} className="btn-ghost text-rose-600"
                  message={self ? tr("Leave this workspace?") : tr("Remove {name} from the workspace?", { name: m.user.name })}>
                  {self ? tr("Leave") : tr("Remove")}
                </ConfirmButton>
              )}
            </div>
          );
        })}
      </section>
      </AccessCatalogProvider>

      {invites.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold">{tr("Pending invites")}</h2>
          <div className="card divide-y divide-slate-100">
            {invites.map((i) => (
              <div key={i.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{i.email}</div>
                  <div className="truncate text-xs text-slate-500">{`${base}/invite/${i.token}`}</div>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs">{i.role.toLowerCase()}</span>
                <form action={revokeInvite.bind(null, i.id)}><button className="btn-ghost text-rose-600">{tr("Revoke")}</button></form>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="text-sm text-slate-500">
        <h2 className="mb-1 font-semibold text-slate-700">{tr("Roles")}</h2>
        <ul className="space-y-0.5">{ROLES.map((r) => <li key={r}><b className="font-medium">{r.toLowerCase()}</b>: {ROLE_HELP()[r]}</li>)}</ul>
        {isAdmin && (
          <p className="mt-2">
            {tr("Members and viewers open every board shared with the workspace. Use the button next to someone to add folders and boards for them, or to limit them to only those, without putting them in a team.")}
          </p>
        )}
      </section>
    </div>
  );
}
