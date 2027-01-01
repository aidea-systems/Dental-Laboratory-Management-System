import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import type { JobClosedReason, JobStatus } from "@/features/jobs/labels";
import { listStaff } from "@/features/production/queries";
import { formatDateTime } from "@/lib/format";
import { begin } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import {
  DELIVERY_STATUS_TONE,
  deliveryMethodName,
  deliveryStatusName,
  stepBeforeDelivery,
  type DeliveryStatus,
} from "../labels";
import { listDeliveries } from "../queries";
import {
  ArchiveJobButton,
  DeliveryMethodSelect,
  DeliveryStepButton,
  MarkDeliveredButton,
  RestoreJobButton,
  UndoDeliveryButton,
} from "./delivery-buttons";

interface CardJob {
  id: string;
  number: string;
  status: JobStatus;
  isArchived: boolean;
  closedReason: JobClosedReason | null;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="break-words text-slate-900">{children}</dd>
    </div>
  );
}

/** Shown at the top of an archived job: what the archive means, and the way back. */
export function ArchivedBanner({ jobId }: { jobId: string }) {
  return (
    <Card className="border-slate-400 bg-slate-100">
      <CardTitle>{t("delivery.archive.bannerTitle")}</CardTitle>
      <CardDescription className="mt-1 mb-4 text-slate-800">
        {t("delivery.archive.bannerDescription")}
      </CardDescription>
      <RestoreJobButton jobId={jobId} />
    </Card>
  );
}

/** A rejected or cancelled job has no delivery; it can go to the archive as it is. */
export function ArchiveClosedCard({ jobId }: { jobId: string }) {
  return (
    <Card>
      <CardTitle>{t("overview.views.archive")}</CardTitle>
      <CardDescription className="mt-1 mb-4">{t("delivery.archive.closedHint")}</CardDescription>
      <ArchiveJobButton jobId={jobId} />
    </Card>
  );
}

/**
 * "Isporuka" on the owner's job card (SRS 13): the method, the status, "Označi kao
 * isporučeno" and, once delivered, the archive. The status follows the job by itself until
 * production is finished; after that the owner moves it by hand.
 */
/** Starts reading what `DeliveryCard` shows, beside the page's role check. */
export function preloadDeliveryCard(jobId: string) {
  void begin(() => listDeliveries(jobId));
  void begin(() => listStaff());
}

export async function DeliveryCard({
  job,
  simple = false,
}: {
  job: CardJob;
  /** A free laboratory: its job has no stages, so the hint speaks of the work. */
  simple?: boolean;
}) {
  const [deliveries, staff] = await Promise.all([listDeliveries(job.id), listStaff()]);
  const current = deliveries.find((delivery) => delivery.isCurrent) ?? null;
  const earlier = deliveries.filter((delivery) => !delivery.isCurrent);
  const status: DeliveryStatus =
    current?.status ?? (job.status === "done" ? "completed" : "waiting");
  const method = current?.method ?? null;
  const nameOf = (id: string | null) =>
    staff.find((person) => person.id === id)?.name ?? t("jobs.history.unknownActor");

  const open = !job.isArchived && job.closedReason === null;
  // The owner moves the delivery by hand only once the job is GOTOVO (SRS 13.1).
  const canMove = open && job.status === "done";
  const step = stepBeforeDelivery(method);

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>{t("delivery.title")}</CardTitle>
        <Badge tone={DELIVERY_STATUS_TONE[status]}>{deliveryStatusName(status)}</Badge>
      </div>

      <div className="mt-4 flex flex-col gap-4">
        {open ? (
          <DeliveryMethodSelect key={method ?? "none"} jobId={job.id} method={method} />
        ) : (
          <dl>
            <Fact label={t("delivery.method.label")}>{deliveryMethodName(method)}</Fact>
          </dl>
        )}

        {status === "delivered" && current ? (
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <Fact label={t("delivery.deliveredAt")}>{formatDateTime(current.deliveredAt)}</Fact>
            <Fact label={t("delivery.confirmedBy")}>{nameOf(current.confirmedBy)}</Fact>
          </dl>
        ) : null}

        {open && job.status !== "done" ? (
          <p className="text-slate-700">
            {simple ? t("simpleWork.deliveryWaitingHint") : t("delivery.waitingHint")}
          </p>
        ) : null}

        {canMove && status !== "delivered" ? (
          method === null || step === null ? (
            <p className="text-slate-700">{t("delivery.methodFirst")}</p>
          ) : (
            <div className="flex flex-wrap gap-3">
              <MarkDeliveredButton jobId={job.id} number={job.number} method={method} />
              {status === step ? (
                <DeliveryStepButton key="back" jobId={job.id} to="completed" />
              ) : (
                <DeliveryStepButton key="forward" jobId={job.id} to={step} />
              )}
            </div>
          )
        ) : null}

        {canMove && status === "delivered" ? (
          <div className="flex flex-col gap-3 border-t border-slate-200 pt-4">
            <p className="text-slate-700">{t("delivery.archive.hint")}</p>
            <div className="flex flex-wrap gap-3">
              <ArchiveJobButton jobId={job.id} />
              <UndoDeliveryButton jobId={job.id} number={job.number} />
            </div>
          </div>
        ) : null}

        {earlier.length > 0 ? (
          <section aria-label={t("delivery.earlier")} className="border-t border-slate-200 pt-4">
            <h3 className="font-semibold text-slate-900">{t("delivery.earlier")}</h3>
            <ul className="mt-2 flex flex-col gap-1">
              {earlier.map((delivery) => (
                <li key={delivery.id} className="text-slate-800">
                  {delivery.deliveredAt
                    ? t("delivery.earlierItem", {
                        date: formatDateTime(delivery.deliveredAt),
                        method: deliveryMethodName(delivery.method),
                      })
                    : deliveryStatusName(delivery.status)}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-slate-600">{t("delivery.earlierNote")}</p>
          </section>
        ) : null}
      </div>
    </Card>
  );
}
