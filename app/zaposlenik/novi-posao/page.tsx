import { ClipboardX } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { NewJobForm } from "@/features/jobs/components/new-job-form";
import { getJobFormOptionsByRight } from "@/features/jobs/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("jobs.new") };

// "Novi posao" for an employee the owner gave the right to (the owner, 2027-01-01: "we do
// this so that senior worker can create jobs when owner is not around"). It is the
// owner's form. For every other employee the page does not exist: the lists come from a
// function that gives them only to whoever may create a job.
export default async function EmployeeNewJobPage() {
  const reading = begin(() => getJobFormOptionsByRight());
  const user = await requireRole("employee");
  const options = await reading;
  if (!user.canCreateJobs || !options) notFound();

  // A job needs a doctor of a clinic, a kind of work and a template. They are the owner's
  // to add, so the page says what is missing and whom to ask.
  const ready =
    options.clinics.some((clinic) => clinic.dentists.length > 0) &&
    options.workTypes.length > 0 &&
    options.templates.length > 0;

  return (
    <>
      <BackLink href="/zaposlenik">{t("production.job.back")}</BackLink>
      <PageHeader title={t("jobs.new")} />
      {ready ? (
        <NewJobForm options={options} home="employee" />
      ) : (
        <Card>
          <EmptyState
            icon={<ClipboardX />}
            title={t("production.newJob.notReady")}
            description={t("production.newJob.notReadyHint")}
          />
        </Card>
      )}
    </>
  );
}
