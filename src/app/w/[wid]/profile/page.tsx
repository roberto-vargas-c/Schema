import { requireUser } from "@/lib/session";
import { avatarUrl } from "@/lib/avatar";
import { db } from "@/lib/db";
import { APPS } from "@/lib/apps";
import { RHINO_DOWNLOADS } from "@/lib/rhinoPlugin";
import { ProfileForm } from "@/components/ProfileForm";
import { disconnectApp, disconnectKeystone, disconnectMagnific, disconnectMovieKeys } from "@/app/actions/apps";
import { initI18n, tr, trj } from "@/lib/i18n/server";
import { KEYSTONE_URL } from "@/lib/keystoneAuth";

const day = (d: Date) => d.toLocaleDateString("en", { year: "numeric", month: "short", day: "numeric" });

export default async function ProfilePage({ params, searchParams }: {
  params: Promise<{ wid: string }>; searchParams: Promise<{ keystone?: string | string[] }>;
}) {
  await initI18n();
  const { wid } = await params;
  // /api/keystone/callback comes back with ?keystone=connected, or with what went wrong
  const { keystone: came } = await searchParams;
  const keystoneError = typeof came === "string" && came && came !== "connected" ? tr(came.slice(0, 200)) : null;
  const user = await requireUser();
  const [tokens, keystone, magnific, movies] = await Promise.all([
    db.appToken.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } }),
    db.keystoneConnection.findUnique({ where: { userId: user.id } }),
    db.magnificConnection.findUnique({ where: { userId: user.id } }),
    db.movieKeys.findUnique({ where: { userId: user.id }, select: { createdAt: true, tmdbHint: true, omdbHint: true } }),
  ]);
  return (
    <div className="max-w-xl">
      <h1 className="mb-1 text-2xl font-semibold">{tr("Your profile")}</h1>
      <p className="mb-6 text-sm text-slate-500">{tr("Your name and picture show on boards, comments and sticky notes you write.")}</p>
      <ProfileForm user={{ name: user.name, email: user.email, color: user.color, avatar: avatarUrl(user) ?? null }} />

      <h2 className="mb-1 mt-10 text-lg font-semibold">{tr("Connected apps")}</h2>
      <p className="mb-3 text-sm text-slate-500">{tr("Apps you allowed to add to your boards, and accounts your boards read from.")}</p>
      {tokens.length === 0 && !keystone && !magnific && !movies ? (
        <p className="text-sm text-slate-500">{tr("None yet. Keystone can send its sheets and views here (Send to Schema), the embed dialog on a board adds Keystone 3D models, the AI render plug-in connects your Magnific account, and the Movies plug-in your TMDB key.")}</p>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {tokens.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span>
                {trj("{app} can add to your boards", { app: <b>{APPS[t.app]?.name ?? t.app}</b> })}
                <span className="block text-xs text-slate-500">{tr("Connected {v0}", { v0: day(t.createdAt) })}{t.lastUsedAt ? " " + tr("· last used {v0}", { v0: day(t.lastUsedAt) }) : ""}</span>
              </span>
              <form action={disconnectApp.bind(null, t.id)}><button className="btn-ghost border border-slate-200">{tr("Disconnect")}</button></form>
            </li>
          ))}
          {keystone && (
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span>
                {keystone.accountName
                  ? trj("Boards show 3D models from {app} as {accountName}", { app: <b>Keystone</b>, accountName: keystone.accountName })
                  : trj("Boards show 3D models from {app}", { app: <b>Keystone</b> })}
                <span className="block text-xs text-slate-500">{tr("Connected {v0}", { v0: day(keystone.createdAt) })}{keystone.accountEmail ? ` · ${keystone.accountEmail}` : ""}</span>
              </span>
              <form action={disconnectKeystone}><button className="btn-ghost border border-slate-200">{tr("Disconnect")}</button></form>
            </li>
          )}
          {magnific && (
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span>
                {trj("AI renders use your {app} credits", { app: <b>Magnific</b> })}
                <span className="block text-xs text-slate-500">{tr("Connected {v0} · key ending {keyHint}", { v0: day(magnific.createdAt), keyHint: magnific.keyHint })}</span>
              </span>
              <form action={disconnectMagnific}><button className="btn-ghost border border-slate-200">{tr("Disconnect")}</button></form>
            </li>
          )}
          {movies && (
            <li className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span>
                {movies.omdbHint
                  ? trj("The Movies plug-in searches {tmdb} with your key and {omdb} with yours", { tmdb: <b>TMDB</b>, omdb: <b>OMDb</b> })
                  : trj("The Movies plug-in searches {tmdb} with your key", { tmdb: <b>TMDB</b> })}
                <span className="block text-xs text-slate-500">{tr("Connected {v0} · TMDB key ending {tmdbHint}", { v0: day(movies.createdAt), tmdbHint: movies.tmdbHint })}{movies.omdbHint ? " " + tr("· OMDb key ending {omdbHint}", { omdbHint: movies.omdbHint }) : ""}</span>
              </span>
              <form action={disconnectMovieKeys}><button className="btn-ghost border border-slate-200">{tr("Disconnect")}</button></form>
            </li>
          )}
        </ul>
      )}
      {!keystone && KEYSTONE_URL() && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
          <span>
            <b>Keystone</b>
            <span className="block text-xs text-slate-500">{tr("Show your Keystone projects' live 3D models on boards, and send bubble diagrams to them.")}</span>
            {keystoneError && <span className="mt-1 block text-xs text-rose-600" role="alert">{keystoneError}</span>}
          </span>
          <a href={`/api/keystone/connect?next=${encodeURIComponent(`/w/${wid}/profile`)}`} className="btn-primary shrink-0">{tr("Connect to {name}", { name: "Keystone" })}</a>
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
        <span className="min-w-0 flex-1 basis-56">
          <b>{tr("Rhino plug-in")}</b>
          <span className="block text-xs text-slate-500">{tr("A plug-in for Rhino that sends models, views and materials to your boards and renders viewports with AI. Download it, drag the file onto a Rhino window, restart Rhino and run SchemaConnect.")}</span>
        </span>
        <span className="flex shrink-0 gap-2">
          {RHINO_DOWNLOADS.map((d) => (
            <a key={d.rhino} href={d.href} download={d.file} className="btn-ghost border border-slate-200">{tr("For Rhino {version}", { version: d.rhino })}</a>
          ))}
        </span>
      </div>
    </div>
  );
}
