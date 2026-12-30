"use client";

import { useState } from "react";
import { DateInput } from "@/components/ui/date-input";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { t } from "@/lib/i18n";
import type { FormState } from "@/lib/validation/form-state";
import { JOB_PRIORITIES, type JobPriority } from "../labels";

// The optional details of a job, shared by the form that creates a job and the dialog that
// corrects one. Each group shows what was typed when the form comes back with an error.

export interface JobFieldDefaults {
  priority: JobPriority;
  requestedDate: string | null;
  expectedDate: string | null;
  description: string | null;
  labInstruction: string | null;
  patientName: string | null;
  patientReference: string | null;
  caseDescription: string | null;
}

interface FieldGroupProps {
  state: Pick<FormState<unknown>, "values" | "fieldErrors">;
  initial?: Partial<JobFieldDefaults>;
}

/** Priority and the two dates (D12). */
export function ScheduleFields({ state, initial }: FieldGroupProps) {
  // A select is kept in state: the browser would otherwise put it back to its first choice
  // when the form is shown again after an error.
  const [priority, setPriority] = useState<string>(
    state.values?.priority ?? initial?.priority ?? "normal",
  );

  return (
    <>
      <Select
        label={t("jobs.fields.priority")}
        name="priority"
        value={priority}
        onChange={(event) => setPriority(event.target.value)}
        error={state.fieldErrors?.priority}
      >
        {JOB_PRIORITIES.map((option) => (
          <option key={option} value={option}>
            {t(`jobs.priority.${option}`)}
          </option>
        ))}
      </Select>
      <DateInput
        label={t("jobs.fields.requestedDate")}
        name="requestedDate"
        optional
        defaultValue={state.values?.requestedDate ?? initial?.requestedDate ?? ""}
        error={state.fieldErrors?.requestedDate}
      />
      <DateInput
        label={t("jobs.fields.expectedDate")}
        name="expectedDate"
        optional
        hint={t("jobs.form.expectedHint")}
        defaultValue={state.values?.expectedDate ?? initial?.expectedDate ?? ""}
        error={state.fieldErrors?.expectedDate}
      />
    </>
  );
}

/** What is to be made (everyone on the job sees it) and the note for the laboratory. */
export function DescriptionFields({ state, initial }: FieldGroupProps) {
  return (
    <>
      <Textarea
        label={t("jobs.fields.description")}
        name="description"
        optional
        hint={t("jobs.form.descriptionHint")}
        maxLength={4000}
        defaultValue={state.values?.description ?? initial?.description ?? ""}
        error={state.fieldErrors?.description}
      />
      <Textarea
        label={t("jobs.fields.labInstruction")}
        name="labInstruction"
        optional
        hint={t("jobs.form.labInstructionHint")}
        maxLength={4000}
        defaultValue={state.values?.labInstruction ?? initial?.labInstruction ?? ""}
        error={state.fieldErrors?.labInstruction}
      />
    </>
  );
}

/**
 * Patient data; never shown to employees (D1). The name is required: a job of a clinic
 * always has a patient (the owner, 2026-12-30). The rest is optional, and for a partner
 * laboratory the name is too.
 */
export function PatientFields({
  state,
  initial,
  optional = false,
}: FieldGroupProps & {
  /** A job of a partner laboratory: the name may be left out. */
  optional?: boolean;
}) {
  return (
    <>
      <Input
        label={t("jobs.fields.patientName")}
        name="patientName"
        optional={optional}
        maxLength={160}
        autoComplete="off"
        defaultValue={state.values?.patientName ?? initial?.patientName ?? ""}
        error={state.fieldErrors?.patientName}
      />
      <Input
        label={t("jobs.fields.patientReference")}
        name="patientReference"
        optional
        maxLength={80}
        autoComplete="off"
        defaultValue={state.values?.patientReference ?? initial?.patientReference ?? ""}
        error={state.fieldErrors?.patientReference}
      />
      <Textarea
        label={t("jobs.fields.caseDescription")}
        name="caseDescription"
        optional
        maxLength={4000}
        defaultValue={state.values?.caseDescription ?? initial?.caseDescription ?? ""}
        error={state.fieldErrors?.caseDescription}
        wrapperClassName="sm:col-span-2"
      />
    </>
  );
}
