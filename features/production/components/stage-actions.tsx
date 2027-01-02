"use client";

import { CircleCheck, Hand, UserRoundCog, UserRoundPlus } from "lucide-react";
import { useState } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Button, type ButtonSize } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import type { MaterialOption } from "@/features/materials/queries";
import { t } from "@/lib/i18n";
import type { FormState } from "@/lib/validation/form-state";
import {
  completeStageAction,
  reassignStageAction,
  takeOverStageAction,
  takeStageAction,
} from "../actions";
import { EMPTY_COMPLETION, type CompletionValues } from "../draft";
import { REASON_MAX_LENGTH, TO_QUEUE, type CompletedStage } from "../schemas";
import { CompletionFields, type NextStage, type Person } from "./completion-fields";

/** What the buttons need to know of a stage. */
export interface StageRef {
  id: string;
  name: string;
}

/**
 * "Preuzmi" (SRS 7.2): one tap, no question. Whoever is second is told who was first, and
 * the list is read again either way.
 */
export function TakeButton({
  stageId,
  jobNumber,
  size = "lg",
}: {
  stageId: string;
  jobNumber: string;
  size?: ButtonSize;
}) {
  return (
    <ActionButton
      action={takeStageAction.bind(null, stageId)}
      successMessage={t("production.take.done")}
      variant="primary"
      size={size}
      icon={<Hand aria-hidden="true" className="size-6" />}
    >
      {t("production.take.button")}
      <span className="sr-only">{` ${jobNumber}`}</span>
    </ActionButton>
  );
}

const QUICK_REASONS = [
  t("production.takeOver.reasons.absent"),
  t("production.takeOver.reasons.agreed"),
  t("production.takeOver.reasons.urgent"),
] as const;

function ReasonField({ state, quick }: { state: FormState; quick?: readonly string[] }) {
  const [reason, setReason] = useState(state.values?.reason ?? "");

  return (
    <>
      {quick ? (
        <div
          role="group"
          aria-label={t("production.takeOver.quick")}
          className="flex flex-col gap-2"
        >
          {quick.map((choice) => (
            <Button
              key={choice}
              variant="secondary"
              className="justify-start text-left font-medium"
              aria-pressed={reason === choice}
              onClick={() => setReason(choice)}
            >
              {choice}
            </Button>
          ))}
        </div>
      ) : null}
      <Textarea
        label={t("production.takeOver.reason")}
        name="reason"
        maxLength={REASON_MAX_LENGTH}
        rows={2}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        error={state.fieldErrors?.reason}
      />
    </>
  );
}

/**
 * An employee takes a stage a colleague is working on (SRS 7.5). The reason is required:
 * a frequent one is a tap away, anything else is typed (BUILD_PHASES 4.3).
 */
export function TakeOverButton({ stage, assigneeName }: { stage: StageRef; assigneeName: string }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="secondary"
        fullWidth
        icon={<UserRoundCog aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t("production.takeOver.button")}
      </Button>
      {open ? (
        <FormDialog
          title={t("production.takeOver.title", { stage: stage.name })}
          description={t("production.takeOver.hint", { name: assigneeName })}
          submitLabel={t("production.takeOver.submit")}
          action={takeOverStageAction.bind(null, stage.id)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => <ReasonField state={state} quick={QUICK_REASONS} />}
        </FormDialog>
      ) : null}
    </>
  );
}

function AssignFields({
  state,
  employees,
  taking,
}: {
  state: FormState;
  employees: Person[];
  /** The stage is somebody's: it can also go back among the free ones, and needs a reason. */
  taking: boolean;
}) {
  const [assigneeId, setAssigneeId] = useState(state.values?.assigneeId ?? "");

  return (
    <>
      <Select
        label={t("production.assign.employee")}
        name="assigneeId"
        value={assigneeId}
        placeholder={t("production.assign.selectEmployee")}
        onChange={(event) => setAssigneeId(event.target.value)}
        error={state.fieldErrors?.assigneeId}
      >
        {employees.map((employee) => (
          <option key={employee.id} value={employee.id}>
            {employee.name}
          </option>
        ))}
        {/* "Nobody" is a choice of its own; nothing chosen yet is not the same thing. */}
        {taking ? <option value={TO_QUEUE}>{t("production.assign.toQueue")}</option> : null}
      </Select>
      {taking ? <ReasonField state={state} /> : null}
    </>
  );
}

