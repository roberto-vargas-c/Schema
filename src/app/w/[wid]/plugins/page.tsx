import { db } from "@/lib/db";
import { atLeast } from "@/lib/permissions";
import { loadWorkspace } from "@/lib/workspace";
import { addedPlugins } from "@/components/board/plugins/registry";
import { PluginMarketplace, type AppStatus } from "@/components/PluginMarketplace";
import { getT, tr } from "@/lib/i18n/server";
import { KEYSTONE_URL } from "@/lib/keystoneAuth";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Plug-ins") };
}

/** The plug-in marketplace: every plug-in on shelves by category, added to or taken out of this workspace's boards. */
export default async function PluginsPage({ params, searchParams }: {
  params: Promise<{ wid: string }>; searchParams: Promise<{ keystone?: string | string[] }>;
}) {
  const { wid } = await params;
  // /api/keystone/callback comes back with ?keystone=connected, or with what went wrong
  const { keystone: came } = await searchParams;
  const keystoneError = typeof came === "string" && came && came !== "connected" ? tr(came.slice(0, 200)) : undefined;
  const { user, role, workspace } = await loadWorkspace(wid);
  const [keystone, magnific, miro, movies] = await Promise.all([
    db.keystoneConnection.findUnique({ where: { userId: user.id }, select: { accountName: true } }),
    db.magnificConnection.findUnique({ where: { userId: user.id }, select: { keyHint: true } }),
    db.miroConnection.findFirst({ where: { userId: user.id }, orderBy: { updatedAt: "desc" }, select: { teamName: true } }),
    db.movieKeys.findUnique({ where: { userId: user.id }, select: { tmdbHint: true } }),
  ]);
  const apps: AppStatus[] = [
    {
      id: "keystone", name: "Keystone", connected: !!keystone, detail: keystone?.accountName ?? null,
      description: tr("The 3D design companion. Send bubble diagrams to it as a program, show its live models on boards, and get its sheets back."),
      howTo: tr("Add a Keystone model from Embed on any board, or send to it from the Bubble diagram plug-in."),
      connectHref: KEYSTONE_URL() ? `/api/keystone/connect?next=${encodeURIComponent(`/w/${wid}/plugins`)}` : undefined,
      connectError: keystoneError,
    },
    {
      id: "magnific", name: "Magnific", connected: !!magnific, detail: magnific ? tr("Key ending {keyHint}", { keyHint: magnific.keyHint }) : null,
      description: tr("AI renders, repaints and 2× upscales on your own Magnific credits."),
      howTo: tr("Connect it at the top of the AI render plug-in."),
    },
    {
      id: "miro", name: "Miro", connected: !!miro, detail: miro?.teamName ?? null,
      description: tr("Import whole Miro boards, and paste pictures and files copied in Miro."),
      howTo: tr("Use Migrate from Miro on Home, or paste on a board."),
    },
    {
      id: "tmdb", name: "TMDB", connected: !!movies, detail: movies ? tr("Key ending {tmdbHint}", { tmdbHint: movies.tmdbHint }) : null,
      description: tr("Movie search, posters and details for the Movies plug-in, with your own free TMDB key."),
      howTo: tr("Connect it at the top of the Movies plug-in."),
    },
  ];
  return (
    <PluginMarketplace wid={wid} canManage={atLeast(role, "ADMIN")} added={addedPlugins(workspace.removedPlugins)} apps={apps} />
  );
}
