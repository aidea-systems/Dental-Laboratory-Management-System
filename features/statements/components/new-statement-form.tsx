"use client";

import { ClipboardList } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useLayoutEffect, useState, useTransition, type FormEvent } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardDescription } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { FormMessage } from "@/components/ui/form-message";
import { Select } from "@/components/ui/select";
import { FiguresError, FiguresToggle } from "@/features/finance/components/parts";
import { useFigures } from "@/features/finance/components/use-figures";
import { fromCents, toCents } from "@/features/finance/money";
import { formatMoney } from "@/lib/format";
import { jobNamed } from "@/features/jobs/labels";
import { t, tk } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { createStatementAction, openStatementCandidatesAction } from "../actions";
import {
  LABORATORY_PATIENT_KEY,
  type CandidateJob,
  type MadeStatement,
  type StatementCandidates,
} from "../schemas";

// "Novi obračun" (the owner, 2026-12-30): the owner chooses a clinic, then a patient, and
// ticks that patient's jobs. The jobs come with their prices and with whose they are, so
// they are not part of the page: the owner asks for them, and they are forgotten when the
// page is left or nobody touches it for a while (BUILD_PHASES 3.4).

export interface ClinicOption {
  id: string;
  name: string;
}

interface PatientGroup {
  /** One patient with one dentist: what an obračun is made of. */
  key: string;
  label: string;
  dentistName: string;
  jobs: CandidateJob[];
}

/** The patients of the clinic's jobs, each with one dentist, in the order of the alphabet. */
export function patientGroups(jobs: CandidateJob[]): PatientGroup[] {
  const groups = new Map<string, PatientGroup>();
  const dentistsOf = new Map<string, Set<string>>();
  for (const job of jobs) {
    // A job whose patient is not known any more cannot go on an obračun.
    if (job.patientKey === null) continue;
    const key = `${job.patientKey}|${job.dentistId}`;
    const group = groups.get(key) ?? {
      key,
      // A partner laboratory's jobs go together whatever patient they name: the group is
      // the contact person's.
      label: job.patientKey === LABORATORY_PATIENT_KEY ? job.dentistName : (job.patient ?? ""),
      dentistName: job.dentistName,
      jobs: [],
    };
    group.jobs.push(job);
    groups.set(key, group);
    dentistsOf.set(
      job.patientKey,
      (dentistsOf.get(job.patientKey) ?? new Set()).add(job.dentistId),
    );
  }
  return [...groups.values()]
    .map((group) => {
      const patientKey = group.jobs[0]?.patientKey ?? "";
      // The dentist is named only where one patient has jobs with two of them.
      return patientKey !== LABORATORY_PATIENT_KEY && (dentistsOf.get(patientKey)?.size ?? 1) > 1
        ? {
            ...group,
            label: t("statements.new.patientWithDentist", {
              name: group.label,
              dentist: group.dentistName,
            }),
          }
        : group;
    })
    .sort((a, b) => a.label.localeCompare(b.label, "hr"));
}

