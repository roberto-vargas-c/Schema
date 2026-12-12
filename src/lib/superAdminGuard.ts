import "server-only";
import { notFound } from "next/navigation";
import { currentUser } from "./session";
import { isSuperAdmin } from "./superAdmin";

/** Every /admin page starts with this: anyone who isn't a super admin gets the plain "Not found" page, as if it didn't exist. */
export async function requireSuperAdmin() {
  const user = await currentUser();
  if (!isSuperAdmin(user)) notFound();
  return user!;
}
