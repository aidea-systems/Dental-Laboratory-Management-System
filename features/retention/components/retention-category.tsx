"use client";

import { Trash2 } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { FormDialog } from "@/components/ui/form-dialog";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import {
  deleteExpiredJobFilesAction,
  deleteExpiredPatientDataAction,
  setRetentionPeriodAction,
} from "../actions";
import type { RetentionCategory, RetentionJob, RetentionState } from "../schemas";

const DELETE = {
  patient_data: deleteExpiredPatientDataAction,
  job_files: deleteExpiredJobFilesAction,
} as const;

/** The period of a category: a number of years, or empty while none is confirmed. */
function PeriodForm({ category, years }: { category: RetentionCategory; years: number | null }) {
  // Kept in state: React empties a form after its action.
  const [typed, setTyped] = useState(years === null ? "" : String(years));
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    setRetentionPeriodAction.bind(null, category),
    idleState,
  );

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Input
        label={t("retention.yearsLabel")}
        optional
        name="years"
        inputMode="numeric"
        maxLength={3}
        autoComplete="off"
        hint={t("retention.yearsHint")}
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        error={state.fieldErrors?.years}
        wrapperClassName="max-w-xs"
      />
      <div>
        <Button type="submit" loading={pending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}

/** Deletion of one job's data of this category, confirmed by typing the job's number. */
function DeleteButton({ category, job }: { category: RetentionCategory; job: RetentionJob }) {
  const toast = useToast();
  const [asking, setAsking] = useState(false);

  return (
    <>
      <Button
        variant="danger"
        icon={<Trash2 aria-hidden="true" className="size-5" />}
        onClick={() => setAsking(true)}
      >
        {t(`retention.delete.${category}.button`)}
        <span className="sr-only">{` ${job.number}`}</span>
      </Button>
      {asking ? (
        <FormDialog
          onClose={() => setAsking(false)}
          title={t(`retention.delete.${category}.title`, { number: job.number })}
          description={t(`retention.delete.${category}.description`)}
          action={DELETE[category].bind(null, job.jobId)}
          submitLabel={t("retention.delete.submit")}
          onSuccess={(state) => {
            setAsking(false);
            toast.success(state.message ?? "");
          }}
        >
          {(state) => (
            <Input
              label={t("retention.delete.confirmLabel")}
              name="confirm"
              autoComplete="off"
              autoCapitalize="characters"
              hint={t("retention.delete.confirmHint", { number: job.number })}
              defaultValue={state.values?.confirm}
              error={state.fieldErrors?.confirm}
            />
          )}
        </FormDialog>
      ) : null}
    </>
  );
}

function JobRow({ category, job }: { category: RetentionCategory; job: RetentionJob }) {
  return (
    <li>
      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/vlasnik/poslovi/${job.jobId}` as Route}
              className="font-medium text-brand-800 underline underline-offset-2"
            >
              {job.number}
            </Link>
            <Badge tone={job.expired ? "danger" : "warning"}>
              {job.expired ? t("retention.row.expiredBadge") : t("retention.row.soonBadge")}
            </Badge>
          </div>
          <p className="text-sm break-words text-slate-700">{job.clinicName}</p>
          <p className="text-sm text-slate-600">
            {t("retention.row.closed", { date: formatDate(job.closedOn) })}
          </p>
          <p className="text-sm text-slate-600">
            {job.expired
              ? t("retention.row.expired", { date: formatDate(job.expiresOn) })
              : t("retention.row.expires", { date: formatDate(job.expiresOn) })}
          </p>
        </div>
        {job.expired ? <DeleteButton category={category} job={job} /> : null}
      </Card>
    </li>
  );
}

/**
 * One category of retention: what it covers, its period, and the jobs whose period has
 * ended (each with its own deletion) or ends within the notice.
 */
export function RetentionCategoryCard({
  state,
  jobs,
}: {
  state: RetentionState;
  jobs: RetentionJob[];
}) {
  const title = t(`retention.categories.${state.category}.title`);

  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <Card className="flex flex-col gap-4">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{title}</CardTitle>
            <Badge tone={state.years === null ? "neutral" : "info"}>
              {state.years === null
                ? t("retention.noPeriod")
                : tPlural("retention.period", state.years)}
            </Badge>
          </div>
          <CardDescription className="mt-1">
            {t(`retention.categories.${state.category}.description`)}
          </CardDescription>
        </div>
        <PeriodForm category={state.category} years={state.years} />
      </Card>

      {state.years === null ? null : jobs.length === 0 ? (
        <p className="text-sm text-slate-600">{t("retention.none")}</p>
      ) : (
        <ul
          aria-label={t("retention.listLabel", { category: title })}
          className="flex flex-col gap-2"
        >
          {jobs.map((job) => (
            <JobRow key={job.jobId} category={state.category} job={job} />
          ))}
        </ul>
      )}
    </section>
  );
}
