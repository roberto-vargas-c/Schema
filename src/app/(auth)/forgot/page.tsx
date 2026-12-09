import Link from "next/link";
import { requestPasswordReset } from "@/app/actions/auth";
import { ActionForm } from "@/components/ActionForm";
import { initI18n, tr } from "@/lib/i18n/server";

export default async function ForgotPage() {
  await initI18n();
  return (
    <div className="card w-full max-w-sm space-y-4 p-7">
      <h1 className="text-xl font-semibold">{tr("Reset your password")}</h1>
      <p className="text-sm text-slate-600">{tr("Enter your email and we'll send you a link to choose a new password.")}</p>
      <ActionForm action={requestPasswordReset} submit={tr("Send reset link")} hideOnOk>
        <div>
          <label className="label" htmlFor="email">{tr("Email")}</label>
          <input className="input" id="email" name="email" type="email" required autoComplete="email" autoFocus />
        </div>
      </ActionForm>
      <p className="text-center text-sm"><Link className="font-medium text-brand-700" href="/login">{tr("Back to log in")}</Link></p>
    </div>
  );
}
