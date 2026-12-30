"use client";

import { BookmarkPlus, Mail, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/format";
import { t, tPlural } from "@/lib/i18n";
import type { FormState } from "@/lib/validation/form-state";
import {
  removeEmailAddressAction,
  saveEmailAddressAction,
  sendInvoicesByEmailAction,
} from "../actions";
import type { InvoiceRow } from "../queries";
import { EMAIL_NOTE_MAX } from "../rules";
import type {
  InvoiceEmailing,
  InvoiceSending,
  SavedEmailAddress,
  SentInvoiceEmail,
} from "../schemas";

// "Pošalji e-poštom" on the owner's list of invoices (the owner, 2026-12-30): the chosen
// invoices go as PDFs in one message to one address the owner types. No address is ever
// chosen for the owner; the ones the owner saved are offered for a quick fill.

/** Whether an invoice can be sent: an R1 whose PDF is there and that stands. */
export function canBeEmailed(invoice: InvoiceRow): boolean {
  return invoice.kind === "r1" && !invoice.pending && invoice.voidedAt === null;
}

/** "Poslano 30.12.2026. na ured@… i još 2 puta": so the same invoice is not sent twice. */
export function SentLine({ sending }: { sending: InvoiceSending }) {
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 break-all text-slate-700">
      <Mail aria-hidden="true" className="size-4 shrink-0" />
      <span>
        {t("invoices.email.history.sentTo", {
          date: formatDate(sending.sentAt),
          email: sending.recipient,
        })}
        {sending.earlier > 0 ? ` ${tPlural("invoices.email.history.more", sending.earlier)}` : null}
      </span>
    </p>
  );
}

/**
 * The fields of the form. A component of its own, because it keeps what was typed: the
 * address is filled from a saved one with one press.
 */
