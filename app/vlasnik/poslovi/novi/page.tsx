import type { Metadata, Route } from "next";
import Link from "next/link";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { NewJobForm } from "@/features/jobs/components/new-job-form";
import { getJobFormOptions } from "@/features/jobs/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("jobs.new") };

export default async function NewJobPage() {
  const reading = begin(() => getJobFormOptions());
  const owner = await requireRole("owner");
  const options = await reading;
  // A free laboratory makes its jobs with one step: no template is asked for.
  const simple = owner.laboratoryTier === "free";

  // A job needs a dentist of a clinic, a work type and a template. Until all three exist,
  // the page says what is missing and where to add it, instead of a form that cannot work.
  const missing: { text: string; href: Route; link: string }[] = [];
  if (!options.clinics.some((clinic) => clinic.dentists.length > 0)) {
    missing.push({
      text: t("jobs.form.setupClinic"),
      href: "/vlasnik/ordinacije",
      link: t("nav.clinics"),
    });
  }
  if (options.workTypes.length === 0) {
    missing.push({
      text: t("jobs.form.setupWorkType"),
      href: "/vlasnik/vrste-radova",
      link: t("nav.workTypes"),
    });
  }
  if (!simple && options.templates.length === 0) {
    missing.push({
      text: t("jobs.form.setupTemplate"),
      href: "/vlasnik/predlosci",
      link: t("nav.templates"),
    });
  }

  return (
    <>
      <BackLink href="/vlasnik/poslovi">{t("jobs.backToList")}</BackLink>
      <PageHeader title={t("jobs.new")} />
      {missing.length > 0 ? (
        <Card>
          <CardTitle>{t("jobs.form.setupTitle")}</CardTitle>
          <CardDescription className="mt-1">{t("jobs.form.setupDescription")}</CardDescription>
          <ul className="mt-3 flex flex-col gap-1">
            {missing.map((item) => (
              <li key={item.href} className="flex flex-wrap items-center gap-x-3">
                <span className="text-slate-900">{item.text}</span>
                <Link
                  href={item.href}
                  className="inline-flex min-h-12 items-center rounded-lg font-medium text-brand-800 hover:underline"
                >
                  {item.link}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <NewJobForm options={options} simple={simple} />
      )}
    </>
  );
}
