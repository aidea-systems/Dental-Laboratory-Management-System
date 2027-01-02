"use client";

import { Pencil, Reply } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { jobTitle } from "@/features/jobs/labels";
import type { Option } from "@/features/jobs/queries";
import type { ClinicKind } from "@/features/clinics/kind";
import { t, tk } from "@/lib/i18n";
import type { FormState } from "@/lib/validation/form-state";
import { answerInquiryInfoAction, updateInquiryAction } from "../actions";
import { MAX_INQUIRY_MESSAGE_LENGTH } from "../schemas";

// What a dentist can do with an inquiry the laboratory has not accepted yet: correct it,
// and answer when the laboratory asks for more (BUILD_PHASES Phase 4).

export interface EditableInquiry {
  id: string;
  number: string;
  workTypeId: string;
  requestedDate: string | null;
  description: string | null;
  patientName: string | null;
  patientReference: string | null;
  caseDescription: string | null;
}

function EditFields({
  state,
  inquiry,
  workTypes,
  kind,
}: {
  state: FormState;
  inquiry: EditableInquiry;
  workTypes: Option[];
  kind: ClinicKind | null;
}) {
  const [workTypeId, setWorkTypeId] = useState(state.values?.workTypeId ?? inquiry.workTypeId);

  return (
    <>
      <Select
        label={t("jobs.fields.workType")}
        name="workTypeId"
        value={workTypeId}
        onChange={(event) => setWorkTypeId(event.target.value)}
        error={state.fieldErrors?.workTypeId}
      >
        {workTypes.map((workType) => (
          <option key={workType.id} value={workType.id}>
            {workType.name}
          </option>
        ))}
      </Select>
      <Textarea
        label={t("jobs.fields.description")}
        name="description"
        optional
        hint={t("inquiries.form.descriptionHint")}
        maxLength={4000}
        rows={4}
        defaultValue={state.values?.description ?? inquiry.description ?? ""}
        error={state.fieldErrors?.description}
      />
      <DateInput
        label={t("inquiries.form.requestedDate")}
        name="requestedDate"
        optional
        hint={t("inquiries.form.requestedDateHint")}
        defaultValue={state.values?.requestedDate ?? inquiry.requestedDate ?? ""}
        error={state.fieldErrors?.requestedDate}
      />
      <p className="text-sm text-slate-600">{tk(kind, "inquiries.form.patientHint")}</p>
      <Input
        label={t("jobs.fields.patientName")}
        name="patientName"
        optional={kind === "laboratory"}
        maxLength={160}
        autoComplete="off"
        defaultValue={state.values?.patientName ?? inquiry.patientName ?? ""}
        error={state.fieldErrors?.patientName}
      />
      <Input
        label={t("jobs.fields.patientReference")}
        name="patientReference"
        optional
        maxLength={80}
        autoComplete="off"
        defaultValue={state.values?.patientReference ?? inquiry.patientReference ?? ""}
        error={state.fieldErrors?.patientReference}
      />
      <Textarea
        label={t("jobs.fields.caseDescription")}
        name="caseDescription"
        optional
        maxLength={4000}
        rows={4}
        defaultValue={state.values?.caseDescription ?? inquiry.caseDescription ?? ""}
        error={state.fieldErrors?.caseDescription}
      />
    </>
  );
}

/** Opens the dialog in which the clinic corrects its inquiry. */
export function EditInquiryButton({
  inquiry,
  workTypes,
  kind = null,
}: {
  inquiry: EditableInquiry;
  workTypes: Option[];
  /** A clinic, or a partner laboratory: for the second the patient is optional. */
  kind?: ClinicKind | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="secondary"
        icon={<Pencil aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t("inquiries.edit.button")}
      </Button>
      {open ? (
        <FormDialog
          title={t("inquiries.edit.title", { number: jobTitle(inquiry) })}
          submitLabel={t("common.save")}
          action={updateInquiryAction.bind(null, inquiry.id)}
          // The laboratory may have accepted the inquiry meanwhile; the page then says so.
          onClose={() => {
            setOpen(false);
            router.refresh();
          }}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <EditFields state={state} inquiry={inquiry} workTypes={workTypes} kind={kind} />
          )}
        </FormDialog>
      ) : null}
    </>
  );
}

/** Opens the dialog in which the clinic answers the laboratory's question (D11). */
export function AnswerInquiryButton({
  inquiry,
}: {
  inquiry: { id: string; number: string; patientName: string | null };
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button icon={<Reply aria-hidden="true" className="size-5" />} onClick={() => setOpen(true)}>
        {t("inquiries.answer.button")}
      </Button>
      {open ? (
        <FormDialog
          title={t("inquiries.answer.title", { number: jobTitle(inquiry) })}
          description={t("inquiries.answer.description")}
          submitLabel={t("inquiries.answer.submit")}
          action={answerInquiryInfoAction.bind(null, inquiry.id)}
          onClose={() => {
            setOpen(false);
            router.refresh();
          }}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <Textarea
              label={t("inquiries.answer.field")}
              name="message"
              maxLength={MAX_INQUIRY_MESSAGE_LENGTH}
              rows={5}
              defaultValue={state.values?.message ?? ""}
              error={state.fieldErrors?.message}
            />
          )}
        </FormDialog>
      ) : null}
    </>
  );
}
