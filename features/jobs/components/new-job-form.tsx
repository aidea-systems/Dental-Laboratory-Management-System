"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { t, tk, tPlural } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { createJobAction } from "../actions";
import type { JobFormOptions } from "../queries";
import type { CreatedJob } from "../schemas";
import { DescriptionFields, PatientFields, ScheduleFields } from "./job-detail-fields";

/** Where the form leads after a job is created, and where "Odustani" leads. */
type JobFormHome = "owner" | "employee";
const HOMES = {
  owner: { job: "/vlasnik/poslovi", list: "/vlasnik/poslovi" },
  employee: { job: "/zaposlenik/poslovi", list: "/zaposlenik" },
} as const satisfies Record<JobFormHome, { job: string; list: Route }>;

/** When there is only one thing to choose, it is chosen already. */
function onlyId(options: { id: string }[]): string {
  return options.length === 1 ? (options[0]?.id ?? "") : "";
}

function CreateForm({
  options,
  simple,
  home,
  onCreated,
}: {
  options: JobFormOptions;
  simple: boolean;
  home: JobFormHome;
  onCreated: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [state, formAction, pending] = useActionState<FormState<CreatedJob>, FormData>(
    createJobAction,
    idleState as FormState<CreatedJob>,
  );

  const dentistsOf = (clinic: string) =>
    options.clinics.find((option) => option.id === clinic)?.dentists ?? [];

  // The four required choices are kept in state: a select does not keep its value by
  // itself when the form is shown again after an error.
  const [clinicId, setClinicId] = useState(() => onlyId(options.clinics));
  const [dentistId, setDentistId] = useState(() => onlyId(dentistsOf(onlyId(options.clinics))));
  const [workTypeId, setWorkTypeId] = useState(() => onlyId(options.workTypes));
  const [templateId, setTemplateId] = useState(() => onlyId(options.templates));

  const dentists = dentistsOf(clinicId);
  // A partner laboratory has a contact person where a clinic has a dentist, and its job
  // needs no patient.
  const kind = options.clinics.find((option) => option.id === clinicId)?.kind ?? "clinic";

  function chooseClinic(id: string) {
    setClinicId(id);
    setDentistId(onlyId(dentistsOf(id)));
  }

  // Each result is handled once, whatever else makes this component render again.
  const handled = useRef<FormState<CreatedJob> | null>(null);
  useEffect(() => {
    if (state.status !== "success" || handled.current === state) return;
    handled.current = state;
    if (state.message) toast.success(state.message);
    onCreated();
    router.push(state.data ? `${HOMES[home].job}/${state.data.id}` : HOMES[home].list);
  }, [state, toast, router, onCreated, home]);

  return (
    <form action={formAction} noValidate className="flex flex-col gap-6">
      <FormMessage reveal state={state.status === "error" ? state : { status: "idle" }} />
      <input type="hidden" name="clinicKind" value={kind} />

      <Card>
        <CardTitle>{t("jobs.form.requiredTitle")}</CardTitle>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Select
            label={t("jobs.fields.clinic")}
            name="clinicId"
            placeholder={t("jobs.form.selectClinic")}
            value={clinicId}
            onChange={(event) => chooseClinic(event.target.value)}
            error={state.fieldErrors?.clinicId}
          >
            {options.clinics.map((clinic) => (
              <option key={clinic.id} value={clinic.id}>
                {clinic.kind === "laboratory"
                  ? t("clinics.kind.named", { name: clinic.name })
                  : clinic.name}
              </option>
            ))}
          </Select>
          <Select
            label={tk(kind, "jobs.fields.dentist")}
            name="dentistId"
            placeholder={
              clinicId ? tk(kind, "jobs.form.selectDentist") : t("jobs.form.selectDentistFirst")
            }
            value={dentistId}
            onChange={(event) => setDentistId(event.target.value)}
            disabled={dentists.length === 0}
            hint={clinicId && dentists.length === 0 ? tk(kind, "jobs.form.noDentists") : undefined}
            error={state.fieldErrors?.dentistId}
          >
            {dentists.map((dentist) => (
              <option key={dentist.id} value={dentist.id}>
                {dentist.name}
              </option>
            ))}
          </Select>
          <Select
            label={t("jobs.fields.workType")}
            name="workTypeId"
            placeholder={t("jobs.form.selectWorkType")}
            value={workTypeId}
            onChange={(event) => setWorkTypeId(event.target.value)}
            error={state.fieldErrors?.workTypeId}
          >
            {options.workTypes.map((workType) => (
              <option key={workType.id} value={workType.id}>
                {workType.name}
              </option>
            ))}
          </Select>
          {simple ? (
            // A free laboratory has no templates and no price list: the price is typed.
            <Input
              label={t("simpleWork.priceField")}
              name="price"
              hint={t("simpleWork.priceHint")}
              inputMode="decimal"
              autoComplete="off"
              maxLength={20}
              defaultValue={state.values?.price ?? ""}
              error={state.fieldErrors?.price}
            />
          ) : (
            <Select
              label={t("jobs.fields.template")}
              name="templateId"
              placeholder={t("jobs.form.selectTemplate")}
              value={templateId}
              onChange={(event) => setTemplateId(event.target.value)}
              error={state.fieldErrors?.templateId}
            >
              {options.templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {`${template.name} (${tPlural("templates.stageCount", template.stageCount)})`}
                </option>
              ))}
            </Select>
          )}
        </div>
        {simple ? null : (
          <p className="mt-3 text-sm text-slate-600">{t("jobs.form.templateHint")}</p>
        )}
      </Card>

      <Card>
        <CardTitle>{t("jobs.form.datesTitle")}</CardTitle>
        <div className="mt-4 grid gap-4 sm:grid-cols-3 sm:items-end">
          <ScheduleFields state={state} />
        </div>
      </Card>

      <Card>
        <CardTitle>{t("jobs.form.detailsTitle")}</CardTitle>
        <div className="mt-4 flex flex-col gap-4">
          <DescriptionFields state={state} />
        </div>
      </Card>

      <Card>
        <CardTitle>{t("jobs.form.patientTitle")}</CardTitle>
        <CardDescription className="mt-1">{tk(kind, "jobs.form.patientHint")}</CardDescription>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <PatientFields state={state} optional={kind === "laboratory"} />
        </div>
      </Card>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" loading={pending}>
          {t("jobs.form.submit")}
        </Button>
        <Link href={HOMES[home].list} className={buttonClasses({ variant: "secondary" })}>
          {t("common.cancel")}
        </Link>
      </div>
    </form>
  );
}

/**
 * Method B (SRS 4.1): the owner registers a job. Only clinic, dentist, work type and
 * template are required; the job starts as soon as it is saved.
 *
 * Next.js keeps a page it navigates away from, with everything typed into it. After a job
 * is created the form is therefore replaced by a fresh one, so "Novi posao" opens empty
 * the next time.
 */
export function NewJobForm({
  options,
  simple = false,
  home = "owner",
}: {
  options: JobFormOptions;
  /** A free laboratory: no template to choose, and a price to type. */
  simple?: boolean;
  /** Whose pages the form leads back to: the owner's, or those of an employee who can create jobs. */
  home?: JobFormHome;
}) {
  const [version, setVersion] = useState(0);

  return (
    <CreateForm
      key={version}
      options={options}
      simple={simple}
      home={home}
      onCreated={() => setVersion((current) => current + 1)}
    />
  );
}
