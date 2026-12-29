"use client";

import { Download, FilePlus2 } from "lucide-react";
import Link from "next/link";
import { useLayoutEffect, useState, useTransition, type FormEvent } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardDescription } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DateInput } from "@/components/ui/date-input";
import { FormMessage } from "@/components/ui/form-message";
import { Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FiguresError, FiguresToggle } from "@/features/finance/components/parts";
import { useFigures } from "@/features/finance/components/use-figures";
import { fromCents, toCents } from "@/features/finance/money";
import { formatMoney } from "@/lib/format";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { createInvoiceAction, getInvoiceUrlAction, openInvoiceableJobsAction } from "../actions";
import { INVOICE_NOTE_MAX } from "../rules";
import {
  INVOICE_KINDS,
  type InvoiceableJob,
  type InvoiceableJobs,
  type InvoiceDocument,
  type InvoiceKind,
  type InvoiceLink,
} from "../schemas";
import { storeInvoicePdf, type StoreOutcome } from "../store-pdf";
import { startDownload } from "./download";

// "Izradi račun" (Phase 12): the owner chooses a clinic and its finished jobs, and the
// invoice gets the next number and today's date. The jobs come with their prices, so they
// are not part of the page: the owner asks for them, and they are forgotten when the page
// is left or nobody touches it for a while (BUILD_PHASES 3.4).

export interface ClinicOption {
  id: string;
  name: string;
}

interface Made {
  invoice: InvoiceDocument;
  outcome: StoreOutcome;
}

/** What groups jobs: the patient, or the job itself where no patient is entered. */
function groupKey(job: InvoiceableJob): string {
  return job.patientKey ?? `job:${job.id}`;
}

function groupByPatient(jobs: InvoiceableJob[]): { key: string; jobs: InvoiceableJob[] }[] {
  const groups = new Map<string, InvoiceableJob[]>();
  for (const job of jobs) {
    const key = groupKey(job);
    groups.set(key, [...(groups.get(key) ?? []), job]);
  }
  return [...groups].map(([key, list]) => ({ key, jobs: list }));
}

