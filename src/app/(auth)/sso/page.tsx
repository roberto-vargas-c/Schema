import Link from "next/link";
import { startSso } from "@/app/actions/auth";
import { ActionForm } from "@/components/ActionForm";
import { LegalConsent } from "@/components/LegalConsent";
import { initI18n, tr } from "@/lib/i18n/server";

export default async function SsoPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  await initI18n();
  const { next } = await searchParams;
  return (
    <div className="card w-full max-w-sm space-y-4 p-7">
      <h1 className="text-xl font-semibold">{tr("Sign in with SSO")}</h1>
      <p className="text-sm text-slate-600">{tr("Enter your work email. We'll send you to your company's sign-in page.")}</p>
      <ActionForm action={startSso} submit={tr("Continue")}>
        {next && <input type="hidden" name="next" value={next} />}
        <div>
          <label className="label" htmlFor="email">{tr("Work email")}</label>
          <input className="input" id="email" name="email" type="email" required autoComplete="email" autoFocus placeholder={"you@studio.com"} />
        </div>
      </ActionForm>
      <LegalConsent lead={tr("If this is your first sign-in, an account is created for you. By continuing")} />
      <p className="text-center text-sm"><Link className="font-medium text-brand-700" href="/login">{tr("Log in with a password")}</Link></p>
    </div>
  );
}
