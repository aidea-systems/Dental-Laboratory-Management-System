"use client";

import { ArrowLeft, ArrowRight, RotateCcw, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription } from "@/components/ui/card";
import { DateInput } from "@/components/ui/date-input";
import { FormMessage } from "@/components/ui/form-message";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { LoadingState } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import type { ClinicKind } from "@/features/clinics/kind";
import { WorkTypesField } from "@/features/work-types/components/work-types-field";
import {
  EMPTY_KIND_ROW,
  kindLabel,
  parseJobKinds,
  readKindRows,
  writeKindRows,
  type KindRow,
} from "@/features/work-types/job-kinds";
import { formatDate, parseDate, todayInZagreb } from "@/lib/format";
import { t, tk } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { submitInquiryAction } from "../actions";
import {
  clearDraft,
  draftKey,
  EMPTY_INQUIRY,
  parseDraft,
  saveDraft,
  type InquiryDraft,
  type InquiryField,
  type InquiryValues,
} from "../draft";
import type { WorkTypeOption } from "../queries";
import type { SubmittedInquiry } from "../schemas";

// "Novi upit" (SRS 4.1, Method A) in three short steps, made for a phone: what is to be
// made, the patient, and a last look before sending. What is typed is kept on the device
// until the inquiry is sent, so closing the page by mistake loses nothing.
//
// There is no field for the clinic: the database takes it from the account. A clinic that
// works with several laboratories first says which one the inquiry is for; that choice
// only narrows the kinds of work and is not sent: an inquiry goes to the laboratory of
// its kind of work.

/** Which fields each step holds: an error from the server opens the step it belongs to. */
const STEP_FIELDS: readonly (readonly InquiryField[])[] = [
  ["workTypes", "requestedDate", "description"],
  ["patientName", "patientReference", "caseDescription"],
  [],
];
/** A partner laboratory is told on the step itself that the patient may be left out. */
const stepTitles = (kind: ClinicKind | null) =>
  [
    t("inquiries.form.steps.work"),
    tk(kind, "inquiries.form.steps.patient"),
    t("inquiries.form.steps.review"),
  ] as const;
const LAST_STEP = STEP_FIELDS.length - 1;

/** Storage does not announce changes made in this tab, and the form does not need it to. */
const subscribeToNothing = () => () => {};

/**
 * What is stored for this account: `undefined` until the browser has been asked (on the
 * server and while the page is being attached), then the stored text, or "" for none.
 */
function useStoredDraft(userId: string): string | undefined {
  return useSyncExternalStore(
    subscribeToNothing,
    () => {
      try {
        return window.localStorage.getItem(draftKey(userId)) ?? "";
      } catch {
        return "";
      }
    },
    () => undefined,
  );
}

function ReviewLine({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="break-words whitespace-pre-line text-slate-900">{children}</dd>
    </div>
  );
}

