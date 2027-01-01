"use client";

import { BadgeCheck, CircleCheck, PenLine, Send, Undo2, X } from "lucide-react";
import { useState } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import type { FormState } from "@/lib/validation/form-state";
import {
  approvePrototypeAction,
  declineCorrectionAction,
  markPrototypeReadyAction,
  recordApprovalAction,
  recordCorrectionAction,
  requestCorrectionAction,
  returnCorrectionAction,
} from "../actions";
import type { PlanStage } from "../plan";
import {
  BEHALF_SOURCES,
  CORRECTION_MAX_LENGTH,
  EXPLANATION_MAX_LENGTH,
  INSTRUCTION_MAX_LENGTH,
  NO_ASSIGNEE,
  REVIEW_NOTE_MAX_LENGTH,
  type ResolvedCorrection,
} from "../schemas";

export interface Person {
  id: string;
  name: string;
}

/** "Kako je doktor javio": required whenever the owner enters a dentist's decision (D15). */
function SourceField({ state }: { state: FormState }) {
  const [source, setSource] = useState(state.values?.source ?? "");

  return (
    <Select
      label={t("reviews.source.label")}
      name="source"
      value={source}
      placeholder={t("reviews.source.select")}
      onChange={(event) => setSource(event.target.value)}
      error={state.fieldErrors?.source}
    >
      {BEHALF_SOURCES.map((choice) => (
        <option key={choice} value={choice}>
          {t(`reviews.source.${choice}`)}
        </option>
      ))}
    </Select>
  );
}

/**
 * "Što treba promijeniti", with the key that makes a request sent twice one request. The
 * key lives as long as the dialog is open: pressing again after a lost answer sends the
 * same one.
 */
function CorrectionFields({
  state,
  label,
  withSource,
}: {
  state: FormState;
  label: string;
  withSource: boolean;
}) {
  const [requestKey] = useState(() => crypto.randomUUID());

  return (
    <>
      <input type="hidden" name="requestKey" value={requestKey} />
      <Textarea
        label={label}
        name="description"
        rows={5}
        maxLength={CORRECTION_MAX_LENGTH}
        defaultValue={state.values?.description ?? ""}
        error={state.fieldErrors?.description}
      />
      {withSource ? <SourceField state={state} /> : null}
    </>
  );
}

// ------------------------------------------------------------------------------------------
// The owner
// ------------------------------------------------------------------------------------------

/** "Prototip je spreman" (SRS 9.1): the dentist is asked to approve it. */
export function MarkPrototypeReadyButton({
  stageId,
  stageName,
  dentistName,
}: {
  stageId: string;
  stageName: string;
  dentistName: string;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="primary"
        icon={<Send aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t("reviews.owner.markReady")}
        <span className="sr-only">{` ${stageName}`}</span>
      </Button>
      {open ? (
        <FormDialog
          title={t("reviews.owner.markReadyTitle")}
          description={t("reviews.owner.markReadyHint", { dentist: dentistName })}
          submitLabel={t("reviews.owner.markReadySubmit")}
          action={markPrototypeReadyAction.bind(null, stageId)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <Textarea
              label={t("reviews.owner.note")}
              hint={t("reviews.owner.noteHint")}
              name="note"
              optional
              rows={3}
              maxLength={REVIEW_NOTE_MAX_LENGTH}
              defaultValue={state.values?.note ?? ""}
              error={state.fieldErrors?.note}
            />
          )}
        </FormDialog>
      ) : null}
    </>
  );
}

/** The dentist approved by telephone, by e-mail or in person: the owner enters it (D15). */
export function RecordApprovalButton({
  reviewId,
  dentistName,
}: {
  reviewId: string;
  dentistName: string;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="secondary"
        icon={<BadgeCheck aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t("reviews.owner.recordApproval")}
      </Button>
      {open ? (
        <FormDialog
          title={t("reviews.owner.recordApprovalTitle")}
          description={t("reviews.owner.recordApprovalHint", { dentist: dentistName })}
          submitLabel={t("reviews.owner.recordApprovalSubmit")}
          action={recordApprovalAction.bind(null, reviewId)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => <SourceField state={state} />}
        </FormDialog>
      ) : null}
    </>
  );
}

/** The dentist asked for a correction outside the application: the owner enters it (D15). */
export function RecordCorrectionButton({
  jobId,
  dentistName,
}: {
  jobId: string;
  dentistName: string;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="secondary"
        icon={<PenLine aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t("corrections.record.button")}
      </Button>
      {open ? (
        <FormDialog
          title={t("corrections.record.title")}
          description={t("corrections.record.hint", { dentist: dentistName })}
          submitLabel={t("corrections.record.submit")}
          action={recordCorrectionAction.bind(null, jobId)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <CorrectionFields
              state={state}
              label={t("corrections.record.description")}
              withSource
            />
          )}
        </FormDialog>
      ) : null}
    </>
  );
}

function stageOptionLabel(stage: PlanStage, number: number): string {
  const values = { number, name: stage.name };
  if (stage.status === "paused") return t("corrections.return.stageOptionPaused", values);
  if (stage.status === "completed") return t("corrections.return.stageOptionCompleted", values);
  return t("corrections.return.stageOption", values);
}

