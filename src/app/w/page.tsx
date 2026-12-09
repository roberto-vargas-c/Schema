import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { workspaceToOpen } from "@/lib/lastWorkspace";

export default async function WorkspacesIndex() {
  const user = await requireUser("/w");
  const wid = await workspaceToOpen(user.id);
  redirect(wid ? `/w/${wid}` : "/w/new");
}
