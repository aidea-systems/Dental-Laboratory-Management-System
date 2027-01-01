import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { TemplateActions } from "@/features/templates/components/template-actions";
import { TemplateEditor } from "@/features/templates/components/template-editor";
import { getTemplate, listStageNames } from "@/features/templates/queries";
import { begin, requireFullTier, requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("templates.edit") };

export default async function TemplatePage({ params }: PageProps<"/vlasnik/predlosci/[id]">) {
  const { id } = await params;
  const reading = begin(() => Promise.all([getTemplate(id), listStageNames()]));
  requireFullTier(await requireRole("owner"));
  const [template, suggestions] = await reading;
  if (!template) notFound();

  return (
    <>
      <BackLink href="/vlasnik/predlosci">{t("templates.backToList")}</BackLink>
      <PageHeader
        title={template.name}
        action={
          <TemplateActions
            template={{ id: template.id, name: template.name, isActive: template.isActive }}
          />
        }
      />
      {template.isActive ? null : (
        <p className="mb-6 flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <Badge tone="warning">{t("templates.inactive")}</Badge>
          {t("templates.inactiveHint")}
        </p>
      )}

      <TemplateEditor key={template.id} template={template} suggestions={suggestions} />
    </>
  );
}
