"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { MaterialFields } from "@/features/materials/components/material-fields";
import type { MaterialOption } from "@/features/materials/queries";
import type { StageKind } from "@/features/templates/stage-list";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import { ALL_KINDS, type CompletionValues } from "../draft";
import { NOTE_MAX_LENGTH, type HandoverChoice } from "../schemas";

export interface NextStage {
  name: string;
  kind: StageKind;
}

export interface Person {
  id: string;
  name: string;
}

/** Adds a ready-made sentence to what is already written, on a line of its own. */
export function withPhrase(note: string, phrase: string): string {
  const written = note.trimEnd();
  return (written === "" ? phrase : `${written}\n${phrase}`).slice(0, NOTE_MAX_LENGTH);
}

function Choice({
  name,
  value,
  chosen,
  onChoose,
  children,
}: {
  name: string;
  value: HandoverChoice;
  chosen: boolean;
  onChoose: (value: HandoverChoice) => void;
  children: string;
}) {
  return (
    <label
      className={cn(
        "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3.5 text-base",
        chosen
          ? "border-brand-700 bg-brand-50 font-semibold text-brand-900"
          : "border-slate-300 bg-white text-slate-900",
      )}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={chosen}
        onChange={() => onChoose(value)}
        className="size-5 shrink-0 accent-brand-700"
      />
      {children}
    </label>
  );
}

/**
 * What "Završi fazu" asks (SRS 7.3, 7.4, 12.3): the note, with the owner's ready-made
 * sentences one tap away, on a job with several kinds of work which of them the stage
 * was for, the materials the stage used, and who gets the next stage. Used by the employee's page and by the
 * owner's dialog; whoever uses it keeps the values.
 *
 * When the next stage is the approval of a prototype, or there is none, there is nothing
 * to choose (BUILD_PHASES 4.3) and the form says what will happen instead.
 */
export function CompletionFields({
  values,
  onChange,
  errors,
  phrases,
  materials,
  onMissingMaterial,
  onMissingLot,
  people,
  next,
  audience,
  kinds,
}: {
  values: CompletionValues;
  onChange: (values: CompletionValues) => void;
  errors?: Record<string, string | undefined>;
  phrases: string[];
  /** The materials and LOTs that can be recorded. */
  materials: MaterialOption[];
  /** Only an employee adds what is missing from the list while completing a stage. */
  onMissingMaterial?: (rowIndex: number) => void;
  onMissingLot?: (rowIndex: number) => void;
  /** Who the next stage can be given to. */
  people: Person[];
  next: NextStage | null;
  /**
   * An employee can keep the next stage or hand it to a colleague; the owner, who does not
   * work on stages, gives it to an employee.
   */
  audience: "employee" | "owner";
  /**
   * The job's kinds of work. With several, the form asks which of them the stage was for
   * (the owner, 2027-01-02): the materials below are then that kind's on the declaration.
   */
  kinds: { workTypeId: string; name: string }[];
}) {
  const groupId = useId();
  const hasChoice = next !== null && next.kind === "production";
  const handover: HandoverChoice = hasChoice ? values.handover : "queue";

  return (
    <>
      <Textarea
        label={t("production.complete.note")}
        name="note"
        hint={t("production.complete.noteHint")}
        maxLength={NOTE_MAX_LENGTH}
        rows={4}
        value={values.note}
        onChange={(event) => onChange({ ...values, note: event.target.value })}
        error={errors?.note}
      />

      {phrases.length > 0 ? (
        <div role="group" aria-labelledby={`${groupId}-phrases`} className="flex flex-col gap-2">
          <p id={`${groupId}-phrases`} className="text-sm font-medium text-slate-800">
            {t("production.complete.phrases")}
          </p>
          <div className="flex flex-wrap gap-2">
            {phrases.map((phrase) => (
              <Button
                key={phrase}
                variant="secondary"
                className="h-auto py-2 text-left font-medium"
                onClick={() => onChange({ ...values, note: withPhrase(values.note, phrase) })}
              >
                {phrase}
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      {kinds.length > 1 ? (
        <>
          <input type="hidden" name="stageKindAsked" value="on" />
          <Select
            label={t("production.complete.kind")}
            name="stageKind"
            hint={t("production.complete.kindHint")}
            placeholder={t("production.complete.selectKind")}
            value={values.stageKind}
            onChange={(event) => onChange({ ...values, stageKind: event.target.value })}
            error={errors?.stageKind}
          >
            {kinds.map((kind) => (
              <option key={kind.workTypeId} value={kind.workTypeId}>
                {kind.name}
              </option>
            ))}
            <option value={ALL_KINDS}>{t("production.complete.allKinds")}</option>
          </Select>
        </>
      ) : null}

      <MaterialFields
        value={values.materials}
        onChange={(chosen) => onChange({ ...values, materials: chosen })}
        options={materials}
        errors={errors}
        onMissingMaterial={onMissingMaterial}
        onMissingLot={onMissingLot}
      />

      {next === null ? (
        <p className="rounded-xl bg-slate-100 px-4 py-3 text-slate-800">
          {t("production.complete.lastStage")}
        </p>
      ) : next.kind === "prototype_approval" ? (
        <p className="rounded-xl bg-slate-100 px-4 py-3 text-slate-800">
          {t("production.complete.approvalNext", { stage: next.name })}
        </p>
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium text-slate-800">
            {t("production.complete.nextStage", { stage: next.name })}
          </legend>
          <Choice
            name="handover"
            value="queue"
            chosen={handover === "queue"}
            onChoose={(value) => onChange({ ...values, handover: value })}
          >
            {t("production.complete.toQueue")}
          </Choice>
          {audience === "employee" ? (
            <Choice
              name="handover"
              value="self"
              chosen={handover === "self"}
              onChoose={(value) => onChange({ ...values, handover: value })}
            >
              {t("production.complete.toSelf")}
            </Choice>
          ) : null}
          {people.length > 0 ? (
            <Choice
              name="handover"
              value="person"
              chosen={handover === "person"}
              onChoose={(value) => onChange({ ...values, handover: value })}
            >
              {t(`production.complete.person.${audience}.choice`)}
            </Choice>
          ) : null}
          {handover === "person" ? (
            <Select
              label={t(`production.complete.person.${audience}.label`)}
              name="nextAssigneeId"
              placeholder={t(`production.complete.person.${audience}.select`)}
              value={values.nextAssigneeId}
              onChange={(event) => onChange({ ...values, nextAssigneeId: event.target.value })}
              error={errors?.nextAssigneeId}
            >
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </Select>
          ) : null}
        </fieldset>
      )}

      {/* Nothing to choose: the next stage, if there is one, is not handed to anybody. */}
      {hasChoice ? null : <input type="hidden" name="handover" value="queue" />}
    </>
  );
}
