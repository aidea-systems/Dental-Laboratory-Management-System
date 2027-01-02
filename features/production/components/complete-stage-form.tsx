"use client";

import { CircleCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/form-message";
import { LoadingState } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import {
  MissingLotDialog,
  MissingMaterialDialog,
} from "@/features/materials/components/missing-dialogs";
import type { MaterialOption } from "@/features/materials/queries";
import type { MaterialRow } from "@/features/materials/stage-materials";
import { t } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { completeStageAction } from "../actions";
import {
  ALL_KINDS,
  clearStageDraft,
  EMPTY_COMPLETION,
  parseStageDraft,
  saveStageDraft,
  stageDraftKey,
  type CompletionDraft,
  type CompletionValues,
} from "../draft";
import type { CompletedStage } from "../schemas";
import { CompletionFields, type NextStage, type Person } from "./completion-fields";

// "Završi fazu" as a page of its own, made for a phone: the note, the owner's ready-made
// sentences, the materials the stage used, who gets the next stage, and one large button.
//
// What is typed is kept on the device until the stage is completed, so a refresh or a
// closed tab loses nothing. The key of the request is kept with it: the same form sent
// twice completes the stage once.

/** Storage does not announce changes made in this tab, and the form does not need it to. */
const subscribeToNothing = () => () => {};

/**
 * What is stored for this stage: `undefined` until the browser has been asked (on the
 * server and while the page is being attached), then the stored text, or "" for none.
 */
function useStoredDraft(userId: string, stageId: string): string | undefined {
  return useSyncExternalStore(
    subscribeToNothing,
    () => {
      try {
        return window.localStorage.getItem(stageDraftKey(userId, stageId)) ?? "";
      } catch {
        return "";
      }
    },
    () => undefined,
  );
}

interface FormProps {
  userId: string;
  jobId: string;
  stageId: string;
  phrases: string[];
  materials: MaterialOption[];
  colleagues: Person[];
  next: NextStage | null;
  /** The job's kinds of work: with several, the form asks which the stage was for. */
  kinds: { workTypeId: string; name: string }[];
}

/** A dialog for what is missing from the list, and the row its result goes into. */
type Missing = { kind: "material"; row: number } | { kind: "lot"; row: number } | null;

function Form({
  userId,
  jobId,
  stageId,
  phrases,
  materials,
  colleagues,
  next,
  kinds,
  initial,
}: FormProps & { initial: CompletionDraft | null }) {
  const router = useRouter();
  const toast = useToast();
  // Made once, in the browser, and sent with every attempt of this form.
  const [requestId] = useState(() => initial?.requestId ?? crypto.randomUUID());
  const [values, setValues] = useState<CompletionValues>(() => {
    const start = initial?.values ?? EMPTY_COMPLETION;
    // A colleague whose account was switched off since the draft was written.
    const known = colleagues.some((person) => person.id === start.nextAssigneeId);
    // And a kind of work that is no longer on the job.
    const kindKnown =
      start.stageKind === "" ||
      start.stageKind === ALL_KINDS ||
      kinds.some((kind) => kind.workTypeId === start.stageKind);
    return {
      ...start,
      nextAssigneeId: known ? start.nextAssigneeId : "",
      stageKind: kindKnown ? start.stageKind : "",
    };
  });
  const [restored] = useState(initial !== null);
  const [missing, setMissing] = useState<Missing>(null);

  /** Puts a newly added material or LOT into the row it was added for. */
  const fillRow = (index: number, change: Partial<MaterialRow>) =>
    setValues((current) => ({
      ...current,
      materials: {
        none: false,
        rows: current.materials.rows.map((row, position) =>
          position === index ? { ...row, ...change } : row,
        ),
      },
    }));
  const missingRow = missing ? values.materials.rows[missing.row] : undefined;
  const missingLotOf =
    missing?.kind === "lot"
      ? materials.find((material) => material.id === missingRow?.materialId)
      : undefined;

  const [state, formAction, pending] = useActionState<FormState<CompletedStage>, FormData>(
    async (previous, formData) => {
      const result = await completeStageAction(jobId, stageId, previous, formData);
      if (result.status === "success") {
        clearStageDraft(window.localStorage, userId, stageId);
        if (result.message) toast.success(result.message);
        router.push("/zaposlenik");
      }
      return result;
    },
    idleState as FormState<CompletedStage>,
  );
  const done = state.status === "success";

  // The draft follows every change, until the stage is completed.
  useEffect(() => {
    if (done) return;
    saveStageDraft(window.localStorage, userId, stageId, { requestId, values });
  }, [done, userId, stageId, requestId, values]);

  return (
    <>
      <form action={formAction} noValidate className="flex flex-col gap-4">
        {restored ? (
          <p
            role="status"
            className="rounded-xl border border-blue-300 bg-blue-50 px-4 py-3 text-blue-900"
          >
            {t("production.complete.draftRestored")}
          </p>
        ) : null}
        <FormMessage reveal state={state.status === "error" ? state : { status: "idle" }} />

        <Card className="flex flex-col gap-4">
          <input type="hidden" name="requestId" value={requestId} />
          <CompletionFields
            values={values}
            onChange={setValues}
            errors={state.status === "error" ? state.fieldErrors : undefined}
            phrases={phrases}
            materials={materials}
            onMissingMaterial={(row) => setMissing({ kind: "material", row })}
            onMissingLot={(row) => setMissing({ kind: "lot", row })}
            people={colleagues}
            next={next}
            audience="employee"
            kinds={kinds}
          />
        </Card>

        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={pending || done}
          icon={<CircleCheck aria-hidden="true" className="size-6" />}
        >
          {t("production.complete.submit")}
        </Button>
      </form>

      {/* Outside the form above: a dialog is a form of its own. */}
      {missing?.kind === "material" ? (
        <MissingMaterialDialog
          onClose={() => setMissing(null)}
          onAdded={(materialId) => fillRow(missing.row, { materialId, lotId: "" })}
        />
      ) : null}
      {missing?.kind === "lot" && missingLotOf ? (
        <MissingLotDialog
          material={missingLotOf}
          onClose={() => setMissing(null)}
          onAdded={(lotId) => fillRow(missing.row, { lotId })}
        />
      ) : null}
    </>
  );
}

export function CompleteStageForm(props: FormProps) {
  const stored = useStoredDraft(props.userId, props.stageId);
  // The form is drawn once the browser has said whether a draft exists: it starts from
  // the draft, and its key is made in the browser.
  if (stored === undefined) return <LoadingState />;

  return <Form {...props} initial={parseStageDraft(stored)} />;
}
