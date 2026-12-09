import { Logo } from "@/components/Logo";
import { requireUser } from "@/lib/session";
import { appFor } from "@/lib/apps";
import { allowApp, denyApp } from "@/app/actions/apps";
import { initI18n, tr, trj } from "@/lib/i18n/server";

// "Allow Keystone to add to your boards?": the consent page of an app connection (see src/lib/apps.ts).
export default async function ConnectAppPage({ params, searchParams }: {
  params: Promise<{ app: string }>; searchParams: Promise<{ redirect_uri?: string; state?: string }>;
}) {
  await initI18n();
  const { app: appId } = await params;
  const { redirect_uri: redirectUri = "", state = "" } = await searchParams;
  const app = appFor(appId, redirectUri);
  const here = `/connect/${encodeURIComponent(appId)}?${new URLSearchParams({ redirect_uri: redirectUri, state })}`;
  const user = await requireUser(here);
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-8 bg-gradient-to-br from-brand-50 via-white to-amber-50 p-6">
      <Logo />
      <div className="card w-full max-w-md space-y-4 p-7">
        {!app ? (
          <>
            <h1 className="text-lg font-semibold">{tr("This link can't connect an app")}</h1>
            <p className="text-sm text-slate-600">{trj("The app that sent you here isn't one this Schema knows, or it sent you from another address. If it is your own Keystone, set {key} on Schema to its address.", { key: <code>KEYSTONE_URL</code> })}</p>
          </>
        ) : (
          <>
            <h1 className="text-lg font-semibold">{tr("Connect {name} to your Schema account?", { name: app.name })}</h1>
            <p className="text-sm text-slate-600">{trj("{name} at {host} asks to:", { name: app.name, host: <b>{new URL(redirectUri).host}</b> })}</p>
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{app.does.map((d) => <li key={d}>{d}</li>)}</ul>
            <p className="text-sm text-slate-600">{trj("It acts as {name} ({email}) and can only reach boards you can edit. You can disconnect it at any time on your profile page.", { name: <b>{user.name}</b>, email: user.email })}</p>
            <div className="flex justify-end gap-2 pt-2">
              <form action={denyApp.bind(null, app.id, redirectUri, state)}><button className="btn-ghost">{tr("Cancel")}</button></form>
              <form action={allowApp.bind(null, app.id, redirectUri, state)}><button className="btn-primary">{tr("Allow")}</button></form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
