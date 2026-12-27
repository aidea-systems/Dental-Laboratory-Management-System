import { ClipboardList } from "lucide-react";
import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { PageHeader } from "@/components/layout/page-header";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("employee.home.title") };

// "Moji poslovi" is built in Phase 5. Until then the screen says so.
export default async function EmployeeHomePage() {
  await requireRole("employee");
  return (
    <>
      <PageHeader title={t("employee.home.title")} />
      <ComingSoon icon={<ClipboardList />} description={t("employee.home.soon")} />
    </>
  );
}
