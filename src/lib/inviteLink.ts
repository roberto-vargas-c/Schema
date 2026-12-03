import type { WorkspaceRole } from "@prisma/client";

/** How long a workspace's open invite link can work, in days. */
export const INVITE_LINK_DAYS = [1, 7, 30] as const;
/** Roles an open invite link can give. Owner is left out: ownership is never handed to whoever holds a link. */
export const INVITE_LINK_ROLES = ["ADMIN", "MEMBER", "VIEWER"] as const satisfies readonly WorkspaceRole[];

export type InviteLinkInfo = { url: string; role: WorkspaceRole; expiresAt: string; uses: number };
