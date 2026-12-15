/**
 * Super admins: the people who run Schema itself (not a workspace's admins). They, and only they, can open the stats page at
 * /admin, which only they see linked in the app sidebar, and which answers "Not found" to everyone else. The list is the SUPER_ADMIN_EMAILS variable
 * (comma-separated, set in wrangler.jsonc); when it is empty nobody is a super admin. The account's email must be verified.
 */
export function superAdminEmails(env: string | undefined = process.env.SUPER_ADMIN_EMAILS): string[] {
  return (env ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
}

export function isSuperAdmin(
  user: { email: string; emailVerifiedAt: Date | null } | null | undefined,
  env: string | undefined = process.env.SUPER_ADMIN_EMAILS,
): boolean {
  if (!user?.emailVerifiedAt) return false;
  return superAdminEmails(env).includes(user.email.trim().toLowerCase());
}
