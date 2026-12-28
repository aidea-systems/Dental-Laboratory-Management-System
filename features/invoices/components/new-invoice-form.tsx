"use client";

import { FilePlus2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateInput } from "@/components/ui/date-input";
import { FormMessage } from "@/components/ui/form-message";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { formatFileSize, todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import {
  INVOICE_ACCEPT,
  INVOICE_NOTE_MAX,
  INVOICE_NUMBER_MAX,
  invoiceFileProblem,
  MAX_INVOICE_MB,
} from "../rules";
import { uploadInvoice } from "../upload-invoice";

export interface ClinicOption {
  id: string;
  name: string;
}

function InvoiceFields({ clinics, onDone }: { clinics: ClinicOption[]; onDone: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const fileId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<FormState>(idleState);
  const [pending, startTransition] = useTransition();
  // A select does not keep its value by itself when the form is shown again.
  const [clinicId, setClinicId] = useState(() =>
    clinics.length === 1 ? (clinics[0]?.id ?? "") : "",
  );
  const [chosen, setChosen] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | undefined>();

  function submit(event: FormEvent<HTMLFormElement>) {
    // Sent from here, not as a form action: the PDF goes from the browser straight to
    // Storage between two calls of the server, and the fields keep what was typed.
    event.preventDefault();
    if (pending) return;
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await uploadInvoice(chosen, formData);
      if (result.status === "success") {
        toast.success(result.message ?? t("invoices.upload.done"));
        onDone();
        router.push("/vlasnik/racuni");
        return;
      }
      setFileError(result.fieldErrors?.file);
      setState(result);
    });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <FormMessage reveal state={state.status === "error" ? state : { status: "idle" }} />

      <Card>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label={t("invoices.fields.clinic")}
            name="clinicId"
            placeholder={t("invoices.form.selectClinic")}
            value={clinicId}
            onChange={(event) => setClinicId(event.target.value)}
            error={state.fieldErrors?.clinicId}
          >
            {clinics.map((clinic) => (
              <option key={clinic.id} value={clinic.id}>
                {clinic.name}
              </option>
            ))}
          </Select>
          <Input
            label={t("invoices.fields.number")}
            name="number"
            autoComplete="off"
            maxLength={INVOICE_NUMBER_MAX}
            error={state.fieldErrors?.number}
          />
          <DateInput
            label={t("invoices.fields.issueDate")}
            name="issueDate"
            defaultValue={todayInZagreb()}
            error={state.fieldErrors?.issueDate}
          />
          <DateInput
            label={t("invoices.fields.dueDate")}
            name="dueDate"
            optional
            error={state.fieldErrors?.dueDate}
          />
          <Input
            label={t("invoices.fields.amount")}
            name="amount"
            hint={t("invoices.form.amountHint")}
            inputMode="decimal"
            autoComplete="off"
            maxLength={20}
            error={state.fieldErrors?.amount}
          />
        </div>
        <Textarea
          label={t("invoices.fields.note")}
          name="note"
          optional
          rows={2}
          maxLength={INVOICE_NOTE_MAX}
          error={state.fieldErrors?.note}
          wrapperClassName="mt-4"
        />
      </Card>

      <Card>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-slate-800" id={`${fileId}-label`}>
            {t("invoices.file.field")}
          </span>
          <span className="text-sm text-slate-600">
            {t("invoices.file.hint", { size: MAX_INVOICE_MB })}
          </span>
          {/* The browser's own file button is hidden: it speaks the browser's language. */}
          <input
            ref={input}
            id={fileId}
            type="file"
            accept={INVOICE_ACCEPT}
            aria-labelledby={`${fileId}-label`}
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              event.target.value = "";
              if (!file) return;
              const problem = invoiceFileProblem(file);
              setFileError(problem ? t(`invoices.file.problems.${problem}`) : undefined);
              setChosen(problem ? null : file);
            }}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              disabled={pending}
              icon={<FilePlus2 aria-hidden="true" className="size-5" />}
              onClick={() => input.current?.click()}
            >
              {chosen ? t("invoices.file.change") : t("invoices.file.choose")}
            </Button>
            {chosen ? (
              <span className="break-all text-slate-800">
                {`${chosen.name} (${formatFileSize(chosen.size)})`}
              </span>
            ) : null}
          </div>
          {fileError ? <p className="text-sm font-medium text-red-800">{fileError}</p> : null}
        </div>
      </Card>

      <div className="flex flex-col gap-2">
        <div>
          <Button type="submit" loading={pending}>
            {t("invoices.form.submit")}
          </Button>
        </div>
        {pending ? (
          <p role="status" className="text-slate-700">
            {t("invoices.upload.sending")}
          </p>
        ) : null}
      </div>
    </form>
  );
}

/**
 * "Učitaj račun" (D27): the data of an invoice that exists, and its PDF. After a success
 * the form is made anew, so it is empty the next time the page is shown.
 */
export function NewInvoiceForm({ clinics }: { clinics: ClinicOption[] }) {
  const [round, setRound] = useState(0);
  return <InvoiceFields key={round} clinics={clinics} onDone={() => setRound((n) => n + 1)} />;
}
