/**
 * Cookie that remembers, on this browser, the workspace the signed-in person was last in, as "<userId>:<workspaceId>".
 * It backs up User.lastWorkspaceId (see src/lib/lastWorkspace.ts) for when the server copy is missing.
 */
export const LAST_WORKSPACE_COOKIE = "schema_last_ws";

/** Remembers the workspace on this browser for a year. Call from the browser only. */
export function rememberWorkspaceLocally(userId: string, workspaceId: string) {
  const value = encodeURIComponent(`${userId}:${workspaceId}`);
  const secure = location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${LAST_WORKSPACE_COOKIE}=${value}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax${secure}`;
}

/** The workspace id in the cookie, if it was saved for this person. */
export function readLastWorkspaceCookie(raw: string | undefined, userId: string): string | null {
  if (!raw) return null;
  let v: string;
  try { v = decodeURIComponent(raw); } catch { return null; }
  const i = v.indexOf(":");
  if (i < 0 || v.slice(0, i) !== userId) return null;
  return v.slice(i + 1) || null;
}
