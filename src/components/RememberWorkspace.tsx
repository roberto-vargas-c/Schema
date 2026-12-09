"use client";

import { useEffect } from "react";
import { rememberWorkspaceLocally } from "@/lib/lastWorkspaceCookie";

/** Remembers on this browser the workspace being viewed, as a fallback to the copy saved on the server. */
export function RememberWorkspace({ userId, workspaceId }: { userId: string; workspaceId: string }) {
  useEffect(() => { rememberWorkspaceLocally(userId, workspaceId); }, [userId, workspaceId]);
  return null;
}