/**
 * The owner gives the current stage to an employee, moves it from one to another, or puts
 * it back among the free ones (SRS 7.5: "The owner can also reassign any job at any time").
 */
export function AssignStageButton({
  stage,
  assigneeName,
  employees,
}: {
  stage: StageRef;
  /** Who works on the stage now; null while it is free. */
  assigneeName: string | null;
  /** Employees the stage can go to: the one who has it is not among them. */
  employees: Person[];
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const taking = assigneeName !== null;

  return (
    <>
      <Button
        variant="secondary"
        icon={<UserRoundPlus aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {taking ? t("jobs.card.reassign") : t("jobs.card.assign")}
        <span className="sr-only">{` ${stage.name}`}</span>
      </Button>
      {open ? (
        <FormDialog
          title={
            taking
              ? t("production.assign.reassignTitle", { stage: stage.name })
              : t("production.assign.title", { stage: stage.name })
          }
          description={
            employees.length === 0 && !taking
              ? t("production.assign.noEmployees")
              : taking
                ? t("production.assign.reassignHint", { name: assigneeName })
                : t("production.assign.hint")
          }
          submitLabel={
            taking ? t("production.assign.reassignSubmit") : t("production.assign.submit")
          }
          action={reassignStageAction.bind(null, stage.id)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => <AssignFields state={state} employees={employees} taking={taking} />}
        </FormDialog>
      ) : null}
    </>
  );
}

function OwnerCompletionFields({
  state,
  phrases,
  materials,
  employees,
  next,
  kinds,
}: {
  state: FormState<CompletedStage>;
  phrases: string[];
  materials: MaterialOption[];
  employees: Person[];
  next: NextStage | null;
  kinds: { workTypeId: string; name: string }[];
}) {
  // One key for as long as the dialog is open: a second press sends the same request.
  const [requestId] = useState(() => crypto.randomUUID());
  const [values, setValues] = useState<CompletionValues>(EMPTY_COMPLETION);

  return (
    <>
      <input type="hidden" name="requestId" value={requestId} />
      <CompletionFields
        values={values}
        onChange={setValues}
        errors={state.status === "error" ? state.fieldErrors : undefined}
        phrases={phrases}
        materials={materials}
        people={employees}
        next={next}
        audience="owner"
        kinds={kinds}
      />
    </>
  );
}

/**
 * The owner completes the current stage, free or somebody's (BUILD_PHASES 4.3: "only the
 * assigned employee, or the owner"). The same note is required of the owner.
 */
export function OwnerCompleteStageButton({
  jobId,
  stage,
  phrases,
  materials,
  employees,
  next,
  kinds,
}: {
  jobId: string;
  stage: StageRef;
  phrases: string[];
  materials: MaterialOption[];
  employees: Person[];
  next: NextStage | null;
  /** The job's kinds of work: with several, the dialog asks which the stage was for. */
  kinds: { workTypeId: string; name: string }[];
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="secondary"
        icon={<CircleCheck aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t("jobs.card.completeStage")}
        <span className="sr-only">{` ${stage.name}`}</span>
      </Button>
      {open ? (
        <FormDialog<CompletedStage>
          title={t("production.complete.ownerTitle", { stage: stage.name })}
          description={t("production.complete.ownerHint")}
          submitLabel={t("production.complete.submit")}
          action={completeStageAction.bind(null, jobId, stage.id)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <OwnerCompletionFields
              state={state}
              phrases={phrases}
              materials={materials}
              employees={employees}
              next={next}
              kinds={kinds}
            />
          )}
        </FormDialog>
      ) : null}
    </>
  );
}
