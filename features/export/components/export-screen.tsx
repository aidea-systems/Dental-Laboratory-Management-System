"use client";

import { Download, FileArchive } from "lucide-react";
import { useActionState, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DateInput } from "@/components/ui/date-input";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import {
  exportClinicsAction,
  exportFinanceAction,
  exportJobBundleAction,
  exportJobsAction,
  exportMaterialsAction,
} from "../actions";
import { BundleFileFailed, BundleTooLarge, saveBundle, saveWorkbook } from "../download";
import { BUNDLE_MAX_JOBS } from "../schemas";
import type { ExportBook } from "../xlsx";

type BookAction = (
  previous: FormState<ExportBook>,
  formData: FormData,
) => Promise<FormState<ExportBook>>;

/**
 * Runs an export action and, when rows come back, makes the workbook and saves it. The
 * rows are not kept: what stays in the form's state is the sentence and the filters.
 */
function useBookExport(action: BookAction) {
  return useActionState<FormState, FormData>(async (_previous, formData) => {
    const result = await action(idleState, formData);
    if (result.status !== "success" || !result.data) {
      return { ...result, data: undefined };
    }
    const file = saveWorkbook(result.data);
    return {
      status: "success",
      message: [t("exports.done", { file }), result.message].filter(Boolean).join(" "),
      values: result.values,
    };
  }, idleState);
}

function Period({ state, hint }: { state: FormState; hint: string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <DateInput
        label={t("exports.from")}
        name="from"
        optional
        hint={hint}
        defaultValue={state.values?.from}
        error={state.fieldErrors?.from}
      />
      <DateInput
        label={t("exports.to")}
        name="to"
        optional
        defaultValue={state.values?.to}
        error={state.fieldErrors?.to}
      />
    </div>
  );
}

function ExportCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardTitle>{title}</CardTitle>
      <CardDescription>{description}</CardDescription>
      <div className="mt-4">{children}</div>
    </Card>
  );
}

function SubmitExcel({ pending, what }: { pending: boolean; what: string }) {
  return (
    <div>
      <Button
        type="submit"
        loading={pending}
        icon={<Download aria-hidden="true" className="size-5" />}
      >
        {t("exports.download")}
        <span className="sr-only"> {what}</span>
      </Button>
    </div>
  );
}

function JobsExport({ clinics }: { clinics: { id: string; name: string }[] }) {
  const [state, action, pending] = useBookExport(exportJobsAction);
  const [scope, setScope] = useState("active");
  const [clinicId, setClinicId] = useState("");
  const [patient, setPatient] = useState(false);

  return (
    <ExportCard title={t("exports.jobs.title")} description={t("exports.jobs.description")}>
      <form action={action} noValidate className="flex flex-col gap-4">
        <FormMessage state={state} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label={t("exports.jobs.scope")}
            name="scope"
            value={scope}
            onChange={(event) => setScope(event.target.value)}
            error={state.fieldErrors?.scope}
          >
            <option value="active">{t("exports.jobs.scopeActive")}</option>
            <option value="archived">{t("exports.jobs.scopeArchived")}</option>
            <option value="all">{t("exports.jobs.scopeAll")}</option>
          </Select>
          <Select
            label={t("exports.jobs.clinic")}
            name="clinicId"
            value={clinicId}
            onChange={(event) => setClinicId(event.target.value)}
            error={state.fieldErrors?.clinicId}
          >
            <option value="">{t("exports.jobs.allClinics")}</option>
            {clinics.map((clinic) => (
              <option key={clinic.id} value={clinic.id}>
                {clinic.name}
              </option>
            ))}
          </Select>
        </div>
        <Period state={state} hint={t("exports.jobs.dateHint")} />
        <Checkbox
          name="patient"
          label={t("exports.jobs.patient")}
          hint={t("exports.jobs.patientHint")}
          checked={patient}
          onChange={(event) => setPatient(event.target.checked)}
        />
        <SubmitExcel pending={pending} what={t("exports.jobs.title")} />
      </form>
    </ExportCard>
  );
}

