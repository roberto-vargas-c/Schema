import Link from "next/link";
import { resetPassword } from "@/app/actions/auth";
import { peekToken } from "@/lib/auth/tokens";
import { ActionForm } from "@/components/ActionForm";
import { initI18n, tr } from "@/lib/i18n/server";

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  await initI18n();
  const { token } = await params;
  const t = await peekToken(token, "RESET_PASSWORD");
  if (!t) {
    return (
      <div className="card w-full max-w-sm space-y-3 p-7 text-center">
        <h1 className="text-xl font-semibold">{tr("This link has expired")}</h1>
        <p className="text-sm text-slate-600">{tr("Reset links work once, for 1 hour.")}</p>
        <Link href="/forgot" className="btn-primary w-full">{tr("Send a new link")}</Link>
      </div>
    );
  }
  return (
    <div className="card w-full max-w-sm space-y-4 p-7">
      <h1 className="text-xl font-semibold">{tr("Choose a new password")}</h1>
      <p className="text-sm text-slate-600">{tr("For {email}. You'll be signed out on your other devices.", { email: t.user.email })}</p>
      <ActionForm action={resetPassword.bind(null, token)} submit={tr("Save password")}>
        <div>
          <label className="label" htmlFor="password">{tr("New password")}</label>
          <input className="input" id="password" name="password" type="password" required minLength={8} autoComplete="new-password" autoFocus />
        </div>
        <div>
          <label className="label" htmlFor="confirm">{tr("Repeat it")}</label>
          <input className="input" id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" />
        </div>
      </ActionForm>
    </div>
  );
}