/** The patient and the ticked jobs. Shown once the clinic's jobs have come. */
function StatementFields({
  data,
  preselectedJobId,
  onMade,
}: {
  data: StatementCandidates;
  preselectedJobId: string | null;
  onMade: (made: MadeStatement) => void;
}) {
  const groups = patientGroups(data.jobs);
  // What is chosen first is the patient for a clinic, the contact person for a laboratory.
  const kind = data.jobs.some((job) => job.patientKey === LABORATORY_PATIENT_KEY)
    ? "laboratory"
    : "clinic";
  const preselected = preselectedJobId
    ? groups.find((group) =>
        group.jobs.some((job) => job.id === preselectedJobId && job.price !== null),
      )
    : undefined;

  const [state, setState] = useState<FormState<MadeStatement>>(idleState);
  const [pending, startTransition] = useTransition();
  // One key for this form: sent twice, it makes one obračun.
  const [requestKey] = useState(() => crypto.randomUUID());
  // A select does not keep its value by itself when the form is shown again.
  const [groupKey, setGroupKey] = useState(
    () => preselected?.key ?? (groups.length === 1 ? (groups[0]?.key ?? "") : ""),
  );
  const [patientError, setPatientError] = useState<string | undefined>();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set(preselected && preselectedJobId ? [preselectedJobId] : []),
  );

  const group = groups.find((candidate) => candidate.key === groupKey);
  const ticked = (group?.jobs ?? []).filter((job) => chosen.has(job.id));
  const total = fromCents(ticked.reduce((sum, job) => sum + toCents(job.price ?? 0), 0));

  function toggle(jobId: string, on: boolean) {
    setChosen((current) => {
      const next = new Set(current);
      if (on) next.add(jobId);
      else next.delete(jobId);
      return next;
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!group) {
      setPatientError(tk(kind, "statements.new.patientRequired"));
      return;
    }
    if (ticked.length === 0) {
      setState({ status: "error", message: t("statements.new.noJobsChosen") });
      return;
    }
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const made = await createStatementAction(formData);
      if (made.status === "success" && made.data) onMade(made.data);
      else
        setState(
          made.status === "error" ? made : { status: "error", message: t("errors.generic") },
        );
    });
  }

  if (groups.length === 0) {
    return <p className="mt-4 text-slate-800">{t("statements.new.noJobs")}</p>;
  }

  return (
    <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-5">
      <FormMessage reveal state={state.status === "error" ? state : { status: "idle" }} />
      <input type="hidden" name="requestKey" value={requestKey} />
      <input type="hidden" name="jobs" value={JSON.stringify(ticked.map((job) => job.id))} />

      <Select
        label={tk(kind, "statements.new.patient")}
        placeholder={tk(kind, "statements.new.selectPatient")}
        value={groupKey}
        onChange={(event) => {
          setGroupKey(event.target.value);
          setPatientError(undefined);
          // The ticked jobs were the other patient's.
          setChosen(new Set());
          setState(idleState);
        }}
        error={patientError}
        wrapperClassName="max-w-xl"
      >
        {groups.map((candidate) => (
          <option key={candidate.key} value={candidate.key}>
            {candidate.label}
          </option>
        ))}
      </Select>

      {group ? (
        <fieldset>
          <legend className="font-semibold text-slate-900">
            {tk(kind, "statements.new.jobsTitle")}
          </legend>
          {kind === "laboratory" ? null : (
            <p className="mt-1 text-slate-800">
              {t("statements.new.dentist", { name: group.dentistName })}
            </p>
          )}
          <p className="mt-1 text-sm text-slate-600">{t("statements.new.jobsHint")}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                setChosen(
                  new Set(group.jobs.filter((job) => job.price !== null).map((job) => job.id)),
                )
              }
            >
              {t("statements.new.tickAll")}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setChosen(new Set())}>
              {t("statements.new.tickNone")}
            </Button>
          </div>
          <ul className="mt-3 flex flex-col gap-2">
            {group.jobs.map((job) => {
              const label = t(
                job.inProduction
                  ? "statements.new.jobOptionInProduction"
                  : "statements.new.jobOption",
                {
                  number: jobNamed({ number: job.number, patientName: job.patient }),
                  workType: job.workType,
                },
              );
              return (
                <li key={job.id}>
                  {job.price === null ? (
                    <>
                      <Checkbox
                        label={label}
                        hint={t("statements.new.noPrice")}
                        checked={false}
                        disabled
                        readOnly
                      />
                      <Link
                        href={`/vlasnik/poslovi/${job.id}` as Route}
                        className="inline-flex min-h-12 items-center font-medium text-brand-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
                      >
                        {t("statements.new.openJob")}
                        <span className="sr-only">{` ${job.number}`}</span>
                      </Link>
                    </>
                  ) : (
                    <Checkbox
                      label={label}
                      hint={
                        toCents(job.paid) > 0
                          ? t("statements.new.jobPaid", {
                              price: formatMoney(job.price),
                              paid: formatMoney(job.paid),
                            })
                          : formatMoney(job.price)
                      }
                      checked={chosen.has(job.id)}
                      onChange={(event) => toggle(job.id, event.target.checked)}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-lg font-semibold text-slate-900" aria-live="polite">
            {t("statements.new.total", { total: formatMoney(total) })}
          </p>
        </fieldset>
      ) : null}

      <div>
        <Button
          type="submit"
          loading={pending}
          icon={<ClipboardList aria-hidden="true" className="size-5" />}
        >
          {t("statements.new.submit")}
        </Button>
      </div>
    </form>
  );
}

/** What is shown in place of the form once the obračun exists. */
function MadeNotice({ made, onAgain }: { made: MadeStatement; onAgain: () => void }) {
  return (
    <Card>
      <p role="status" className="text-lg font-semibold text-slate-900">
        {t("statements.new.done", { number: made.number })}
      </p>
      <p className="mt-1 text-slate-700">{t("statements.new.doneHint")}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link href="/vlasnik/racuni" className={buttonClasses()}>
          {t("statements.new.toList")}
        </Link>
        <Button variant="secondary" onClick={onAgain}>
          {t("statements.new.another")}
        </Button>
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
  const [made, setMade] = useState<MadeStatement | null>(null);
  const jobs = useFigures(() => openStatementCandidatesAction(clinicId), t("finance.loadFailed"));

  // The page is hidden, not removed, when the owner goes elsewhere: the obračun that was
  // just made must not still be announced on the way back.
  useLayoutEffect(() => () => setMade(null), []);

  if (made) return <MadeNotice made={made} onAgain={onAgain} />;

  return (
    <Card>
      <CardDescription className="mb-4">{t("statements.new.description")}</CardDescription>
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
              if (clinicId === "") setClinicError(t("statements.errors.clinicRequired"));
              else jobs.open();
            }}
            onClose={jobs.close}
            showLabel={t("statements.new.showJobs")}
          />
        </div>
      </div>
      <FiguresError message={jobs.error} />
      {jobs.data ? (
        <StatementFields
          key={clinicId}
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

export function NewStatementForm({
  clinics,
  initialClinicId,
  initialJobId,
}: {
  clinics: ClinicOption[];
  /** From the job's card: the clinic of the job. */
  initialClinicId: string | null;
  /** From the job's card: the job whose patient is chosen and which is ticked. */
  initialJobId: string | null;
}) {
  // A new round is a new form: nothing of the obračun just made stays in it.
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
