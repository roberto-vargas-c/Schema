import Link from "next/link";

/**
 * The line shown wherever an account can be created (sign-up, Google, SSO). Using Schema is a contract, so the
 * Terms are agreed to; the Privacy Policy only informs, so it is acknowledged, not accepted.
 */
export function LegalConsent({ lead = "By signing up" }: { lead?: string }) {
  const link = "font-medium text-brand-700 underline-offset-2 hover:underline";
  return (
    <p className="text-center text-xs leading-relaxed text-slate-500">
      {lead} you agree to the{" "}
      <Link href="/terms" className={link} target="_blank">Terms</Link> and acknowledge the{" "}
      <Link href="/privacy" className={link} target="_blank">Privacy Policy</Link>.
    </p>
  );
}
