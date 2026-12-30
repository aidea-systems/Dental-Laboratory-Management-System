import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Suspense } from "react";
import { NavigationProgress } from "@/components/layout/navigation-progress";
import { ClientErrors } from "@/components/monitoring/client-errors";
import { AppUpdates } from "@/components/pwa/app-updates";
import { ToastProvider } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import "./globals.css";

// latin-ext carries č, ć, đ, š and ž. The font files are downloaded at build time and
// served from this app, so no visitor's browser contacts Google.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: t("app.name"),
    template: `%s · ${t("app.name")}`,
  },
  description: t("app.description"),
  // A private business tool: keep it out of search engines.
  robots: { index: false, follow: false },
  // On an iPhone's home screen: opened without the browser's bars, under a short name.
  appleWebApp: { capable: true, title: t("pwa.shortName"), statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f766e",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="hr" className={`${inter.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-slate-50 text-slate-900">
        <ToastProvider>
          {/* Reads the address, which is not known while a page is prepared ahead. */}
          <Suspense fallback={null}>
            <NavigationProgress />
          </Suspense>
          <AppUpdates />
          <ClientErrors />
          {children}
        </ToastProvider>
      </body>
    </html>
  );
}
