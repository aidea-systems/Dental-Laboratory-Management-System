import type { Metadata } from "next";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { TemplateEditor } from "@/features/templates/components/template-editor";
import { listStageNames } from "@/features/templates/queries";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("templates.new") };

export default async function NewTemplatePage() {
  await requireRole("owner");
  const suggestions = await listStageNames();

  return (
    <>
      <BackLink href="/vlasnik/predlosci">{t("templates.backToList")}</BackLink>
      <PageHeader title={t("templates.new")} />
      <TemplateEditor suggestions={suggestions} />
    </>
  );
}
