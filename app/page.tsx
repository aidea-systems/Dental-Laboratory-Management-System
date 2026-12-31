import type { Metadata } from "next";
import { Landing } from "@/features/site/components/landing";
import { t } from "@/lib/i18n";

// "/" is the public website (the owner, 2026-12-31). It reads no session and nothing
// from the database, so it is prepared once, at build time. A signed-in visitor never
// sees it: the proxy sends them on to /ulaz, and from there to the home of their role.
export const metadata: Metadata = {
  title: { absolute: t("site.title") },
  description: t("site.description"),
  // The one page of the site a search engine may list.
  robots: { index: true, follow: false },
};

export default function WebsitePage() {
  return <Landing />;
}
