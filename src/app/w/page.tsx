import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { workspaceToOpen } from "@/lib/lastWorkspace";
import { onboardingState } from "@/lib/onboarding/server";

export default async function WorkspacesIndex() {
  const user = await requireUser("/w");
  // A new account starts on the welcome page (src/app/welcome).
  if ((await onboardingState(user.id)) === "welcome") redirect("/welcome");
  const wid = await workspaceToOpen(user.id);
  redirect(wid ? `/w/${wid}` : "/w/new");
}