function EmailFields({
  state,
  invoices,
  emailing,
}: {
  state: FormState<SentInvoiceEmail>;
  invoices: InvoiceRow[];
  emailing: InvoiceEmailing;
}) {
  const [recipient, setRecipient] = useState(state.values?.recipient ?? "");
  const [addresses, setAddresses] = useState<SavedEmailAddress[]>(emailing.addresses);
  const [changing, startChanging] = useTransition();
  // What "Spremi adresu" said about the typed address, until the address is changed.
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedNow, setSavedNow] = useState(false);
  // A message is recorded under its key before it is sent, and a key is used once: after
  // an answer that was not a success the next press is a new message. Two presses in a
  // row, before any answer, share the key and send once.
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [answered, setAnswered] = useState(state);
  if (answered !== state) {
    setAnswered(state);
    if (state.status === "error") setRequestKey(crypto.randomUUID());
  }

  const already = invoices.filter((invoice) => emailing.sent[invoice.id]);
  const typed = recipient.trim().toLowerCase();
  const isSaved = addresses.some((address) => address.email === typed);

  function type(value: string) {
    setRecipient(value);
    setSaveError(null);
    setSavedNow(false);
  }

  function save() {
    startChanging(async () => {
      const result = await saveEmailAddressAction(recipient);
      const saved = result.data;
      if (result.status === "success" && saved) {
        setAddresses((list) =>
          [...list.filter((one) => one.id !== saved.id), saved].sort((a, b) =>
            a.email.localeCompare(b.email),
          ),
        );
        setRecipient(saved.email);
        setSaveError(null);
        setSavedNow(true);
      } else {
        // A toast would be hidden behind the dialog: the sentence goes under the field.
        setSaveError(result.message ?? t("errors.generic"));
      }
    });
  }

  function remove(address: SavedEmailAddress) {
    startChanging(async () => {
      const result = await removeEmailAddressAction(address.id);
      if (result.status === "success") {
        setAddresses((list) => list.filter((one) => one.id !== address.id));
        setSavedNow(false);
        setSaveError(null);
      } else {
        setSaveError(result.message ?? t("errors.generic"));
      }
    });
  }

  return (
    <>
      <input type="hidden" name="requestKey" value={requestKey} />
      <input
        type="hidden"
        name="invoiceIds"
        value={JSON.stringify(invoices.map((invoice) => invoice.id))}
      />

      <section aria-label={t("invoices.email.chosen")}>
        <h3 className="mb-1 font-semibold text-slate-900">{t("invoices.email.chosen")}</h3>
        <ul className="flex flex-col gap-1 text-slate-800">
          {invoices.map((invoice) => (
            <li key={invoice.id} className="break-words">
              {`${t("invoices.list.heading", { number: invoice.number })} · ${invoice.clinicName}`}
            </li>
          ))}
        </ul>
        {already.length > 0 ? (
          <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950">
            {t("invoices.email.alreadyWarning", {
              numbers: already.map((invoice) => invoice.number).join(", "),
            })}
          </p>
        ) : null}
      </section>

      <Input
        label={t("invoices.email.recipient")}
        hint={t("invoices.email.recipientHint")}
        name="recipient"
        type="email"
        inputMode="email"
        autoComplete="off"
        autoCapitalize="none"
        value={recipient}
        onChange={(event) => type(event.target.value)}
        error={saveError ?? state.fieldErrors?.recipient}
      />

      {typed !== "" && !isSaved ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button
            variant="secondary"
            disabled={changing}
            icon={<BookmarkPlus aria-hidden="true" className="size-5" />}
            onClick={save}
          >
            {t("invoices.email.saveAddress")}
          </Button>
          <p className="text-sm text-slate-600">{t("invoices.email.saveAddressHint")}</p>
        </div>
      ) : null}
      {savedNow ? (
        <p role="status" className="font-medium text-emerald-800">
          {t("invoices.email.addressSaved")}
        </p>
      ) : null}

      {addresses.length > 0 ? (
        <section aria-label={t("invoices.email.saved")}>
          <h3 className="font-semibold text-slate-900">{t("invoices.email.saved")}</h3>
          <p className="mb-2 text-sm text-slate-600">{t("invoices.email.savedHint")}</p>
          <ul className="flex flex-col gap-2">
            {addresses.map((address) => (
              <li key={address.id} className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  className="min-w-0 flex-1 justify-start break-all"
                  aria-pressed={address.email === typed}
                  onClick={() => type(address.email)}
                >
                  <span className="sr-only">{`${t("invoices.email.useAddress")} `}</span>
                  {address.email}
                </Button>
                <Button
                  variant="ghost"
                  disabled={changing}
                  icon={<Trash2 aria-hidden="true" className="size-5" />}
                  onClick={() => remove(address)}
                >
                  {t("invoices.email.removeAddress")}
                  <span className="sr-only">{` ${t("invoices.email.addressOf", { email: address.email })}`}</span>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Textarea
        label={t("invoices.email.note")}
        hint={t("invoices.email.noteHint")}
        name="note"
        optional
        maxLength={EMAIL_NOTE_MAX}
        defaultValue={state.values?.note}
        error={state.fieldErrors?.note}
      />
    </>
  );
}

/** The dialog "Slanje računa e-poštom". Render it only while it is open. */
export function SendInvoicesDialog({
  invoices,
  emailing,
  onClose,
  onSent,
}: {
  /** The chosen invoices, in the order of the list. */
  invoices: InvoiceRow[];
  emailing: InvoiceEmailing;
  onClose: () => void;
  onSent: () => void;
}) {
  const toast = useToast();
  return (
    <FormDialog<SentInvoiceEmail>
      title={t("invoices.email.title")}
      description={t("invoices.email.description")}
      submitLabel={t("invoices.email.submit")}
      action={sendInvoicesByEmailAction}
      onClose={onClose}
      onSuccess={(state) => {
        onSent();
        if (state.message) toast.success(state.message);
      }}
    >
      {(state) => <EmailFields state={state} invoices={invoices} emailing={emailing} />}
    </FormDialog>
  );
}
