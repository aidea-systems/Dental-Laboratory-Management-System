import { ChevronRight, ListChecks, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CatalogueTabs } from "@/components/layout/owner-sections";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { listTemplates } from "@/features/templates/queries";
import { begin, requireFullTier, requireRole } from "@/lib/auth/session";
import { t, tPlural } from "@/lib/i18n";

export const metadata: Metadata = { title: t("templates.title") };

function NewTemplateLink() {
  return (
    <Link href="/vlasnik/predlosci/novi" className={buttonClasses()}>
      <Plus aria-hidden="true" className="size-5" />
      {t("templates.new")}
    </Link>
  );
}

export default async function TemplatesPage() {
  const reading = begin(() => listTemplates());
  requireFullTier(await requireRole("owner"));
  const templates = await reading;

  return (
    <>
      <CatalogueTabs current="/vlasnik/predlosci" />
      <PageHeader title={t("templates.title")} action={<NewTemplateLink />} />
      {templates.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ListChecks />}
            title={t("templates.empty")}
            description={t("templates.emptyHint")}
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {templates.map((template) => (
            <li key={template.id}>
              <Link
                href={`/vlasnik/predlosci/${template.id}`}
                className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
              >
                <Card className="flex min-h-16 items-center justify-between gap-3 hover:border-brand-300">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-lg font-semibold text-slate-900">
                      <span className="break-words">{template.name}</span>
                      {template.isActive ? null : (
                        <Badge tone="warning">{t("templates.inactive")}</Badge>
                      )}
                    </p>
                    {template.description ? (
                      <p className="break-words text-slate-700">{template.description}</p>
                    ) : null}
                    <p className="text-sm text-slate-600">
                      {tPlural("templates.stageCount", template.stageCount)}
                    </p>
                  </div>
                  <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-slate-400" />
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
