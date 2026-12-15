"use client";

import { useActionState, useTransition } from "react";
import { UserPlus, X } from "lucide-react";
import { addSuperAdmin, removeSuperAdmin } from "@/app/actions/superAdmins";
import type { FormState } from "@/app/actions/auth";

/** Owners add a super admin by email; the person doesn't need an account yet. */
export function AddSuperAdminForm() {
  const [state, add, adding] = useActionState<FormState, FormData>(addSuperAdmin, undefined);
  return (
    <form action={add} className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <input name="email" type="email" required placeholder="name@studio.com" aria-label="Email" className="input min-w-0 flex-1 basis-56" />
        <button className="btn-primary shrink-0" disabled={adding}><UserPlus size={15} /> {adding ? "Adding…" : "Add super admin"}</button>
      </div>
      {state?.error && <p className="text-sm text-rose-600">{state.error}</p>}
      {state?.ok && <p className="text-sm text-brand-700">{state.ok}</p>}
    </form>
  );
}

export function RemoveSuperAdminButton({ email }: { email: string }) {
  const [removing, start] = useTransition();
  return (
    <button type="button" className="btn-ghost shrink-0 px-2 py-1 text-xs text-slate-500 hover:text-rose-600" disabled={removing}
      title={`Remove ${email}`} aria-label={`Remove ${email}`}
      onClick={() => { if (window.confirm(`Remove ${email} as a super admin? They will no longer be able to open the stats page.`)) start(() => removeSuperAdmin(email)); }}>
      <X size={14} /> {removing ? "Removing…" : "Remove"}
    </button>
  );
}
