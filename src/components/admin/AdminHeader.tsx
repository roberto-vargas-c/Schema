import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** The bar at the top of every /admin page, with the range picker or a way back, and the page's sections to jump to. */
export function AdminHeader({ title, subtitle, back, right, nav = [] }: {
  title: string; subtitle?: React.ReactNode; back?: { href: string; label: string }; right?: React.ReactNode; nav?: { id: string; label: string }[];
}) {
  return (
    <header className="sticky top-0 z-20 -mx-4 border-b border-slate-200 bg-white px-4 py-3 sm:-mx-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          {back && <Link href={back.href} className="mb-0.5 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800"><ArrowLeft size={12} />{back.label}</Link>}
          <h1 className="truncate text-xl font-semibold">{title}</h1>
          {subtitle && <div className="text-xs text-slate-500">{subtitle}</div>}
        </div>
        {right}
      </div>
      {nav.length > 0 && (
        <nav className="-mb-1 mt-2 flex gap-3 overflow-x-auto text-sm text-slate-500">
          {nav.map((n) => <a key={n.id} href={`#${n.id}`} className="shrink-0 hover:text-slate-900">{n.label}</a>)}
        </nav>
      )}
    </header>
  );
}
