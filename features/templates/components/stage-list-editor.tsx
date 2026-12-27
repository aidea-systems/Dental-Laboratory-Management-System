"use client";

import { ArrowDown, ArrowUp, CircleAlert, Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { t } from "@/lib/i18n";
import { MAX_STAGES, STAGE_KINDS, type StageInput, type StageKind } from "../stage-list";

interface EditableStage {
  /** Stays with the stage while it is moved, so the browser keeps focus and typed text. */
  key: string;
  name: string;
  description: string;
  kind: StageKind;
  showDescription: boolean;
}

function editable(stage: StageInput, key: string): EditableStage {
  return {
    key,
    name: stage.name,
    description: stage.description ?? "",
    kind: stage.kind,
    showDescription: Boolean(stage.description),
  };
}

function SquareButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Button
      variant="secondary"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="w-12 shrink-0 px-0"
    >
      {children}
    </Button>
  );
}

/**
 * An ordered list of stages that can be added to, renamed, removed and reordered. It is
 * used for a template and for the stages of a job that have not started yet.
 *
 * The list is sent with the surrounding form as JSON in a hidden field named `stages`
 * (read on the server by `parseStageList`). Reordering is done with buttons, which work the
 * same with a finger, a mouse and a keyboard.
 */
export function StageListEditor({
  initial,
  suggestions,
  error,
  showMissingNames = false,
  firstNumber = 1,
}: {
  initial: StageInput[];
  /** Stage names already in use, offered while typing so the same stage has one name. */
  suggestions: string[];
  /** A problem with the list as a whole, from the server. */
  error?: string;
  /** After a failed save: mark every stage that has no name. */
  showMissingNames?: boolean;
  /** The number of the first stage shown, when earlier stages are fixed. */
  firstNumber?: number;
}) {
  const baseId = useId();
  const [stages, setStages] = useState<EditableStage[]>(() =>
    initial.map((stage, index) => editable(stage, `initial-${index}`)),
  );
  const focusNext = useRef<string | null>(null);

  // Puts the cursor in the name of a stage that was just added.
  useEffect(() => {
    if (!focusNext.current) return;
    document.getElementById(focusNext.current)?.focus();
    focusNext.current = null;
  });

  const nameId = (key: string) => `${baseId}-name-${key}`;

  function change(key: string, patch: Partial<EditableStage>) {
    setStages((current) =>
      current.map((stage) => (stage.key === key ? { ...stage, ...patch } : stage)),
    );
  }

  function add() {
    const key = crypto.randomUUID();
    focusNext.current = nameId(key);
    setStages((current) => [
      ...current,
      { key, name: "", description: "", kind: "production", showDescription: false },
    ]);
  }

  function remove(key: string) {
    setStages((current) => current.filter((stage) => stage.key !== key));
  }

  function move(index: number, offset: -1 | 1) {
    setStages((current) => {
      const target = index + offset;
      const moved = current[index];
      const other = current[target];
      if (!moved || !other) return current;
      const next = [...current];
      next[index] = other;
      next[target] = moved;
      return next;
    });
  }

  const payload: StageInput[] = stages.map((stage) => ({
    name: stage.name,
    description: stage.description,
    kind: stage.kind,
  }));

  return (
    <div className="flex flex-col gap-3">
      <input type="hidden" name="stages" value={JSON.stringify(payload)} />

      {error ? (
        <p role="alert" className="flex items-start gap-1.5 text-sm font-medium text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}

      {stages.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-slate-600">
          {t("stages.empty")}
        </p>
      ) : (
        <ol className="flex flex-col gap-3">
          {stages.map((stage, index) => {
            const number = firstNumber + index;
            return (
              <li
                key={stage.key}
                className="@container rounded-xl border border-slate-200 bg-slate-50 p-3"
              >
                {/* Name, kind and buttons share a line where the list is wide enough (a
                    page on a desktop), and stack where it is not (a phone, a dialog). */}
                <div className="grid gap-3 @xl:grid-cols-[minmax(0,1fr)_14rem_auto] @xl:items-start">
                  <Input
                    id={nameId(stage.key)}
                    label={t("stages.nameLabel", { number })}
                    value={stage.name}
                    onChange={(event) => change(stage.key, { name: event.target.value })}
                    list={`${baseId}-names`}
                    maxLength={120}
                    autoComplete="off"
                    error={
                      showMissingNames && stage.name.trim() === ""
                        ? t("stages.nameMissing")
                        : undefined
                    }
                  />

                  <Select
                    label={t("stages.kindLabel", { number })}
                    value={stage.kind}
                    onChange={(event) =>
                      change(stage.key, { kind: event.target.value as StageKind })
                    }
                  >
                    {STAGE_KINDS.map((kind) => (
                      <option key={kind} value={kind}>
                        {t(`stages.kind.${kind}`)}
                      </option>
                    ))}
                  </Select>
                  {/* The top padding is the height of a label, so the buttons line up with the fields. */}
                  <div className="flex justify-end gap-2 @xl:pt-[1.625rem]">
                    <SquareButton
                      label={t("stages.moveUp", { number })}
                      onClick={() => move(index, -1)}
                      disabled={index === 0}
                    >
                      <ArrowUp aria-hidden="true" className="size-5" />
                    </SquareButton>
                    <SquareButton
                      label={t("stages.moveDown", { number })}
                      onClick={() => move(index, 1)}
                      disabled={index === stages.length - 1}
                    >
                      <ArrowDown aria-hidden="true" className="size-5" />
                    </SquareButton>
                    <SquareButton
                      label={t("stages.remove", { number })}
                      onClick={() => remove(stage.key)}
                    >
                      <Trash2 aria-hidden="true" className="size-5" />
                    </SquareButton>
                  </div>
                </div>

                {stage.showDescription ? (
                  <Textarea
                    label={t("stages.descriptionLabel", { number })}
                    optional
                    rows={2}
                    maxLength={500}
                    value={stage.description}
                    onChange={(event) => change(stage.key, { description: event.target.value })}
                    wrapperClassName="mt-3"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => change(stage.key, { showDescription: true })}
                    className="mt-1 inline-flex min-h-12 items-center rounded-lg font-medium text-brand-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
                  >
                    {t("stages.addDescription")}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <datalist id={`${baseId}-names`}>
        {suggestions.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      <div>
        <Button
          variant="secondary"
          icon={<Plus aria-hidden="true" className="size-5" />}
          onClick={add}
          disabled={stages.length >= MAX_STAGES}
        >
          {t("stages.add")}
        </Button>
      </div>
    </div>
  );
}
