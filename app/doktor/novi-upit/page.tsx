import { Shapes } from "lucide-react";
import type { Metadata } from "next";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { getOwnClinic } from "@/features/clinics/queries";
import { InquiryWizard } from "@/features/inquiries/components/inquiry-wizard";
import { listWorkTypeOptions } from "@/features/inquiries/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { t, tk } from "@/lib/i18n";

export const metadata: Metadata = { title: t("inquiries.form.title") };

// "Novi upit" (SRS 4.1, Method A). The clinic is shown, never asked for: the inquiry goes
// in under the clinic of the account, whatever a browser sends.
export default async function NewInquiryPage() {
  const reading = begin(() => Promise.all([getOwnClinic(), listWorkTypeOptions()]));
  const user = await requireRole("dentist");
  const [clinic, workTypes] = await reading;
  const kind = user.clinicKind;

  return (
    <>
      <BackLink href="/doktor">{t("dentist.jobs.backToList")}</BackLink>
      <PageHeader title={t("inquiries.form.title")} />
      {!clinic ? (
        <Card>
          <EmptyState icon={<Shapes />} title={tk(kind, "dentist.home.noClinic")} />
        </Card>
      ) : workTypes.length === 0 ? (
        <Card>
          <EmptyState icon={<Shapes />} title={t("inquiries.form.noWorkTypes")} />
        </Card>
      ) : (
        <>
          <p className="mb-4 text-slate-700">
            {tk(kind, "inquiries.form.forClinic", { clinic: clinic.name })}
          </p>
          <InquiryWizard userId={user.id} workTypes={workTypes} kind={kind} />
        </>
      )}
    </>
  );
}
