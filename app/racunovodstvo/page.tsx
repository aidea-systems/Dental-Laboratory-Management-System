import { FileText } from "lucide-react";
import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { PageHeader } from "@/components/layout/page-header";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("accountant.home.title") };

// The invoice overview is built in Phase 9. Until then the screen says so.
export default async function AccountantHomePage() {
  await requireRole("accountant");
  return (
    <>
      <PageHeader title={t("accountant.home.title")} />
      <ComingSoon icon={<FileText />} description={t("accountant.home.soon")} />
    </>
  );
}
