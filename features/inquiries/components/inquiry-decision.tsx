"use client";

import { Check, MessageCircleQuestion, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { JOB_PRIORITIES, jobTitle } from "@/features/jobs/labels";
import type { Option } from "@/features/jobs/queries";
import { formatDate } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";
import type { FormState } from "@/lib/validation/form-state";
import { acceptInquiryAction, rejectInquiryAction, requestInquiryInfoAction } from "../actions";
import { MAX_INQUIRY_MESSAGE_LENGTH } from "../schemas";

// The owner's three answers to an inquiry (BUILD_PHASES Phase 4): accept it, ask for more
// information, or reject it. Each is one dialog and one database function.

export interface InquiryToDecide {
  id: string;
  number: string;
  /** What the inquiry is called in the dialogs' titles. */
  patientName: string | null;
  requestedDate: string | null;
}

type Template = Option & { stageCount: number };
type Decision = "accept" | "ask" | "reject";

function AcceptFields({
  state,
  inquiry,
  templates,
  simple,
}: {
  state: FormState;
  inquiry: InquiryToDecide;
  templates: Template[];
  simple: boolean;
}) {
  // Kept in state: a select does not keep its choice when the form comes back with an error.
  const [templateId, setTemplateId] = useState(
    state.values?.templateId ?? (templates.length === 1 ? (templates[0]?.id ?? "") : ""),
  );
  const [priority, setPriority] = useState(state.values?.priority ?? "normal");

  return (
    <>
      {simple ? (
        // A free laboratory has no templates and no price list: the price is typed.
        <Input
          label={t("simpleWork.priceField")}
          name="price"
          hint={t("simpleWork.priceHint")}
          inputMode="decimal"
          autoComplete="off"
          maxLength={20}
          defaultValue={state.values?.price ?? ""}
          error={state.fieldErrors?.price}
        />
      ) : (
        <Select
          label={t("jobs.fields.template")}
          name="templateId"
          placeholder={t("jobs.form.selectTemplate")}
          hint={t("jobs.form.templateHint")}
          value={templateId}
          onChange={(event) => setTemplateId(event.target.value)}
          error={state.fieldErrors?.templateId}
        >
          {templates.map((template) => (
            <option key={template.id} value={template.id}>
              {`${template.name} (${tPlural("templates.stageCount", template.stageCount)})`}
            </option>
          ))}
        </Select>
      )}
      <DateInput
        label={t("jobs.fields.expectedDate")}
        name="expectedDate"
        optional
        hint={
          inquiry.requestedDate
            ? t("inquiries.accept.requestedNote", { date: formatDate(inquiry.requestedDate) })
            : t("jobs.form.expectedHint")
        }
        defaultValue={state.values?.expectedDate ?? ""}
        error={state.fieldErrors?.expectedDate}
      />
      <Select
        label={t("jobs.fields.priority")}
        name="priority"
        value={priority}
        onChange={(event) => setPriority(event.target.value)}
        error={state.fieldErrors?.priority}
      >
        {JOB_PRIORITIES.map((option) => (
          <option key={option} value={option}>
            {t(`jobs.priority.${option}`)}
          </option>
        ))}
      </Select>
      <Textarea
        label={t("jobs.fields.labInstruction")}
        name="labInstruction"
        optional
        hint={t("jobs.form.labInstructionHint")}
        maxLength={4000}
        defaultValue={state.values?.labInstruction ?? ""}
        error={state.fieldErrors?.labInstruction}
      />
    </>
  );
}

/** The three buttons on an inquiry that is still waiting, each with its dialog. */
export function InquiryDecision({
  inquiry,
  templates,
  simple = false,
}: {
  inquiry: InquiryToDecide;
  templates: Template[];
  /** A free laboratory: no template to choose, and a price to type. */
  simple?: boolean;
}) {
  const noTemplates = !simple && templates.length === 0;
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState<Decision | null>(null);

  // A dialog that was refused ("this inquiry has already been accepted", from another tab)
  // sits on a page that is out of date. Closing it brings the page up to date.
  function close() {
    setOpen(null);
    router.refresh();
  }

  function done(state: FormState) {
    setOpen(null);
    if (state.message) toast.success(state.message);
  }

  return (
    <>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button
          icon={<Check aria-hidden="true" className="size-5" />}
          disabled={noTemplates}
          onClick={() => setOpen("accept")}
        >
          {t("inquiries.accept.button")}
        </Button>
        <Button
          variant="secondary"
          icon={<MessageCircleQuestion aria-hidden="true" className="size-5" />}
          onClick={() => setOpen("ask")}
        >
          {t("inquiries.ask.button")}
        </Button>
        <Button
          variant="secondary"
          icon={<X aria-hidden="true" className="size-5" />}
          onClick={() => setOpen("reject")}
        >
          {t("inquiries.reject.button")}
        </Button>
      </div>
      {noTemplates ? (
        <p className="mt-3 text-slate-700">
          {`${t("inquiries.accept.noTemplates")} `}
          <Link href="/vlasnik/predlosci" className="font-medium text-brand-800 underline">
            {t("nav.templates")}
          </Link>
        </p>
      ) : null}

      {open === "accept" ? (
        <FormDialog
          title={t("inquiries.accept.title", { number: jobTitle(inquiry) })}
          description={
            simple ? t("simpleWork.acceptDescription") : t("inquiries.accept.description")
          }
          submitLabel={t("inquiries.accept.submit")}
          action={acceptInquiryAction.bind(null, inquiry.id)}
          onClose={close}
          onSuccess={done}
        >
          {(state) => (
            <AcceptFields state={state} inquiry={inquiry} templates={templates} simple={simple} />
          )}
        </FormDialog>
      ) : null}

      {open === "ask" ? (
        <FormDialog
          title={t("inquiries.ask.title", { number: jobTitle(inquiry) })}
          description={t("inquiries.ask.description")}
          submitLabel={t("inquiries.ask.submit")}
          action={requestInquiryInfoAction.bind(null, inquiry.id)}
          onClose={close}
          onSuccess={done}
        >
          {(state) => (
            <Textarea
              label={t("inquiries.ask.field")}
              name="message"
              hint={t("inquiries.ask.hint")}
              maxLength={MAX_INQUIRY_MESSAGE_LENGTH}
              rows={4}
              defaultValue={state.values?.message ?? ""}
              error={state.fieldErrors?.message}
            />
          )}
        </FormDialog>
      ) : null}

      {open === "reject" ? (
        <FormDialog
          title={t("inquiries.reject.title", { number: jobTitle(inquiry) })}
          description={t("inquiries.reject.description")}
          submitLabel={t("inquiries.reject.submit")}
          action={rejectInquiryAction.bind(null, inquiry.id)}
          onClose={close}
          onSuccess={done}
        >
          {(state) => (
            <Textarea
              label={t("inquiries.reject.field")}
              name="message"
              hint={t("inquiries.reject.hint")}
              maxLength={MAX_INQUIRY_MESSAGE_LENGTH}
              rows={4}
              defaultValue={state.values?.message ?? ""}
              error={state.fieldErrors?.message}
            />
          )}
        </FormDialog>
      ) : null}
    </>
  );
}
