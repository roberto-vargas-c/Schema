"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { loadSuperAdminRole } from "@/lib/superAdminGuard";
import { normalEmail, superAdminEmails } from "@/lib/superAdmin";
import type { FormState } from "./auth";

/** Only owners (SUPER_ADMIN_EMAILS) add or remove super admins; to anyone else these actions do nothing. */
async function requireOwner() {
  const user = await currentUser();
  if ((await loadSuperAdminRole(user)) !== "owner") throw new Error("Not found");
  return user!;
}

const emailSchema = z.string().trim().toLowerCase().pipe(z.string().email("Enter an email address like name@studio.com"));
const refresh = () => { revalidatePath("/admin"); revalidatePath("/w", "layout"); };

export async function addSuperAdmin(_: FormState, form: FormData): Promise<FormState> {
  const owner = await requireOwner();
  const e = emailSchema.safeParse(form.get("email"));
  if (!e.success) return { error: e.error.issues[0].message };
  if (superAdminEmails().includes(e.data)) return { error: `${e.data} is an owner already.` };
  if (await db.superAdminGrant.findUnique({ where: { email: e.data } })) return { error: `${e.data} is a super admin already.` };
  await db.superAdminGrant.create({ data: { email: e.data, addedById: owner.id } });
  refresh();
  const account = await db.user.findUnique({ where: { email: e.data }, select: { emailVerifiedAt: true } });
  return {
    ok: !account ? `Added ${e.data}. They'll get access once they sign up with that email and verify it.`
      : !account.emailVerifiedAt ? `Added ${e.data}. They'll get access once they verify their email.`
      : `Added ${e.data}. They can open the stats page now.`,
  };
}

export async function removeSuperAdmin(email: string) {
  await requireOwner();
  await db.superAdminGrant.deleteMany({ where: { email: normalEmail(email) } });
  refresh();
}
