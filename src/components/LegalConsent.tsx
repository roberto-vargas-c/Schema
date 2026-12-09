"use client";

import Link from "next/link";
import { tr, trj } from "@/lib/i18n";

/**
 * The line shown wherever an account can be created (sign-up, Google, SSO). Using Schema is a contract, so the
 * Terms are agreed to; the Privacy Policy only informs, so it is acknowledged, not accepted.
 */
export function LegalConsent({ lead = tr("By signing up") }: { lead?: string }) {
  const link = "font-medium text-brand-700 underline-offset-2 hover:underline";
  return (
    <p className="text-center text-xs leading-relaxed text-slate-500">
      {trj("{lead} you agree to the {terms} and acknowledge the {privacy}.", {
        lead,
        terms: <Link href="/terms" className={link} target="_blank">{tr("Terms")}</Link>,
        privacy: <Link href="/privacy" className={link} target="_blank">{tr("Privacy Policy")}</Link>,
      })}
    </p>
  );
}
