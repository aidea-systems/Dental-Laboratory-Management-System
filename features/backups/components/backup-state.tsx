import { CircleCheck, TriangleAlert } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { formatDateTime } from "@/lib/format";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import type { BackupStatus } from "../queries";

const BACKUPS_PATH: Route = "/vlasnik/postavke/sigurnosne-kopije";

function sentences(status: BackupStatus): { title: string; description: string } {
  switch (status.state) {
    case "ok":
      return {
        title: t("backups.state.ok"),
        description: t("backups.state.okDescription", {
          date: formatDateTime(status.lastOkAt ?? ""),
        }),
      };
    case "failed":
      return {
        title: t("backups.state.failed"),
        description: t("backups.state.failedDescription", {
          date: formatDateTime(status.lastRunAt ?? ""),
        }),
      };
    case "missing":
      return {
        title: t("backups.state.missing"),
        description: t("backups.state.missingDescription", {
          date: formatDateTime(status.lastOkAt ?? ""),
          hours: status.maxAgeHours,
        }),
      };
    case "never":
      return {
        title: t("backups.state.never"),
        description: t("backups.state.neverDescription"),
      };
  }
}

/**
 * Where the backups stand, in words (never colour alone). With `link` it is the alarm on
 * the owner's home screen and leads to the log; a state that is fine shows nothing there.
 */
export function BackupState({ status, link = false }: { status: BackupStatus; link?: boolean }) {
  const fine = status.state === "ok";
  if (link && fine) return null;
  const { title, description } = sentences(status);
  const Icon = fine ? CircleCheck : TriangleAlert;

  return (
    <section
      aria-label={t("backups.title")}
      className={cn(
        "flex gap-3 rounded-2xl border p-4",
        fine
          ? "border-green-300 bg-green-50 text-green-950"
          : status.state === "never"
            ? "border-amber-400 bg-amber-50 text-amber-950"
            : "border-red-300 bg-red-50 text-red-950",
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-6 shrink-0" />
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        <p className="mt-1">{description}</p>
        {!fine && status.state !== "never" && status.state !== "missing" ? (
          <p className="mt-1">
            {status.lastOkAt
              ? t("backups.state.lastGood", { date: formatDateTime(status.lastOkAt) })
              : t("backups.state.noGood")}
          </p>
        ) : null}
        {link ? (
          <Link
            href={BACKUPS_PATH}
            className="mt-1 inline-flex min-h-12 items-center rounded-lg font-medium underline underline-offset-4"
          >
            {t("backups.alertLink")}
          </Link>
        ) : null}
      </div>
    </section>
  );
}
