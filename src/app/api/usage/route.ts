import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser } from "@/lib/session";
import { isPluginId } from "@/components/board/plugins/registry";
import { recordUse } from "@/lib/usage";

const Body = z.object({ kind: z.string().max(40) });

/**
 * Counts a feature being used in the browser, for the super-admin stats page (/admin). Only signed-in people, and only the kinds
 * listed here: "plugin.<id>" when a plug-in panel is opened. Always answers 204, so it never shows up as an error in the app.
 */
export async function POST(req: Request) {
  const user = await currentUser();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (user && parsed.success) {
    const [group, id] = parsed.data.kind.split(".");
    if (group === "plugin" && id && isPluginId(id)) await recordUse(`plugin.${id}`, user.id);
  }
  return new NextResponse(null, { status: 204 });
}
