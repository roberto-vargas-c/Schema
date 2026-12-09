import Link from "next/link";
import { initI18n, tr } from "@/lib/i18n/server";

export default async function NotFound() {
  await initI18n();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold">{tr("Not found")}</h1>
      <p className="text-slate-600">{tr("This page doesn't exist, or you don't have access to it.")}</p>
      <Link href="/w" className="btn-primary">{tr("Back to my boards")}</Link>
    </div>
  );
}