function MaterialsExport() {
  const [state, action, pending] = useBookExport(exportMaterialsAction);
  const [prices, setPrices] = useState(false);

  return (
    <ExportCard
      title={t("exports.materials.title")}
      description={t("exports.materials.description")}
    >
      <form action={action} noValidate className="flex flex-col gap-4">
        <FormMessage state={state} />
        <Period state={state} hint={t("exports.materials.dateHint")} />
        <Checkbox
          name="prices"
          label={t("exports.materials.prices")}
          hint={t("exports.materials.pricesHint")}
          checked={prices}
          onChange={(event) => setPrices(event.target.checked)}
        />
        <SubmitExcel pending={pending} what={t("exports.materials.title")} />
      </form>
    </ExportCard>
  );
}

function ClinicsExport() {
  const [state, action, pending] = useBookExport(exportClinicsAction);
  return (
    <ExportCard title={t("exports.clinics.title")} description={t("exports.clinics.description")}>
      <form action={action} noValidate className="flex flex-col gap-4">
        <FormMessage state={state} />
        <SubmitExcel pending={pending} what={t("exports.clinics.title")} />
      </form>
    </ExportCard>
  );
}

function FinanceExport() {
  const [state, action, pending] = useBookExport(exportFinanceAction);
  return (
    <ExportCard title={t("exports.finance.title")} description={t("exports.finance.description")}>
      <form action={action} noValidate className="flex flex-col gap-4">
        <FormMessage state={state} />
        <Period state={state} hint={t("exports.finance.dateHint")} />
        <SubmitExcel pending={pending} what={t("exports.finance.title")} />
      </form>
    </ExportCard>
  );
}

function BundleExport() {
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [state, action, pending] = useActionState<FormState, FormData>(
    async (_previous, formData) => {
      const result = await exportJobBundleAction(idleState, formData);
      if (result.status !== "success" || !result.data) {
        return { ...result, data: undefined };
      }
      try {
        const file = await saveBundle(
          result.data,
          `${t("exports.bundle.file")}-${todayInZagreb()}`,
          (done, total) => setProgress({ done, total }),
        );
        return { status: "success", message: t("exports.done", { file }), values: result.values };
      } catch (error) {
        const message =
          error instanceof BundleTooLarge
            ? t("exports.bundle.tooLarge")
            : error instanceof BundleFileFailed
              ? t("exports.bundle.fileFailed", { name: error.path })
              : t("exports.failed");
        return { status: "error", message, values: result.values };
      } finally {
        setProgress(null);
      }
    },
    idleState,
  );

  return (
    <ExportCard title={t("exports.bundle.title")} description={t("exports.bundle.description")}>
      <form action={action} noValidate className="flex flex-col gap-4">
        <FormMessage state={state} />
        <Input
          label={t("exports.bundle.numbers")}
          hint={t("exports.bundle.numbersHint", { count: BUNDLE_MAX_JOBS })}
          name="numbers"
          autoComplete="off"
          defaultValue={state.values?.numbers}
          error={state.fieldErrors?.numbers}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            loading={pending}
            icon={<FileArchive aria-hidden="true" className="size-5" />}
          >
            {t("exports.downloadZip")}
          </Button>
          {progress && progress.total > 0 ? (
            <p role="status" className="text-sm text-slate-700">
              {t("exports.bundle.fetching", { done: progress.done, total: progress.total })}
            </p>
          ) : null}
        </div>
      </form>
    </ExportCard>
  );
}

/** The owner's exports: four workbooks and the archive of jobs (SRS 23.2). */
export function ExportScreen({ clinics }: { clinics: { id: string; name: string }[] }) {
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <JobsExport clinics={clinics} />
      <BundleExport />
      <MaterialsExport />
      <ClinicsExport />
      <FinanceExport />
    </div>
  );
}
