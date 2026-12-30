import type { Metadata } from "next";
import { BackLink } from "@/components/layout/back-link";
import { PageHeader, SectionTitle } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { BackupState } from "@/features/backups/components/backup-state";
import { BACKUP_LOG_LENGTH, getBackupStatus, listBackupRuns } from "@/features/backups/queries";
import { begin, requireRole } from "@/lib/auth/session";
import { formatDateTime, formatFileSize } from "@/lib/format";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("backups.title") };

// The log of backups (BUILD_PHASES Phase 10, SRS 23.1). The application makes no backup
// and restores none: a script outside it does, and reports here. This page shows what was
// reported, and whether the last report is a reason to worry.
export default async function BackupsPage() {
  const reading = begin(() => Promise.all([getBackupStatus(), listBackupRuns()]));
  await requireRole("owner");
  const [status, runs] = await reading;

  return (
    <>
      <BackLink href="/vlasnik/postavke">{t("backups.back")}</BackLink>
      <PageHeader title={t("backups.title")} />
      <div className="flex max-w-3xl flex-col gap-6">
        <p className="text-slate-700">{t("backups.intro")}</p>
        <BackupState status={status} />

        <section>
          <SectionTitle>{t("backups.log.title")}</SectionTitle>
          {runs.length === 0 ? (
            <EmptyState
              title={t("backups.log.empty")}
              description={t("backups.log.emptyDescription")}
            />
          ) : (
            <ul aria-label={t("backups.log.title")} className="flex flex-col gap-2">
              {runs.map((run) => (
                <li key={run.id}>
                  <Card className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-slate-900">
                        {formatDateTime(run.finishedAt)}
                      </span>
                      <Badge tone={run.ok ? "success" : "danger"}>
                        {run.ok ? t("backups.log.ok") : t("backups.log.failed")}
                      </Badge>
                    </div>
                    {run.tables !== null ? (
                      <p className="text-sm text-slate-700">
                        {t("backups.log.contents", {
                          tables: run.tables,
                          rows: run.rows ?? 0,
                          files: run.files ?? 0,
                          size: formatFileSize(run.bytes),
                        })}
                      </p>
                    ) : null}
                    {run.destination ? (
                      <p className="text-sm break-words text-slate-600">
                        {t("backups.log.destination", { destination: run.destination })}
                      </p>
                    ) : null}
                    {run.error ? (
                      <p className="text-sm break-words text-red-900">
                        {t("backups.log.error", { error: run.error })}
                      </p>
                    ) : null}
                  </Card>
                </li>
              ))}
            </ul>
          )}
          {runs.length === BACKUP_LOG_LENGTH ? (
            <p className="mt-3 text-sm text-slate-600">
              {t("backups.log.older", { count: BACKUP_LOG_LENGTH })}
            </p>
          ) : null}
        </section>
      </div>
    </>
  );
}
