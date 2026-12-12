import type { Metadata } from "next";

export const metadata: Metadata = { title: "Stats", robots: { index: false, follow: false } };

/** The super-admin pages. Each page checks access itself (requireSuperAdmin), so a layout can't be the only lock. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-full">{children}</div>;
}
