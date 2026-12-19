import type { Metadata, Viewport } from "next";
import "./globals.css";
import { PRODUCT_NAME, PRODUCT_TAGLINE } from "@/lib/brand";
import { RegisterSW } from "@/components/RegisterSW";
import { LeaveMotion } from "@/components/LeaveMotion";
import { LoadingScreen, RouteLoader } from "@/components/LoadingScreen";
import { THEME_SCRIPT } from "@/components/ThemeToggle";
import { SHARE_DEFAULTS } from "@/lib/shareMeta";
import { LocaleProvider } from "@/lib/i18n";
import { initI18n } from "@/lib/i18n/server";

export const metadata: Metadata = {
  // Link previews need absolute image URLs; APP_URL is not always set at build time.
  metadataBase: new URL(process.env.APP_URL ?? "https://schematrace.app"),
  title: PRODUCT_NAME,
  description: PRODUCT_TAGLINE,
  // Without a preview picture chat apps stretch the bare icon over the whole thumbnail.
  ...SHARE_DEFAULTS,
  appleWebApp: { capable: true, title: PRODUCT_NAME, statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48" },
      { url: "/icons/icon-32.png?v=2", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
    ],
    apple: { url: "/icons/apple-touch-icon.png?v=2", sizes: "180x180" },
  },
};

export const viewport: Viewport = { themeColor: "#0d6b5e", viewportFit: "cover" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await initI18n();
  return (
    <html lang={locale} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body className="antialiased">
        <LocaleProvider locale={locale}>{children}</LocaleProvider>
        <RouteLoader />
        <LoadingScreen />
        <RegisterSW />
        <LeaveMotion />
      </body>
    </html>
  );
}
