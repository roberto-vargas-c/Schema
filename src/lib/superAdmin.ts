/**
 * Super admins: the people who run Schema itself (not a workspace's admins). They, and only they, can open the stats page at
 * /admin, which only they see linked in the app sidebar and which answers "Not found" to everyone else.
 *
 * Two kinds: owners, the accounts in the SUPER_ADMIN_EMAILS variable (comma-separated, set in wrangler.jsonc), and people an
 * owner added on the stats page (SuperAdminGrant rows, by email). Only owners can add or remove super admins, and an owner can't
 * be removed from the page. Either way the account's email must be verified. With the variable empty there are no owners.
 */
export function superAdminEmails(env: string | undefined = process.env.SUPER_ADMIN_EMAILS): string[] {
  return (env ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
}

export const normalEmail = (email: string) => email.trim().toLowerCase();

type Account = { email: string; emailVerifiedAt: Date | null } | null | undefined;

/** An owner: on SUPER_ADMIN_EMAILS, with a verified email. */
export function isOwner(user: Account, env: string | undefined = process.env.SUPER_ADMIN_EMAILS): boolean {
  if (!user?.emailVerifiedAt) return false;
  return superAdminEmails(env).includes(normalEmail(user.email));
}

export type SuperAdminRole = "owner" | "admin";

/** The account's super-admin role, given whether its email has a SuperAdminGrant; null for everyone else. */
export function superAdminRole(user: Account, granted: boolean, env: string | undefined = process.env.SUPER_ADMIN_EMAILS): SuperAdminRole | null {
  if (!user?.emailVerifiedAt) return null;
  if (isOwner(user, env)) return "owner";
  return granted ? "admin" : null;
}

/** Owners or added super admins. */
export function isSuperAdmin(user: Account, env: string | undefined = process.env.SUPER_ADMIN_EMAILS, granted = false): boolean {
  return superAdminRole(user, granted, env) !== null;
}
