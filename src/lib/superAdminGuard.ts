import "server-only";
import { notFound } from "next/navigation";
import { db } from "./db";
import { currentUser } from "./session";
import { normalEmail, superAdminRole, type SuperAdminRole } from "./superAdmin";

/** The account's super-admin role (src/lib/superAdmin.ts), reading its SuperAdminGrant when it isn't an owner. */
export async function loadSuperAdminRole(user: { email: string; emailVerifiedAt: Date | null } | null | undefined): Promise<SuperAdminRole | null> {
  if (!user?.emailVerifiedAt) return null;
  if (superAdminRole(user, false)) return "owner";
  const grant = await db.superAdminGrant.findUnique({ where: { email: normalEmail(user.email) }, select: { email: true } });
  return superAdminRole(user, !!grant);
}

/** Every /admin page starts with this: anyone who isn't a super admin gets the plain "Not found" page, as if it didn't exist. */
export async function requireSuperAdmin() {
  const user = await currentUser();
  const role = await loadSuperAdminRole(user);
  if (!role) notFound();
  return { ...user!, superAdminRole: role };
}
