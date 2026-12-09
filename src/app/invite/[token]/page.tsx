import Link from "next/link";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { acceptInvite } from "@/app/actions/workspace";
import { Logo } from "@/components/Logo";
import { shareMeta } from "@/lib/shareMeta";
import { getT, initI18n, tr, trj } from "@/lib/i18n/server";

// Generic on purpose: the preview must not show the workspace or who sent the link.
export async function generateMetadata() {
  const t = await getT();
  return shareMeta(t("You're invited · Schematrace"), t("Join a workspace on Schematrace and think together on an endless canvas."));
}

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  await initI18n();
  const { token } = await params;
  const inv = await db.invite.findUnique({
    where: { token },
    include: { workspace: { select: { name: true } }, invitedBy: { select: { name: true } } },
  });
  const user = await currentUser();
  const valid = inv && !inv.acceptedAt && inv.expiresAt > new Date();
  const next = `/invite/${token}`;
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-8 bg-gradient-to-br from-brand-50 via-white to-amber-50 p-6">
      <Logo />
      <div className="card w-full max-w-sm space-y-4 p-7 text-center">
        {!valid ? (
          <p>{tr("This invite link has expired, was turned off, or was already used.")}</p>
        ) : (
          <>
            <p>
              {inv.reusable
                ? trj("You're invited to join {workspace} as {role}.", { workspace: <b>{inv.workspace.name}</b>, role: tr(inv.role.toLowerCase()) })
                : trj("{name} invited you to join {workspace} as {role}.", { name: <b>{inv.invitedBy.name}</b>, workspace: <b>{inv.workspace.name}</b>, role: tr(inv.role.toLowerCase()) })}
            </p>
            {user ? (
              <form action={acceptInvite.bind(null, token)}>
                <button className="btn-primary w-full">{tr("Join as {name}", { name: user.name })}</button>
              </form>
            ) : (
              <div className="flex flex-col gap-2">
                <Link className="btn-primary" href={`/signup?next=${encodeURIComponent(next)}`}>{tr("Create an account to join")}</Link>
                <Link className="btn-outline" href={`/login?next=${encodeURIComponent(next)}`}>{tr("I already have an account")}</Link>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
