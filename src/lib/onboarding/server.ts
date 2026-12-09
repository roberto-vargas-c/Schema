import "server-only";
import { db } from "../db";

import { asOnboarding, type OnboardingState } from "./state";

/** Where a person is in the first-time onboarding. */
export async function onboardingState(userId: string): Promise<OnboardingState> {
  const row = await db.user.findUnique({ where: { id: userId }, select: { onboarding: true } }).catch(() => null);
  return asOnboarding(row?.onboarding);
}

/**
 * The workspace the welcome page offers to name: the oldest one this person owns and is alone in (the personal
 * workspace every new account gets). Null when they own none, e.g. they only joined a company workspace.
 */
export async function ownWorkspace(userId: string) {
  const owned = await db.workspaceMember.findMany({
    where: { userId, role: "OWNER" },
    orderBy: { workspace: { createdAt: "asc" } },
    select: { workspace: { select: { id: true, name: true, _count: { select: { members: true } } } } },
  });
  const ws = owned.map((m) => m.workspace).find((w) => w._count.members === 1);
  return ws ? { id: ws.id, name: ws.name } : null;
}