/** The ticked jobs, the two dates and the note. Shown once the clinic's jobs have come. */
function InvoiceFields({
  clinicId,
  data,
  preselectedJobId,
  onMade,
}: {
  clinicId: string;
  data: InvoiceableJobs;
  preselectedJobId: string | null;
  onMade: (made: Made) => void;
}) {
  const [state, setState] = useState<FormState<InvoiceDocument>>(idleState);
  const [pending, startTransition] = useTransition();
  const [drawing, setDrawing] = useState(false);
  // An invoice (R1), or a record of cash of a job paid in cash. It opens on the invoice.
  const [kind, setKind] = useState<InvoiceKind>("r1");
  // One key for this form: sent twice, it makes one invoice.
  const [requestKey] = useState(() => crypto.randomUUID());
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        preselectedJobId && data.jobs.some((job) => job.id === preselectedJobId)
          ? [preselectedJobId]
          : [],
      ),
  );

  const ticked = data.jobs.filter((job) => chosen.has(job.id));
  // One document is one patient's: the jobs are grouped by patient, and once a job is
  // ticked the other patients' jobs wait. A job without a patient is a group of its own.
  const groups = groupByPatient(data.jobs);
  const chosenGroup = ticked[0] ? groupKey(ticked[0]) : null;
  const total = fromCents(ticked.reduce((sum, job) => sum + toCents(job.price), 0));

  function toggle(jobId: string, on: boolean) {
    setChosen((current) => {
      const next = new Set(current);
      if (on) next.add(jobId);
      else next.delete(jobId);
      return next;
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    // Sent from here, not as a form action: after the invoice is made its PDF is drawn
    // in this browser and sent straight to Storage, and the fields keep what was typed.
    event.preventDefault();
    if (pending) return;
    if (ticked.length === 0) {
      setState({ status: "error", message: t("invoices.make.noJobsChosen") });
      return;
    }
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const made = await createInvoiceAction(formData);
      if (made.status !== "success" || !made.data) {
        setState(
          made.status === "error" ? made : { status: "error", message: t("errors.generic") },
        );
        return;
      }
      setDrawing(true);
      const outcome = await storeInvoicePdf(made.data);
      onMade({ invoice: made.data, outcome });
    });
  }

  if (data.jobs.length === 0) {
    return <p className="mt-4 text-slate-800">{t("invoices.make.noJobs")}</p>;
  }

  return (
    <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-5">
      <FormMessage reveal state={state.status === "error" ? state : { status: "idle" }} />
      <input type="hidden" name="clinicId" value={clinicId} />
      <input type="hidden" name="requestKey" value={requestKey} />
      <input type="hidden" name="jobs" value={JSON.stringify(ticked.map((job) => job.id))} />

      <fieldset>
        <legend className="mb-2 font-semibold text-slate-900">{t("invoices.kind.legend")}</legend>
        <div className="flex flex-wrap gap-3">
          {INVOICE_KINDS.map((value) => (
            <label
              key={value}
              className={cn(
                "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4",
                kind === value
                  ? "border-brand-700 bg-brand-50 font-semibold text-brand-900"
                  : "border-slate-300 bg-white text-slate-900",
              )}
            >
              <input
                type="radio"
                name="kind"
                value={value}
                checked={kind === value}
                onChange={() => setKind(value)}
                className="size-5 shrink-0 accent-brand-700"
              />
              {t(`invoices.kind.${value}`)}
            </label>
          ))}
        </div>
        <p className="mt-2 text-sm text-slate-600">
          {t(kind === "r1" ? "invoices.kind.r1Hint" : "invoices.kind.cashHint")}
        </p>
      </fieldset>

      <fieldset>
        <legend className="font-semibold text-slate-900">{t("invoices.make.jobsTitle")}</legend>
        <p className="mt-1 text-sm text-slate-600">{t("invoices.make.jobsHint")}</p>
        <div className="mt-3">
          <Button variant="secondary" size="sm" onClick={() => setChosen(new Set())}>
            {t("invoices.make.tickNone")}
          </Button>
        </div>
        <div className="mt-3 flex flex-col gap-4">
          {groups.map((group) => {
            const first = group.jobs[0];
            if (!first) return null;
            const waits = chosenGroup !== null && chosenGroup !== group.key;
            const name = first.patient
              ? t("invoices.make.patient", { name: first.patient })
              : t("invoices.make.noPatient", { number: first.number });
            return (
              <section key={group.key} aria-label={name}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h4 className="font-semibold break-words text-slate-900">{name}</h4>
                  {group.jobs.length > 1 ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={waits}
                      onClick={() => setChosen(new Set(group.jobs.map((job) => job.id)))}
                    >
                      {t("invoices.make.tickPatient")}
                      <span className="sr-only">{` ${name}`}</span>
                    </Button>
                  ) : null}
                </div>
                {waits ? (
                  <p className="mt-1 text-sm text-slate-600">{t("invoices.make.otherPatient")}</p>
                ) : null}
                <ul className="mt-2 flex flex-col gap-2">
                  {group.jobs.map((job) => (
                    <li key={job.id}>
                      <Checkbox
                        label={t("invoices.make.jobOption", {
                          number: job.number,
                          workType: job.workType,
                          dentist: job.dentistName,
                        })}
                        hint={formatMoney(job.price)}
                        checked={chosen.has(job.id)}
                        disabled={waits}
                        onChange={(event) => toggle(job.id, event.target.checked)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        <p className="mt-3 text-lg font-semibold text-slate-900" aria-live="polite">
          {t("invoices.make.total", { total: formatMoney(total) })}
        </p>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <DateInput
          label={t("invoices.make.dueDate")}
          hint={t("invoices.make.dueDateHint")}
          name="dueDate"
          optional
          defaultValue={data.suggestedDueDate}
          error={state.fieldErrors?.dueDate}
        />
        <DateInput
          label={t("invoices.make.deliveryDate")}
          name="deliveryDate"
          defaultValue={data.today}
          error={state.fieldErrors?.deliveryDate}
        />
      </div>
      <Textarea
        label={t("invoices.make.note")}
        hint={t("invoices.make.noteHint")}
        name="note"
        optional
        rows={2}
        maxLength={INVOICE_NOTE_MAX}
        error={state.fieldErrors?.note}
      />

      {drawing ? (
        <p role="status" className="font-medium text-slate-800">
          {t("invoices.make.drawing")}
        </p>
      ) : null}
      <div>
        <Button
          type="submit"
          loading={pending}
          icon={<FilePlus2 aria-hidden="true" className="size-5" />}
        >
          {t(kind === "r1" ? "invoices.make.submit" : "invoices.make.submitCash")}
        </Button>
      </div>
    </form>
  );
}

/** What is shown in place of the form once the invoice exists. */
function MadeInvoice({ made, onAgain }: { made: Made; onAgain: () => void }) {
  const { invoice, outcome } = made;
  return (
    <Card>
      {outcome === "stored" ? (
        <p role="status" className="text-lg font-semibold text-slate-900">
          {t(invoice.kind === "cash" ? "invoices.make.doneCash" : "invoices.make.done", {
            number: invoice.number,
          })}
        </p>
      ) : (
        <div role="alert" className="flex flex-col gap-2 text-red-900">
          <p className="font-semibold">
            {t(
              invoice.kind === "cash" ? "invoices.make.pdfFailedCash" : "invoices.make.pdfFailed",
              { number: invoice.number },
            )}
          </p>
          {outcome === "noFont" ? <p>{t("invoices.errors.fontFailed")}</p> : null}
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        {outcome === "stored" ? (
          <ActionButton<InvoiceLink>
            action={getInvoiceUrlAction.bind(null, invoice.invoiceId)}
            onSuccess={(state) => {
              if (state.data) startDownload(state.data.url);
            }}
            variant="secondary"
            icon={<Download aria-hidden="true" className="size-5" />}
          >
            {t("invoices.list.download")}
          </ActionButton>
        ) : null}
        <Button variant="secondary" onClick={onAgain}>
          {t("invoices.make.another")}
        </Button>
        <Link href="/vlasnik/racuni" className={buttonClasses({ variant: "secondary" })}>
          {t("invoices.make.toList")}
        </Link>
      </div>
    </Card>
  );
}

function Maker({
  clinics,
  initialClinicId,
  initialJobId,
  onAgain,
}: {
  clinics: ClinicOption[];
  initialClinicId: string | null;
  initialJobId: string | null;
  onAgain: () => void;
}) {
  // A select does not keep its value by itself when the form is shown again.
  const [clinicId, setClinicId] = useState(
    () => initialClinicId ?? (clinics.length === 1 ? (clinics[0]?.id ?? "") : ""),
  );
  const [clinicError, setClinicError] = useState<string | undefined>();
  const [made, setMade] = useState<Made | null>(null);
  const jobs = useFigures(() => openInvoiceableJobsAction(clinicId), t("finance.loadFailed"));

  // The page is hidden, not removed, when the owner goes elsewhere: the invoice that was
  // just made must not still be announced on the way back.
  useLayoutEffect(() => () => setMade(null), []);

  if (made) return <MadeInvoice made={made} onAgain={onAgain} />;

  return (
    <Card>
      <CardDescription className="mb-4">{t("invoices.make.description")}</CardDescription>
      <div className="flex flex-col gap-4">
        <Select
          label={t("invoices.fields.clinic")}
          placeholder={t("invoices.form.selectClinic")}
          value={clinicId}
          onChange={(event) => {
            setClinicId(event.target.value);
            setClinicError(undefined);
            // The jobs on the screen are the other clinic's.
            jobs.close();
          }}
          error={clinicError}
          wrapperClassName="max-w-xl"
        >
          {clinics.map((clinic) => (
            <option key={clinic.id} value={clinic.id}>
              {clinic.name}
            </option>
          ))}
        </Select>
        <div>
          <FiguresToggle
            isOpen={jobs.data !== null}
            pending={jobs.pending}
            onOpen={() => {
              if (clinicId === "") setClinicError(t("invoices.errors.clinicRequired"));
              else jobs.open();
            }}
            onClose={jobs.close}
            showLabel={t("invoices.make.showJobs")}
          />
        </div>
      </div>
      <FiguresError message={jobs.error} />
      {jobs.data ? (
        <InvoiceFields
          key={clinicId}
          clinicId={clinicId}
          data={jobs.data}
          preselectedJobId={initialJobId}
          onMade={(result) => {
            setMade(result);
            jobs.close();
          }}
        />
      ) : null}
    </Card>
  );
}

export function MakeInvoiceForm({
  clinics,
  initialClinicId,
  initialJobId,
}: {
  clinics: ClinicOption[];
  /** From the job's card: the clinic of the job. */
  initialClinicId: string | null;
  /** From the job's card: the job that is ticked once the jobs are shown. */
  initialJobId: string | null;
}) {
  // A new round is a new form: nothing of the invoice just made stays in it.
  const [round, setRound] = useState(0);
  return (
    <Maker
      key={round}
      clinics={clinics}
      initialClinicId={round === 0 ? initialClinicId : null}
      initialJobId={round === 0 ? initialJobId : null}
      onAgain={() => setRound((n) => n + 1)}
    />
  );
}
