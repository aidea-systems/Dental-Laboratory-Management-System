"use client";

import { ListOrdered, Pencil } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { StageListEditor } from "@/features/templates/components/stage-list-editor";
import { WorkTypesField } from "@/features/work-types/components/work-types-field";
import { KINDS_FIELD, kindRows, readKindRows } from "@/features/work-types/job-kinds";
import { t, tk } from "@/lib/i18n";
import type { FormState } from "@/lib/validation/form-state";
import { saveJobStagesAction, updateJobAction } from "../actions";
import { jobTitle } from "../labels";
import type { JobDetail, JobEditOptions, UpcomingStages } from "../queries";
import { DescriptionFields, PatientFields, ScheduleFields } from "./job-detail-fields";

type EditableJob = Pick<
  JobDetail,
  | "id"
  | "number"
  | "dentistId"
  | "kinds"
  | "priority"
  | "requestedDate"
  | "expectedDate"
  | "description"
  | "labInstruction"
  | "patientName"
  | "patientReference"
  | "caseDescription"
  | "clinicKind"
>;

function EditFields({
  state,
  job,
  options,
}: {
  state: FormState;
  job: EditableJob;
  options: JobEditOptions;
}) {
  const [dentistId, setDentistId] = useState(state.values?.dentistId ?? job.dentistId);
  // The list as it was sent, when the form is shown again after an error.
  const [kinds, setKinds] = useState(
    () => readKindRows(state.values?.[KINDS_FIELD]) ?? kindRows(job.kinds),
  );

  const kind = job.clinicKind;

  return (
    <>
      <input type="hidden" name="clinicKind" value={kind} />
      <Select
        label={tk(kind, "jobs.fields.dentist")}
        name="dentistId"
        value={dentistId}
        onChange={(event) => setDentistId(event.target.value)}
        error={state.fieldErrors?.dentistId}
      >
        {options.dentists.map((dentist) => (
          <option key={dentist.id} value={dentist.id}>
            {dentist.name}
          </option>
        ))}
      </Select>
      <WorkTypesField
        value={kinds}
        onChange={setKinds}
        options={options.workTypes}
        error={state.fieldErrors?.[KINDS_FIELD]}
      />
      <ScheduleFields state={state} initial={job} />
      <DescriptionFields state={state} initial={job} />
      <PatientFields state={state} initial={job} optional={kind === "laboratory"} />
    </>
  );
}

/** Opens the dialog in which the owner corrects a job's details. */
export function EditJobButton({ job, options }: { job: EditableJob; options: JobEditOptions }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="secondary"
        icon={<Pencil aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t("jobs.card.edit")}
      </Button>
      {open ? (
        <FormDialog
          title={t("jobs.card.editTitle", { number: jobTitle(job) })}
          submitLabel={t("common.save")}
          action={updateJobAction.bind(null, job.id)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => <EditFields state={state} job={job} options={options} />}
        </FormDialog>
      ) : null}
    </>
  );
}

/**
 * Opens the dialog in which the owner changes the stages of this job that have not started
 * yet. The template the job was made from is not touched.
 */
export function EditStagesButton({
  job,
  upcoming,
  suggestions,
}: {
  job: Pick<JobDetail, "id" | "number" | "patientName">;
  upcoming: UpcomingStages;
  suggestions: string[];
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="secondary"
        icon={<ListOrdered aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t("jobs.card.editStages")}
      </Button>
      {open ? (
        <FormDialog
          title={t("jobs.card.editStagesTitle", { number: jobTitle(job) })}
          description={t("jobs.card.editStagesHint")}
          submitLabel={t("jobs.card.saveStages")}
          action={saveJobStagesAction.bind(null, job.id)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <>
              {upcoming.fixed.length > 0 ? (
                <div>
                  <p className="text-sm font-medium text-slate-800">
                    {t("jobs.card.startedStages")}
                  </p>
                  <ul className="mt-1 text-slate-700">
                    {upcoming.fixed.map((stage) => (
                      <li key={stage.number}>{`${stage.number}. ${stage.name}`}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div>
                <p className="mb-2 text-sm font-medium text-slate-800">
                  {t("jobs.card.upcomingStages")}
                </p>
                <StageListEditor
                  initial={upcoming.pending}
                  suggestions={suggestions}
                  error={state.fieldErrors?.stages}
                  showMissingNames={state.status === "error"}
                  firstNumber={upcoming.firstNumber}
                />
              </div>
            </>
          )}
        </FormDialog>
      ) : null}
    </>
  );
}
