import Link from "next/link";
import { Logo } from "@/components/Logo";
import { initI18n, tr } from "@/lib/i18n/server";
import { LanguagePicker } from "@/components/LanguagePicker";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  await initI18n();
  return (
    <div className="m-stagger flex min-h-full flex-col items-center justify-center gap-8 bg-gradient-to-br from-brand-50 via-white to-amber-50 p-6">
      <Link href="/"><Logo /></Link>
      {children}
      <footer className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-500"><Link href="/terms" className="hover:underline">{tr("Terms")}</Link><Link href="/privacy" className="hover:underline">{tr("Privacy policy")}</Link><LanguagePicker compact className="text-xs" /></footer>
    </div>
  );
}
