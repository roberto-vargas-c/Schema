"use server";

import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { isPluginId, togglePin } from "@/components/board/plugins/registry";

/** Pins a plug-in to the signed-in person's board toolbar, or unpins it. Saved to their account, so it follows them to every board and device. */
export async function setPluginPinned(pluginId: string, pinned: boolean): Promise<string[]> {
  const user = await requireUser();
  if (!isPluginId(pluginId)) throw new Error("Unknown plug-in");
  const me = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { pinnedPlugins: true } });
  const next = togglePin(me.pinnedPlugins, pluginId, pinned);
  await db.user.update({ where: { id: user.id }, data: { pinnedPlugins: next }, select: { id: true } });
  return next;
}
