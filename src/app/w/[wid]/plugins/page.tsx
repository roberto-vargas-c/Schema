import { db } from "@/lib/db";
import { atLeast } from "@/lib/permissions";
import { loadWorkspace } from "@/lib/workspace";
import { addedPlugins } from "@/components/board/plugins/registry";
import { PluginMarketplace, type AppStatus } from "@/components/PluginMarketplace";

export const metadata = { title: "Plug-ins" };

/** The plug-in marketplace: every plug-in on shelves by category, added to or taken out of this workspace's boards. */
export default async function PluginsPage({ params }: { params: Promise<{ wid: string }> }) {
  const { wid } = await params;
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
      description: "The 3D design companion. Send bubble diagrams to it as a program, show its live models on boards, and get its sheets back.",
      howTo: "Add a Keystone model from Embed on any board, or send to it from the Bubble diagram plug-in.",
    },
    {
      id: "magnific", name: "Magnific", connected: !!magnific, detail: magnific ? `Key ending ${magnific.keyHint}` : null,
      description: "AI renders, repaints and 2× upscales on your own Magnific credits.",
      howTo: "Connect it at the top of the AI render plug-in.",
    },
    {
      id: "miro", name: "Miro", connected: !!miro, detail: miro?.teamName ?? null,
      description: "Import whole Miro boards, and paste pictures and files copied in Miro.",
      howTo: "Use Migrate from Miro on Home, or paste on a board.",
    },
    {
      id: "tmdb", name: "TMDB", connected: !!movies, detail: movies ? `Key ending ${movies.tmdbHint}` : null,
      description: "Movie search, posters and details for the Movies plug-in, with your own free TMDB key.",
      howTo: "Connect it at the top of the Movies plug-in.",
    },
  ];
  return (
    <PluginMarketplace wid={wid} canManage={atLeast(role, "ADMIN")} added={addedPlugins(workspace.removedPlugins)} apps={apps} />
  );
}
