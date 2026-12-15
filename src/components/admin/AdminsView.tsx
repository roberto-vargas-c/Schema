import { db } from "@/lib/db";
import { avatarUrl } from "@/lib/avatar";
import { ago } from "@/lib/adminFormat";
import { superAdminEmails, type SuperAdminRole } from "@/lib/superAdmin";
import { Panel, PersonLine } from "@/components/admin/ui";
import { AddSuperAdminForm, RemoveSuperAdminButton } from "@/components/admin/SuperAdminControls";

type Account = { id: string; email: string; name: string; color: string; avatarVersion: number; emailVerifiedAt: Date | null };

/** Who can open the stats page: the owners from SUPER_ADMIN_EMAILS, and the people owners added here. Only owners can change it. */
export async function AdminsView({ role }: { role: SuperAdminRole }) {
  const owners = superAdminEmails();
  const grants = await db.superAdminGrant.findMany({ orderBy: { createdAt: "asc" } });
  const emails = [...owners, ...grants.map((g) => g.email)];
  const adders = grants.map((g) => g.addedById).filter((x): x is string => !!x);
  const [accounts, addedBy] = await Promise.all([
    db.user.findMany({ where: { email: { in: emails, mode: "insensitive" } }, select: { id: true, email: true, name: true, color: true, avatarVersion: true, emailVerifiedAt: true } }),
    db.user.findMany({ where: { id: { in: adders } }, select: { id: true, name: true } }),
  ]);
  const byEmail = new Map(accounts.map((a) => [a.email.toLowerCase(), a]));
  const nameOf = new Map(addedBy.map((a) => [a.id, a.name]));
  const isOwner = role === "owner";

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Super admins" note={isOwner ? "People you add can open these stats pages. They can't add or remove anyone." : "Only owners can add or remove super admins."}>
        {isOwner && <div className="mb-4"><AddSuperAdminForm /></div>}
        {grants.length === 0 ? <p className="py-2 text-sm text-slate-500">Nobody added yet.</p> : (
          <ul className="divide-y divide-slate-100">
            {grants.map((g) => (
              <li key={g.email} className="flex items-center gap-2 py-1">
                <div className="min-w-0 flex-1">
                  <Row email={g.email} account={byEmail.get(g.email)}
                    extra={<>Added {ago(g.createdAt)}{g.addedById && nameOf.get(g.addedById) ? ` by ${nameOf.get(g.addedById)}` : ""}</>} />
                </div>
                {isOwner && <RemoveSuperAdminButton email={g.email} />}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Owners" note="Set by SUPER_ADMIN_EMAILS in wrangler.jsonc, so they can't be removed here. Only owners add or remove super admins.">
        <ul className="divide-y divide-slate-100">
          {owners.map((e) => <li key={e} className="py-1"><Row email={e} account={byEmail.get(e)} /></li>)}
        </ul>
      </Panel>
    </div>
  );
}

function Row({ email, account, extra }: { email: string; account?: Account; extra?: React.ReactNode }) {
  const status = !account ? "No account yet" : !account.emailVerifiedAt ? "Email not verified yet" : null;
  const sub = <>{email}{extra ? <> · {extra}</> : null}</>;
  const pill = status && <span className="whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">{status}</span>;
  if (!account) {
    return (
      <div className="-mx-2 flex items-center gap-3 px-2 py-1.5">
        <div className="grid size-[30px] shrink-0 place-items-center rounded-full bg-slate-100 text-xs text-slate-400">?</div>
        <div className="min-w-0 flex-1"><div className="truncate text-sm text-slate-700">{email}</div><div className="truncate text-xs text-slate-500">{extra}</div></div>
        {pill}
      </div>
    );
  }
  return <PersonLine id={account.id} name={account.name} color={account.color} avatar={avatarUrl(account) ?? null} sub={sub} right={pill} />;
}
