import { ClipboardList } from "lucide-react";
import type { Metadata } from "next";
import { ComingSoon } from "@/components/layout/coming-soon";
import { PageHeader } from "@/components/layout/page-header";
import { FormMessage } from "@/components/ui/form-message";
import { getOwnClinic } from "@/features/clinics/queries";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("dentist.home.title") };

// Sending and following orders is built in Phase 4. Until then the screen says so.
export default async function DentistHomePage() {
  await requireRole("dentist");
  const clinic = await getOwnClinic();

  return (
    <>
      <PageHeader title={t("dentist.home.title")} />
      {clinic ? null : (
        <FormMessage
          className="mb-4"
          state={{ status: "error", message: t("dentist.home.noClinic") }}
        />
      )}
      <ComingSoon icon={<ClipboardList />} description={t("dentist.home.soon")} />
    </>
  );
}