function WizardForm({
  userId,
  workTypes,
  kind,
  initial,
  onDone,
}: {
  userId: string;
  workTypes: WorkTypeOption[];
  kind: ClinicKind | null;
  initial: InquiryDraft | null;
  /** The form is finished with, sent or started over: the next one must be empty. */
  onDone: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const STEP_TITLES = stepTitles(kind);
  const [values, setValues] = useState<InquiryValues>(() => {
    const start = initial?.values ?? EMPTY_INQUIRY;
    // A kind of work that was switched off since the draft was written cannot be sent.
    const known = (readKindRows(start.workTypes) ?? []).filter(
      (row) => row.workTypeId === "" || workTypes.some((option) => option.id === row.workTypeId),
    );
    const only = workTypes.length === 1 ? (workTypes[0]?.id ?? "") : "";
    const rows = known.some((row) => row.workTypeId !== "")
      ? known
      : [{ ...EMPTY_KIND_ROW, workTypeId: only }];
    return { ...start, workTypes: writeKindRows(rows) };
  });
  // The rows of the list of kinds; the first one chosen says which laboratory it is.
  const kinds: KindRow[] = readKindRows(values.workTypes) ?? [EMPTY_KIND_ROW];
  const firstKindId = kinds.find((row) => row.workTypeId !== "")?.workTypeId ?? "";
  // The laboratories that make something the clinic can ask for, by name.
  const laboratories = [
    ...new Map(
      workTypes.map((workType) => [workType.laboratoryId, workType.laboratoryName]),
    ).entries(),
  ]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "hr"));
  const several = laboratories.length > 1;
  // Not kept in the draft: a kind of work says which laboratory it is of.
  const [laboratoryId, setLaboratoryId] = useState(
    () =>
      workTypes.find((workType) => workType.id === firstKindId)?.laboratoryId ??
      (laboratories.length === 1 ? (laboratories[0]?.id ?? "") : ""),
  );
  const [laboratoryError, setLaboratoryError] = useState<string>();
  const offered = several
    ? workTypes.filter((workType) => workType.laboratoryId === laboratoryId)
    : workTypes;
  const [step, setStep] = useState(initial?.step ?? 0);
  // Whether this form began from a draft. Kept from the first drawing: the draft written
  // while typing must not make the notice appear half-way through.
  const [restored] = useState(initial !== null);
  /** Problems found before sending, by field. The server's own come back in `state`. */
  const [stepErrors, setStepErrors] = useState<Partial<Record<InquiryField, string>>>({});
  const heading = useRef<HTMLHeadingElement>(null);

  const [state, formAction, pending] = useActionState<FormState<SubmittedInquiry>, FormData>(
    async (previous, formData) => {
      const result = await submitInquiryAction(previous, formData);
      if (result.status === "success") {
        clearDraft(window.localStorage, userId);
        if (result.message) toast.success(result.message);
        router.push(result.data ? `/doktor/poslovi/${result.data.id}` : "/doktor");
        onDone();
      } else if (result.fieldErrors) {
        const errors = result.fieldErrors;
        const first = STEP_FIELDS.findIndex((fields) => fields.some((field) => field in errors));
        if (first >= 0) setStep(first);
      }
      return result;
    },
    idleState as FormState<SubmittedInquiry>,
  );

  // The draft follows every change. Nothing typed means nothing kept.
  useEffect(() => {
    saveDraft(window.localStorage, userId, { values, step });
  }, [userId, values, step]);

  // A new step starts at its title: a screen reader announces it, and a phone scrolls to it.
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    heading.current?.focus();
  }, [step]);

  function set(field: InquiryField, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setStepErrors((current) => ({ ...current, [field]: undefined }));
  }

  const errorOf = (field: InquiryField) => stepErrors[field] ?? state.fieldErrors?.[field];

  /** Another laboratory makes other things: the kind of work is chosen again. */
  function chooseLaboratory(id: string) {
    setLaboratoryId(id);
    setLaboratoryError(undefined);
    const ofIt = workTypes.filter((workType) => workType.laboratoryId === id);
    // Nothing chosen yet, or something this laboratory does not make: the list starts
    // again, with the one kind the laboratory makes chosen already when it makes one.
    const chosen = kinds.filter((row) => row.workTypeId !== "");
    if (
      chosen.length === 0 ||
      chosen.some((row) => !ofIt.some((option) => option.id === row.workTypeId))
    ) {
      const only = ofIt.length === 1 ? (ofIt[0]?.id ?? "") : "";
      set("workTypes", writeKindRows([{ ...EMPTY_KIND_ROW, workTypeId: only }]));
    }
  }

  /** What can be checked without the server, so that a mistake is shown on its own step. */
  function problemsOfStep(index: number): Partial<Record<InquiryField, string>> {
    const problems: Partial<Record<InquiryField, string>> = {};
    // A clinic's job always has a patient: the name is asked for on its own step. A
    // partner laboratory may leave it out (the database decides the same way).
    if (index === 1 && kind !== "laboratory" && values.patientName.trim() === "") {
      problems.patientName = t("jobs.errors.patientRequired");
    }
    if (index !== 0) return problems;
    const chosen = parseJobKinds(values.workTypes);
    if (!chosen.ok) problems.workTypes = chosen.message;
    if (values.requestedDate.trim() !== "") {
      const date = parseDate(values.requestedDate);
      if (!date.ok) problems.requestedDate = t("validation.date.invalid");
      else if (date.value < todayInZagreb())
        problems.requestedDate = t("inquiries.form.dateInPast");
    }
    return problems;
  }

  function goNext() {
    const problems = problemsOfStep(step);
    // Without a laboratory there are no kinds of work to choose from: one sentence, at
    // the field that is to be filled in first.
    const noLaboratory = step === 0 && several && laboratoryId === "";
    if (noLaboratory) delete problems.workTypes;
    setLaboratoryError(noLaboratory ? t("connections.inquiry.laboratoryRequired") : undefined);
    setStepErrors(problems);
    if (!noLaboratory && Object.keys(problems).length === 0) {
      setStep((current) => Math.min(current + 1, LAST_STEP));
    }
  }

  // Enter in a one-line field means "next" until the last step. (In a larger text it is a
  // new line, on a button it presses the button.)
  function onKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key !== "Enter" || step === LAST_STEP || event.nativeEvent.isComposing) return;
    if (!(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    goNext();
  }

  // Whatever a browser or a phone's keyboard does, nothing is sent before the last step.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    if (step === LAST_STEP) return;
    event.preventDefault();
    goNext();
  }

  const workType = workTypes.find((option) => option.id === firstKindId);
  // The last look before sending: every kind with its quantity, as the job will say it.
  const workTypeName = kinds
    .flatMap((row) => {
      const name = workTypes.find((option) => option.id === row.workTypeId)?.name;
      return name ? [kindLabel({ name, quantity: Number(row.quantity) || 1 })] : [];
    })
    .join(", ");
  const requested = parseDate(values.requestedDate);
  const or = (value: string) => (value.trim() === "" ? t("common.notEntered") : value.trim());

  return (
    <form
      action={formAction}
      onSubmit={onSubmit}
      onKeyDown={onKeyDown}
      noValidate
      className="flex flex-col gap-4"
    >
      {restored ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-300 bg-blue-50 px-4 py-3 text-blue-900">
          <p role="status">{t("inquiries.form.draftRestored")}</p>
          <Button
            variant="secondary"
            icon={<RotateCcw aria-hidden="true" className="size-5" />}
            onClick={() => {
              clearDraft(window.localStorage, userId);
              onDone();
            }}
          >
            {t("inquiries.form.startOver")}
          </Button>
        </div>
      ) : null}

      <FormMessage reveal state={state.status === "error" ? state : { status: "idle" }} />

      <Card>
        <p className="text-sm font-medium text-slate-600">
          {t("inquiries.form.step", { current: step + 1, total: STEP_FIELDS.length })}
        </p>
        <h2
          ref={heading}
          tabIndex={-1}
          className="scroll-mt-20 text-lg font-semibold text-slate-900 outline-none"
        >
          {STEP_TITLES[step]}
        </h2>

        {/* Every step stays in the form, so all of it is sent; only one is shown. */}
        <div hidden={step !== 0} className="mt-4 flex flex-col gap-4">
          {several ? (
            // No `name`: the choice is not sent (see the note at the top).
            <Select
              label={t("connections.inquiry.laboratory")}
              placeholder={t("connections.inquiry.selectLaboratory")}
              value={laboratoryId}
              onChange={(event) => chooseLaboratory(event.target.value)}
              error={laboratoryError}
            >
              {laboratories.map((laboratory) => (
                <option key={laboratory.id} value={laboratory.id}>
                  {laboratory.name}
                </option>
              ))}
            </Select>
          ) : null}
          <WorkTypesField
            value={kinds}
            onChange={(rows) => set("workTypes", writeKindRows(rows))}
            options={offered}
            placeholder={t("inquiries.form.selectWorkType")}
            error={errorOf("workTypes")}
          />
          <Textarea
            label={t("jobs.fields.description")}
            name="description"
            optional
            hint={t("inquiries.form.descriptionHint")}
            maxLength={4000}
            rows={4}
            value={values.description}
            onChange={(event) => set("description", event.target.value)}
            error={errorOf("description")}
          />
          <DateInput
            label={t("inquiries.form.requestedDate")}
            name="requestedDate"
            optional
            hint={t("inquiries.form.requestedDateHint")}
            defaultValue={values.requestedDate}
            onTextChange={(text) => set("requestedDate", text)}
            error={errorOf("requestedDate")}
          />
        </div>

        <div hidden={step !== 1} className="mt-4 flex flex-col gap-4">
          <CardDescription>{tk(kind, "inquiries.form.patientHint")}</CardDescription>
          <Input
            label={t("jobs.fields.patientName")}
            name="patientName"
            optional={kind === "laboratory"}
            maxLength={160}
            autoComplete="off"
            value={values.patientName}
            onChange={(event) => set("patientName", event.target.value)}
            error={errorOf("patientName")}
          />
          <Input
            label={t("jobs.fields.patientReference")}
            name="patientReference"
            optional
            maxLength={80}
            autoComplete="off"
            value={values.patientReference}
            onChange={(event) => set("patientReference", event.target.value)}
            error={errorOf("patientReference")}
          />
          <Textarea
            label={t("jobs.fields.caseDescription")}
            name="caseDescription"
            optional
            maxLength={4000}
            rows={4}
            value={values.caseDescription}
            onChange={(event) => set("caseDescription", event.target.value)}
            error={errorOf("caseDescription")}
          />
        </div>

        <div hidden={step !== LAST_STEP} className="mt-4 flex flex-col gap-4">
          <CardDescription>{t("inquiries.form.reviewHint")}</CardDescription>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {several ? (
              <div className="sm:col-span-2">
                <ReviewLine label={t("connections.inquiry.laboratory")}>
                  {workType?.laboratoryName ?? t("common.notEntered")}
                </ReviewLine>
              </div>
            ) : null}
            <ReviewLine label={t("jobs.fields.workType")}>
              {workTypeName || t("common.notEntered")}
            </ReviewLine>
            <ReviewLine label={t("inquiries.form.requestedDate")}>
              {requested.ok ? formatDate(requested.value) : or(values.requestedDate)}
            </ReviewLine>
            <div className="sm:col-span-2">
              <ReviewLine label={t("jobs.fields.description")}>{or(values.description)}</ReviewLine>
            </div>
            <ReviewLine label={t("jobs.fields.patientName")}>{or(values.patientName)}</ReviewLine>
            <ReviewLine label={t("jobs.fields.patientReference")}>
              {or(values.patientReference)}
            </ReviewLine>
            <div className="sm:col-span-2">
              <ReviewLine label={t("jobs.fields.caseDescription")}>
                {or(values.caseDescription)}
              </ReviewLine>
            </div>
          </dl>
          <p className="rounded-xl bg-slate-100 px-4 py-3 text-slate-800">
            {t("inquiries.form.filesAfter")}
          </p>
        </div>
      </Card>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        {step > 0 ? (
          <Button
            variant="secondary"
            icon={<ArrowLeft aria-hidden="true" className="size-5" />}
            disabled={pending}
            onClick={() => setStep((current) => Math.max(current - 1, 0))}
          >
            {t("inquiries.form.back")}
          </Button>
        ) : (
          <span />
        )}
        {/* Two buttons with their own keys, so that "Dalje" and "Pošalji upit" are never
            the same element: a press on "Dalje" that turned into a submit button under the
            finger would send the inquiry before the last step was seen. */}
        {step < LAST_STEP ? (
          <Button
            key="next"
            icon={<ArrowRight aria-hidden="true" className="size-5" />}
            onClick={goNext}
          >
            {t("inquiries.form.next")}
          </Button>
        ) : (
          <Button
            key="submit"
            type="submit"
            loading={pending}
            icon={<Send aria-hidden="true" className="size-5" />}
          >
            {t("inquiries.form.submit")}
          </Button>
        )}
      </div>

      <p className="text-sm text-slate-600">{t("inquiries.form.draftNote")}</p>
    </form>
  );
}

/**
 * The form with its draft. Next.js keeps a page it navigates away from, with everything
 * typed into it: after an inquiry is sent (or the person starts over) the form is replaced
 * by a fresh one, so "Novi upit" opens empty the next time.
 */
export function InquiryWizard({
  userId,
  workTypes,
  kind,
}: {
  userId: string;
  workTypes: WorkTypeOption[];
  /** A clinic, or a partner laboratory: for the second the patient is optional. */
  kind: ClinicKind | null;
}) {
  const [version, setVersion] = useState(0);
  const stored = useStoredDraft(userId);

  // Until the browser has been asked for a draft there is nothing to show: a form that
  // appeared empty and then filled itself in would be worse than a short wait.
  if (stored === undefined) return <LoadingState />;

  return (
    <WizardForm
      key={version}
      userId={userId}
      workTypes={workTypes}
      kind={kind}
      initial={parseDraft(stored || null, LAST_STEP)}
      onDone={() => setVersion((current) => current + 1)}
    />
  );
}