function ReturnFields({
  state,
  stages,
  employees,
  simple,
}: {
  state: FormState<ResolvedCorrection>;
  stages: PlanStage[];
  employees: Person[];
  simple: boolean;
}) {
  const [stageId, setStageId] = useState(state.values?.stageId ?? "");
  const [assigneeId, setAssigneeId] = useState(state.values?.assigneeId ?? NO_ASSIGNEE);

  // A free laboratory: the job has one step and the laboratory one person, so there is
  // no stage to choose and nobody to give it to. The note is what the database keeps as
  // the instruction, which the owner alone reads there.
  if (simple) {
    return (
      <>
        <input type="hidden" name="stageId" value={stages[0]?.id ?? ""} />
        <Textarea
          label={t("simpleWork.correction.note")}
          hint={t("simpleWork.correction.noteHint")}
          name="instruction"
          rows={4}
          maxLength={INSTRUCTION_MAX_LENGTH}
          defaultValue={state.values?.instruction ?? ""}
          error={state.fieldErrors?.instruction ?? state.fieldErrors?.stageId}
        />
      </>
    );
  }

  return (
    <>
      <Select
        label={t("corrections.return.stage")}
        hint={t("corrections.return.stageHint")}
        name="stageId"
        value={stageId}
        placeholder={t("corrections.return.selectStage")}
        onChange={(event) => setStageId(event.target.value)}
        error={state.fieldErrors?.stageId}
      >
        {stages.map((stage, index) => (
          <option key={stage.id} value={stage.id}>
            {stageOptionLabel(stage, index + 1)}
          </option>
        ))}
      </Select>
      <Textarea
        label={t("corrections.return.instruction")}
        hint={t("corrections.return.instructionHint")}
        name="instruction"
        rows={4}
        maxLength={INSTRUCTION_MAX_LENGTH}
        defaultValue={state.values?.instruction ?? ""}
        error={state.fieldErrors?.instruction}
      />
      <Select
        label={t("corrections.return.assignee")}
        name="assigneeId"
        optional
        value={assigneeId}
        onChange={(event) => setAssigneeId(event.target.value)}
        error={state.fieldErrors?.assigneeId}
      >
        <option value={NO_ASSIGNEE}>{t("corrections.return.assigneeNobody")}</option>
        {employees.map((employee) => (
          <option key={employee.id} value={employee.id}>
            {employee.name}
          </option>
        ))}
      </Select>
    </>
  );
}

/**
 * "Vrati u proizvodnju" (BUILD_PHASES 4.4): from which stage, with what instruction for
 * the employees (D3), and to whom.
 */
export function ReturnCorrectionButton({
  jobId,
  correctionId,
  subject,
  stages,
  employees,
  simple = false,
}: {
  jobId: string;
  correctionId: string;
  /** Which request, for a screen reader: there can be several on the page. */
  subject: string;
  stages: PlanStage[];
  employees: Person[];
  /** A free laboratory: one step, no employees. */
  simple?: boolean;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="primary"
        icon={<Undo2 aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {simple ? t("simpleWork.correction.return") : t("corrections.open.return")}
        <span className="sr-only">{` ${subject}`}</span>
      </Button>
      {open ? (
        <FormDialog<ResolvedCorrection>
          title={simple ? t("simpleWork.correction.title") : t("corrections.return.title")}
          description={simple ? t("simpleWork.correction.hint") : t("corrections.return.hint")}
          submitLabel={simple ? t("simpleWork.correction.return") : t("corrections.return.submit")}
          action={returnCorrectionAction.bind(null, jobId, correctionId)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <ReturnFields state={state} stages={stages} employees={employees} simple={simple} />
          )}
        </FormDialog>
      ) : null}
    </>
  );
}

/** "Odbij korekciju": the explanation is required, and the clinic reads it. */
export function DeclineCorrectionButton({
  jobId,
  correctionId,
  subject,
}: {
  jobId: string;
  correctionId: string;
  subject: string;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="secondary"
        icon={<X aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t("corrections.open.decline")}
        <span className="sr-only">{` ${subject}`}</span>
      </Button>
      {open ? (
        <FormDialog<ResolvedCorrection>
          title={t("corrections.decline.title")}
          description={t("corrections.decline.hint")}
          submitLabel={t("corrections.decline.submit")}
          action={declineCorrectionAction.bind(null, jobId, correctionId)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <Textarea
              label={t("corrections.decline.explanation")}
              name="explanation"
              rows={4}
              maxLength={EXPLANATION_MAX_LENGTH}
              defaultValue={state.values?.explanation ?? ""}
              error={state.fieldErrors?.explanation}
            />
          )}
        </FormDialog>
      ) : null}
    </>
  );
}

// ------------------------------------------------------------------------------------------
// The dentist
// ------------------------------------------------------------------------------------------

/** "Odobri prototip" (SRS 9.2). It asks first: an approval cannot be taken back. */
export function ApprovePrototypeButton({ reviewId }: { reviewId: string }) {
  return (
    <ActionButton
      action={approvePrototypeAction.bind(null, reviewId)}
      successMessage={t("reviews.dentist.approved")}
      confirm={{
        title: t("reviews.dentist.approveTitle"),
        description: t("reviews.dentist.approveDescription"),
        confirmLabel: t("reviews.dentist.approve"),
      }}
      variant="primary"
      icon={<CircleCheck aria-hidden="true" className="size-5" />}
    >
      {t("reviews.dentist.approve")}
    </ActionButton>
  );
}

/** "Zatraži korekciju" (SRS 9.3): what must change, in the dentist's words. */
export function RequestCorrectionButton({
  jobId,
  jobNumber,
}: {
  jobId: string;
  jobNumber: string;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="secondary"
        icon={<PenLine aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t("corrections.request.button")}
      </Button>
      {open ? (
        <FormDialog
          title={t("corrections.request.title", { number: jobNumber })}
          description={t("corrections.request.hint")}
          submitLabel={t("corrections.request.submit")}
          action={requestCorrectionAction.bind(null, jobId)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <CorrectionFields
              state={state}
              label={t("corrections.request.description")}
              withSource={false}
            />
          )}
        </FormDialog>
      ) : null}
    </>
  );
}
