import Link from "next/link";
import { Activity, ArrowLeft, Building2, HardDrive, LayoutDashboard, ShieldCheck, Sparkles, Users, type LucideIcon } from "lucide-react";
import { LogoMark } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ADMIN_VIEWS, adminHref, type AdminView } from "@/lib/adminRange";

const ICONS: Record<AdminView, LucideIcon> = {
  overview: LayoutDashboard, people: Users, workspaces: Building2, features: Sparkles, storage: HardDrive, health: Activity, admins: ShieldCheck,
};

/**
 * The frame of every /admin page: a sidebar with the views (a row of tabs on small screens), and a title bar with the page's
 * controls. `range` is the current range's query, so switching views keeps it.
 */
export function AdminShell({ view, range = "?", title, subtitle, back, actions, children }: {
  view: AdminView; range?: string; title: string; subtitle?: React.ReactNode; back?: { href: string; label: string };
  actions?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh lg:flex">
      <div className="sticky top-0 z-30 border-b border-slate-200 bg-white lg:static lg:w-56 lg:shrink-0 lg:border-b-0 lg:border-r">
      <aside className="lg:sticky lg:top-0 lg:h-dvh">
        <div className="flex items-center gap-2 px-4 pt-3 lg:px-5 lg:pt-5">
          <LogoMark size={22} />
          <span className="font-semibold tracking-tight">Schema</span>
          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500">Admin</span>
          <ThemeToggle className="ml-auto px-2 py-1 text-xs lg:hidden" />
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 py-2 lg:mt-4 lg:flex-col lg:px-3" aria-label="Stats">
          {ADMIN_VIEWS.map((v) => {
            const Icon = ICONS[v.key], on = v.key === view;
            return (
              <Link key={v.key} href={adminHref(v.key, range)} aria-current={on ? "page" : undefined}
                className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm ${on ? "bg-brand-50 font-medium text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}>
                <Icon size={16} className={on ? "text-brand-600" : "text-slate-400"} />{v.label}
              </Link>
            );
          })}
        </nav>
        <div className="hidden px-3 lg:absolute lg:inset-x-0 lg:bottom-4 lg:block">
          <ThemeToggle className="w-full px-3 py-1.5 text-sm" />
          <Link href="/w" className="mt-1 block px-3 py-1 text-xs text-slate-500 hover:text-slate-800">← Back to Schema</Link>
        </div>
      </aside>
      </div>
      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              {back && <Link href={back.href} className="mb-1 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800"><ArrowLeft size={12} />{back.label}</Link>}
              <h1 className="truncate text-2xl font-semibold tracking-tight">{title}</h1>
              {subtitle && <div className="mt-0.5 text-sm text-slate-500">{subtitle}</div>}
            </div>
            {actions && <div className="min-w-0 max-w-full">{actions}</div>}
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
